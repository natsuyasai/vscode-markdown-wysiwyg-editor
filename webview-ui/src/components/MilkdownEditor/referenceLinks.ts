import type { Definition, Link, LinkReference, Nodes, Root } from "mdast";
import { parseMarkdown } from "../../utilities/markdownAst";
import type { Annotated, LinkNotation } from "./annotateNotation";

/** 参照の定義（`[label]: url "title"`）の宛先 */
interface ReferenceTarget {
  url: string;
  title: string | null;
}

/** ラベルを、参照と定義を対応づける形にする（大文字と小文字、空白の数を区別しない） */
function normalizeLabel(label: string): string {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

/** 文書に定義がありそうか（なければ、参照を探すための解析を省く） */
function mayHaveDefinitions(source: string): boolean {
  return /^[ >\t]*\[[^\]\n]+\]:/m.test(source);
}

function walk(node: Nodes, visit: (node: Nodes) => void): void {
  visit(node);
  if ("children" in node) {
    for (const child of node.children) {
      walk(child, visit);
    }
  }
}

/**
 * 文書にある参照の定義と、参照の書き方
 *
 * エディタは参照を通常のリンクに置き換えて読み込み、定義は編集領域から消える（ファイルには残る）。
 * 書き出しで元の参照の形に戻せるように、読み込みのときに元のテキストから読み取っておく。
 */
export class ReferenceLinks {
  #targets = new Map<string, ReferenceTarget>();
  #documentSource: string | undefined;

  /**
   * これから読み込む文書の本文を伝える。
   * 定義は文書の本文からだけ読み取る（貼り付けた文字に定義があっても、ファイルには定義が残らないため）。
   */
  expectDocument(markdown: string): void {
    this.#documentSource = markdown;
  }

  /** 文書の本文から定義を覚え、構文木の中の、参照から作られたリンクに書き方を付ける */
  annotate(tree: Root, source: string): void {
    if (source !== this.#documentSource) {
      return;
    }
    this.#targets = new Map();
    if (!mayHaveDefinitions(source)) {
      return;
    }
    const sourceTree = parseMarkdown(source);
    const definitions = new Map<string, Definition>();
    walk(sourceTree, (node) => {
      if (node.type === "definition" && !definitions.has(node.identifier)) {
        definitions.set(node.identifier, node);
      }
    });
    for (const definition of definitions.values()) {
      const label = normalizeLabel(definition.label ?? definition.identifier);
      this.#targets.set(label, { url: definition.url, title: definition.title ?? null });
    }

    // 元のテキストでの位置を持たないリンクは、URLそのままの文字か、参照から作られたもの。
    // 同じ順に並ぶはずなので、順に対応づける。対応が取れなければ、何も付けない
    const origins: (LinkReference | null)[] = [];
    walk(sourceTree, (node) => {
      if (node.type === "linkReference" && definitions.has(node.identifier)) {
        origins.push(node);
      } else if (node.type === "link" && node.position === undefined) {
        origins.push(null);
      }
    });
    const links: Annotated<Link, LinkNotation>[] = [];
    walk(tree, (node) => {
      if (node.type === "link" && node.position === undefined) {
        links.push(node);
      }
    });
    const matches =
      links.length === origins.length &&
      links.every((link, index) => {
        const origin = origins[index];
        return origin === null || definitions.get(origin.identifier)?.url === link.url;
      });
    if (!matches) {
      return;
    }
    links.forEach((link, index) => {
      const origin = origins[index];
      if (origin) {
        link.form = "reference";
        link.label = origin.label ?? origin.identifier;
        link.referenceType = origin.referenceType;
      }
    });
  }

  /** リンクを参照の形で書き出すためのノード。定義がない、または定義と宛先が違うときは undefined */
  toReference(link: Annotated<Link, LinkNotation>): LinkReference | undefined {
    if (link.form !== "reference" || typeof link.label !== "string") {
      return undefined;
    }
    const target = this.#targets.get(normalizeLabel(link.label));
    if (target?.url !== link.url || target.title !== (link.title ?? null)) {
      return undefined;
    }
    return {
      type: "linkReference",
      identifier: normalizeLabel(link.label),
      label: link.label,
      referenceType: link.referenceType ?? "full",
      children: link.children,
    };
  }
}
