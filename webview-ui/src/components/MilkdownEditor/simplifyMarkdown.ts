import type { Link, Nodes, Root } from "mdast";
import { toString } from "mdast-util-to-string";
import type { Annotated, LinkNotation } from "./annotateNotation";

type ParseMarkdown = (markdown: string) => Root;

/** 段落・見出し・表のセルの中身を、単独で解析できるMarkdownにするための前後の文字列 */
const WRAPPERS = {
  paragraph: ["", ""],
  heading: ["# ", ""],
  tableCell: ["|", "|\n|-|"],
} as const;

type PhrasingContainer = Extract<Nodes, { type: keyof typeof WRAPPERS }>;

export function isPhrasingContainer(node: Nodes): node is PhrasingContainer {
  return Object.hasOwn(WRAPPERS, node.type);
}

/**
 * 前後の行にある記号のうち、間の行の記号と組になって意味が変わりうるもの
 *
 * 保存では、編集していない行を元のテキストに戻す（threeWayMerge）。
 * 複数行の段落では、書き出した行がどのような行と並んでも同じ意味になる必要がある。
 */
const NEIGHBORS: readonly (readonly [previous: string, next: string])[] = [
  ...["*", "**", "_", "__", "~", "~~", "`", "``", "$", "$$"].flatMap(
    (marker) =>
      [
        [`x ${marker}x`, "x"],
        ["x", `x${marker}`],
      ] as const
  ),
  ["x", "x](x)"],
  ["x", "x>"],
];

/** 1つのブロックを調べるために解析する文字数の上限。超えたら、残りは安全な書き方のままにする */
const MAX_PARSED_LENGTH = 100_000;
const MAX_CACHED_BLOCKS = 2_000;

interface Replacement {
  start: number;
  end: number;
  text: string;
}

function applyReplacements(value: string, replacements: Replacement[]): string {
  return replacements
    .toSorted((a, b) => b.start - a.start)
    .reduce((text, { start, end, text: by }) => text.slice(0, start) + by + text.slice(end), value);
}

/** 位置情報を除き、分かれた文字ノードをつなげた、構文木の比較用の表現 */
function fingerprint(node: Nodes): string {
  const parts: string[] = [];
  let text = "";
  const flush = () => {
    if (text !== "") {
      parts.push(JSON.stringify(text));
      text = "";
    }
  };
  for (const child of "children" in node ? node.children : []) {
    if (child.type === "text") {
      text += child.value;
    } else {
      flush();
      parts.push(fingerprint(child));
    }
  }
  flush();
  const own = Object.entries(node).filter(
    ([key]) => !["children", "position", "data"].includes(key)
  );
  return `${JSON.stringify(own)}(${parts.join()})`;
}

function collectLinks(node: Nodes): Annotated<Link, LinkNotation>[] {
  if (node.type === "link") {
    return [node];
  }
  return "children" in node ? node.children.flatMap(collectLinks) : [];
}

function normalizeLabel(label: string): string {
  return label.replaceAll("\\", "").replace(/\s+/g, " ").toLowerCase();
}

/**
 * 書き出したMarkdownから、なくても読み直した結果が変わらないエスケープと囲みを外す
 *
 * remark-stringifyは、記号の前後だけを見て安全側にエスケープする（`a_b` → `a\_b`）。
 * ここでは実際に解析し直して、外しても構文木が同じになるものだけを外す。
 */
export class MarkdownSimplifier {
  readonly #parse: ParseMarkdown;
  readonly #labels = new Map<string, string>();
  readonly #cache = new Map<string, string>();

  constructor(parse: ParseMarkdown) {
    this.#parse = parse;
  }

  /**
   * 参照の定義（`[label]: url`）を覚える
   *
   * 定義はエディタの中では失われるが、ファイルには残る。
   * 文字として書かれた `[label]` のエスケープを外すとリンクになるため、外さないようにする。
   */
  rememberDefinitions(source: string): void {
    for (const [, label] of source.matchAll(/\[((?:[^[\]\\]|\\[\s\S])+)\]:/g)) {
      const normalized = normalizeLabel(label);
      if (!label.startsWith("^") && !this.#labels.has(normalized)) {
        this.#labels.set(normalized, label);
        this.#cache.clear();
      }
    }
  }

