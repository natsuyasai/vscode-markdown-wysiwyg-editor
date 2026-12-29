import type { Emphasis, Link, List, ListItem, Strong, Table } from "mdast";
import type { Handle, State } from "mdast-util-to-markdown";
import type {
  Annotated,
  LinkNotation,
  ListItemNotation,
  OrderedListNotation,
  TableNotation,
} from "./annotateNotation";
import { DEFAULT_MARKERS } from "./annotateNotation";
import type { ReferenceLinks } from "./referenceLinks";

const BULLETS = ["-", "*", "+"];
const ORDERED_DELIMITERS = [".", ")"];

/** 元の記号。指定がなければ、含まれているリストの記号に合わせる */
function listMarker(node: Annotated<List, OrderedListNotation>, state: State): string {
  const allowed = node.ordered ? ORDERED_DELIMITERS : BULLETS;
  const marker = [node.marker, state.bulletCurrent].find(
    (candidate) => typeof candidate === "string" && allowed.includes(candidate)
  );
  return marker ?? DEFAULT_MARKERS[node.ordered ? "ordered" : "bullet"];
}

function indentLines(value: string, width: number): string {
  return value.replace(/(^|\n)(?=[^\n])/g, `$1${" ".repeat(width)}`);
}

/** リストの記号・番号の付け方・字下げを、元の記法に合わせる */
function keepListNotation(base: Handle): Handle {
  return (node: Annotated<List, OrderedListNotation>, parent, state, info) => {
    const { options } = state;
    const previous = { ...options };
    const marker = listMarker(node, state);
    if (node.ordered) {
      options.bulletOrdered = marker as "." | ")";
      options.incrementListMarker = node.increment !== false;
    } else {
      options.bullet = marker as "-" | "*" | "+";
      options.bulletOther = options.bullet === "-" ? "*" : "-";
    }
    const value = base(node, parent, state, info);
    Object.assign(options, {
      bullet: previous.bullet,
      bulletOther: previous.bulletOther,
      bulletOrdered: previous.bulletOrdered,
      incrementListMarker: previous.incrementListMarker,
    });
    // 直前もリストなら、字下げすると直前のリストの項目の中に入ってしまう
    const index = parent && "children" in parent ? parent.children.findIndex((x) => x === node) : 0;
    const followsList = index > 0 && parent?.children[index - 1].type === "list";
    return followsList ? value : indentLines(value, node.indent ?? 0);
  };
}

/** 項目の記号と中身の間の空白を、元の幅に合わせる */
function keepListItemPadding(base: Handle): Handle {
  return (node: Annotated<ListItem, ListItemNotation>, parent, state, info) => {
    const value = base(node, parent, state, info);
    const extra = (node.padding ?? 1) - 1;
    const [marker] = /^\S+ /.exec(value) ?? [];
    if (extra <= 0 || marker === undefined) {
      return value;
    }
    return marker + indentLines(value.slice(marker.length), extra);
  };
}

const WORD_CHARACTER = /[\p{L}\p{N}_]/u;

/** `_` は単語の途中では強調にならないため、隣が文字なら `*` を使う */
function avoidIntrawordUnderscore(base: Handle): Handle {
  return (node: (Emphasis | Strong) & { marker?: string }, parent, state, info) => {
    const isIntraword =
      WORD_CHARACTER.test(info.before.slice(-1)) || WORD_CHARACTER.test(info.after.slice(0, 1));
    const target = node.marker === "_" && isIntraword ? { ...node, marker: "*" } : node;
    return base(target, parent, state, info);
  };
}

type CharacterKind = "whitespace" | "punctuation" | "letter";

/** 装飾の記号が開始・終了として働くかを決める、隣の文字の種類（行頭・行末は空白と同じ） */
function characterKind(character: string): CharacterKind {
  if (character === "" || /\s/u.test(character)) {
    return "whitespace";
  }
  return /[\p{P}\p{S}]/u.test(character) ? "punctuation" : "letter";
}

/**
 * 装飾の記号の外側と内側の文字を、文字参照にする必要があるか
 *
 * 記号の内側が記号や空白で、外側が文字のとき（`これは**「強調」**です` など）、
 * そのままでは開始・終了として働かず、読み直すと `**` が文字として残る。
 * 判定は mdast-util-to-markdown の標準の書き出しと同じ。
 */
function boundaryEncoding(
  outside: string,
  inside: string,
  marker: string
): { inside: boolean; outside: boolean } {
  const outsideKind = characterKind(outside);
  const insideKind = characterKind(inside);
  if (insideKind === "whitespace") {
    return { inside: true, outside: outsideKind !== "punctuation" };
  }
  if (outsideKind !== "letter") {
    return { inside: false, outside: false };
  }
  if (insideKind === "punctuation") {
    return { inside: false, outside: true };
  }
  // 文字どうし: `_` は単語の途中では働かない
  return { inside: marker === "_", outside: marker === "_" };
}

function characterReference(character: string): string {
  return `&#x${character.charCodeAt(0).toString(16).toUpperCase()};`;
}