  simplify(value: string, container: PhrasingContainer): string {
    const bareLinks = collectLinks(container).map((link) => link.form === "bare");
    if (!value.includes("\\") && !bareLinks.includes(true)) {
      return value;
    }
    const key = JSON.stringify([container.type, bareLinks, value]);
    const cached = this.#cache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const simplified = this.#simplify(value, container);
    if (this.#cache.size >= MAX_CACHED_BLOCKS) {
      this.#cache.clear();
    }
    this.#cache.set(key, simplified);
    return simplified;
  }

  #simplify(value: string, container: PhrasingContainer): string {
    const [before, after] = WRAPPERS[container.type];
    const definitions = this.#definitionsIn(value);
    const wrap = (text: string) => `${before}${text}${after}${definitions}`;
    const budget = { remaining: MAX_PARSED_LENGTH };

    const unwrapped = this.#reduce(
      value,
      this.#bareLinkReplacements(wrap(value), before.length, container),
      [wrap],
      budget
    );
    const lines = unwrapped.split("\n");
    if (lines.length === 1) {
      return this.#reduce(unwrapped, escapeReplacements(unwrapped), [wrap], budget);
    }
    const contexts = [
      wrap,
      ...NEIGHBORS.map(
        ([previous, next]) =>
          (line: string) =>
            wrap(`${previous}\n${line}\n${next}`)
      ),
    ];
    const simplified = lines
      .map((line) => this.#reduce(line, escapeReplacements(line), contexts, budget))
      .join("\n");
    return this.#isSame(unwrapped, simplified, [wrap]) ? simplified : unwrapped;
  }

  #definitionsIn(value: string): string {
    const normalized = normalizeLabel(value);
    return [...this.#labels]
      .filter(([label]) => normalized.includes(label))
      .map(([, label]) => `\n\n[${label}]: x`)
      .join("");
  }

  /** 囲まずに書かれていたURLを、囲みのない形に戻す置き換え */
  #bareLinkReplacements(
    wrapped: string,
    offset: number,
    container: PhrasingContainer
  ): Replacement[] {
    const links = collectLinks(container);
    if (!links.some((link) => link.form === "bare")) {
      return [];
    }
    // 位置のないリンクは、文字として書かれたURLから作られたもの
    const written = collectLinks(this.#parse(wrapped)).filter((link) => link.position);
    if (written.length !== links.length) {
      return [];
    }
    return links.flatMap((link, i) => {
      const start = written[i].position?.start.offset;
      const end = written[i].position?.end.offset;
      return link.form === "bare" && start !== undefined && end !== undefined
        ? [{ start: start - offset, end: end - offset, text: toString(link) }]
        : [];
    });
  }

  /** どの文脈でも意味を変えない置き換えだけを、できるだけ多く適用する */
  #reduce(
    value: string,
    replacements: Replacement[],
    contexts: ((text: string) => string)[],
    budget: { remaining: number }
  ): string {
    const accepted: Replacement[] = [];
    const tryAll = (candidates: Replacement[]) => {
      if (candidates.length === 0 || budget.remaining <= 0) {
        return;
      }
      budget.remaining -= value.length * contexts.length;
      if (this.#isSame(value, applyReplacements(value, [...accepted, ...candidates]), contexts)) {
        accepted.push(...candidates);
        return;
      }
      if (candidates.length > 1) {
        // 後ろから試し、組になる記号は始まりの側のエスケープを残す（`\*a*`）
        const middle = Math.ceil(candidates.length / 2);
        tryAll(candidates.slice(middle));
        tryAll(candidates.slice(0, middle));
      }
    };
    tryAll(replacements);
    return applyReplacements(value, accepted);
  }

  #isSame(before: string, after: string, contexts: ((text: string) => string)[]): boolean {
    return contexts.every(
      (wrap) => fingerprint(this.#parse(wrap(before))) === fingerprint(this.#parse(wrap(after)))
    );
  }
}

/** エスケープの `\` を外す置き換え。タスクの `[ ]` と脚注の `[^` は、単独では判定できないため対象にしない */
function escapeReplacements(value: string): Replacement[] {
  return [...value.matchAll(/\\[!-/:-@[-`{-~]/g)]
    .filter(({ index }) => {
      const rest = value.slice(index + 1);
      return !rest.startsWith("[^") && !(index === 0 && /^\[[ xX]\]/.test(rest));
    })
    .map(({ index }) => ({ start: index, end: index + 1, text: "" }));
}