/**
 * 装飾の記号（`markerLength` 個の `*` `_` `~`）が、読み直しても開始・終了として働くように書き出す
 *
 * Milkdownと取り消し線の書き出しは、記号の前後の文字を見ない。内側は文字参照にし、
 * 外側は state に伝えて、前後の文字を書き出す側（containerPhrasing）に文字参照にさせる。
 */
function keepAttentionWorking(base: Handle, markerLength: number): Handle {
  return (node, parent, state, info) => {
    const value = base(node, parent, state, info);
    let between = value.slice(markerLength, value.length - markerLength);
    if (between === "") {
      return value;
    }
    const marker = value.charAt(0);
    const open = boundaryEncoding(info.before.slice(-1), between.charAt(0), marker);
    if (open.inside) {
      between = characterReference(between.charAt(0)) + between.slice(1);
    }
    const close = boundaryEncoding(info.after.charAt(0), between.slice(-1), marker);
    if (close.inside) {
      between = between.slice(0, -1) + characterReference(between.slice(-1));
    }
    state.attentionEncodeSurroundingInfo = { before: open.outside, after: close.outside };
    return value.slice(0, markerLength) + between + value.slice(value.length - markerLength);
  };
}

/** `<>` で囲んでも、文字とURLがそのまま読み直せるか */
function isSafeInAngleBrackets({ url }: Link): boolean {
  // `<>` の中ではエスケープが効かず、`\\` が増えたり、`|` で表のセルが分かれたりする
  return /^https?:[^\\|]*$/.test(url);
}

/** 文字とURLが同じリンクを、元が `<>` か、`<>` にしても問題ない場合だけ `<>` で書き出す */
function keepResourceLink(base: Handle): Handle {
  return (node: Annotated<Link, LinkNotation>, parent, state, info) => {
    const { resourceLink } = state.options;
    const isWrittenInAngleBrackets = (node.form ?? null) === null && !/[\\|]/.test(node.url);
    state.options.resourceLink =
      node.form === "resource" || !(isWrittenInAngleBrackets || isSafeInAngleBrackets(node));
    const value = base(node, parent, state, info);
    state.options.resourceLink = resourceLink;
    return value;
  };
}

/** 区切り行のセルを、配置の指定（`:`）を残して最短にする */
function shortestDelimiter(cell: string): string {
  const left = cell.startsWith(":");
  const right = cell.endsWith(":");
  if (left && right) {
    return ":-:";
  }
  return left ? ":--" : right ? "--:" : "---";
}

/** 桁揃えのために足された空白を取り除いた、表の1行。セルの中の `|` は `\|` と書かれているため、区切りと区別できる */
function unpadTableRow(row: string, index: number): string {
  const cells = row
    .split(/(?<!\\)\|/)
    .slice(1, -1)
    .map((cell) => cell.trim());
  // 2行目は、見出しと本体の区切り行
  return `| ${(index === 1 ? cells.map(shortestDelimiter) : cells).join(" | ")} |`;
}

/** 桁を揃えていない表は、桁を揃えずに書き出す（1つのセルの編集で、表全体が書き換わらないようにする） */
function keepTablePadding(base: Handle): Handle {
  return (node: Annotated<Table, TableNotation>, parent, state, info) => {
    const value = base(node, parent, state, info);
    return node.padded === false ? value.split("\n").map(unpadTableRow).join("\n") : value;
  };
}

/**
 * `after: undefined` の条件を、条件なしに直す
 *
 * mdast-util-mathの `$` の条件は値がundefinedのキーを持ち、「次の文字がエスケープされるなら不要」と扱われる。
 * そのままでは `$*x*$` が `$\*x*$` と書き出され、読み直すと数式になってしまう。
 */
function dropUndefinedConditions(state: State): void {
  state.unsafe = state.unsafe.map((pattern) => {
    const { after, ...rest } = pattern;
    return after === undefined ? rest : pattern;
  });
}

/** 参照として書かれていたリンクは、定義と同じ宛先のままなら、参照の形で書き出す */
function keepReferenceLink(base: Handle, references: ReferenceLinks): Handle {
  return (node: Annotated<Link, LinkNotation>, parent, state, info) => {
    const reference = references.toReference(node);
    return reference
      ? state.handle(reference, parent, state, info)
      : base(node, parent, state, info);
  };
}

/** 登録済みのハンドラを、元の記法を保つものに置き換える */
export function keepNotation(state: State, references: ReferenceLinks): void {
  dropUndefinedConditions(state);
  const wrappers: Record<string, (base: Handle) => Handle> = {
    link: (base) => keepReferenceLink(keepResourceLink(base), references),
    list: keepListNotation,
    listItem: keepListItemPadding,
    emphasis: (base) => keepAttentionWorking(avoidIntrawordUnderscore(base), 1),
    strong: (base) => keepAttentionWorking(avoidIntrawordUnderscore(base), 2),
    delete: (base) => keepAttentionWorking(base, 2),
    table: keepTablePadding,
  };
  const handlers = state.handlers as Record<string, Handle>;
  for (const [type, wrap] of Object.entries(wrappers)) {
    handlers[type] = wrap(handlers[type]);
  }
}
