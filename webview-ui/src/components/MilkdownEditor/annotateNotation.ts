import type { Link, List, ListItem, Nodes, Root, Table } from "mdast";

/**
 * 構文木に残らない、利用者が書いた記法
 *
 * 書き出しで元の記法を再現するために、読み込みのときに元のテキストから読み取って構文木に付ける。
 */
export interface ListNotation {
  /**
   * 項目の記号（`-` `*` `+`、番号付きリストでは `.` `)`）
   *
   * nullは、含まれているリストと同じ記号（なければ `-` と `.`）。エディタで作ったリストと区別しないように、
   * 読み込んだ記号がこれと同じときもnullにする（外部更新のたびに違いとみなして置き換えないため）。
   */
  marker: string | null;
  /** リスト全体の字下げの幅。リストを含む項目や引用の、中身の開始位置から数える */
  indent: number;
}

export interface OrderedListNotation extends ListNotation {
  /** 番号を1つずつ増やすか（falseなら、すべての項目に同じ番号を付ける） */
  increment: boolean;
}

export interface ListItemNotation {
  /** 項目の記号と中身の間の空白の幅 */
  padding: number;
}

export interface LinkNotation {
  /**
   * リンクの書き方。bareは囲みなしのURL、resourceは `[]()`、referenceは参照（`[文字][ラベル]` など）、
   * nullは `<>` または指定なし
   */
  form: "bare" | "resource" | "reference" | null;
  /** 参照のラベル（formがreferenceのとき） */
  label: string | null;
  /** 参照の形。fullは `[文字][ラベル]`、collapsedは `[ラベル][]`、shortcutは `[ラベル]` */
  referenceType: "full" | "collapsed" | "shortcut" | null;
}

export interface TableNotation {
  /** セルを空白で埋めて、列の桁を揃えているか（falseなら、書き出しでも桁を揃えない） */
  padded: boolean;
}

export type Annotated<Node, Notation> = Node & Partial<Notation>;

const TAB_SIZE = 4;
/** これより深い字下げはコードブロックになる */
const MAX_INDENT = 3;
const MAX_PADDING = 4;

/** 行の中での表示上の位置。タブは4の倍数の位置まで進む */
function columnAt(source: string, offset: number): number {
  const lineStart = source.lastIndexOf("\n", offset - 1) + 1;
  let column = 0;
  for (const character of source.slice(lineStart, offset)) {
    column += character === "\t" ? TAB_SIZE - (column % TAB_SIZE) : 1;
  }
  return column;
}

function startOf(node: Nodes): number | undefined {
  return node.position?.start.offset;
}

function itemMarker(source: string, item: ListItem | undefined): string {
  const start = item && startOf(item);
  return start === undefined ? "" : (/^(?:[-*+]|\d+[.)])/.exec(source.slice(start))?.[0] ?? "");
}

function annotateListItem(item: Annotated<ListItem, ListItemNotation>, source: string): void {
  const [first] = item.children;
  const start = startOf(item);
  const contentStart = first && startOf(first);
  if (start === undefined || contentStart === undefined) {
    return;
  }
  const isOnMarkerLine = first.position?.start.line === item.position?.start.line;
  const markerEnd = columnAt(source, start) + itemMarker(source, item).length;
  const padding = columnAt(source, contentStart) - markerEnd;
  if (isOnMarkerLine && padding >= 1 && padding <= MAX_PADDING) {
    item.padding = padding;
  }
}

/** 直近の、含まれているリスト */
interface EnclosingList {
  ordered: boolean;
  marker: string;
}

/** 記号の指定がないときに使う記号 */
export const DEFAULT_MARKERS = { bullet: "-", ordered: "." };

function annotateList(
  list: Annotated<List, OrderedListNotation>,
  source: string,
  contentColumn: number | undefined,
  enclosing: EnclosingList | undefined
): void {
  const [first, second] = list.children;
  const start = startOf(list);
  const marker = itemMarker(source, first);
  if (start === undefined || marker === "") {
    return;
  }
  const ordered = list.ordered === true;
  const inherited =
    enclosing?.ordered === ordered
      ? enclosing.marker
      : DEFAULT_MARKERS[ordered ? "ordered" : "bullet"];
  list.marker = marker.slice(-1) === inherited ? null : marker.slice(-1);
  if (list.ordered) {
    list.increment = !second || Number.parseInt(itemMarker(source, second), 10) !== list.start;
  }
  if (contentColumn !== undefined) {
    const indent = columnAt(source, start) - contentColumn;
    list.indent = Math.min(Math.max(indent, 0), MAX_INDENT);
  }
}

/** 子のブロックが始まる位置。求められない場合は undefined */
function contentColumnOf(node: Nodes, source: string): number | undefined {
  if (node.type === "root") {
    return 0;
  }
  const start = startOf(node);
  if (start === undefined) {
    return undefined;
  }
  if (node.type === "blockquote") {
    return columnAt(source, start) + "> ".length;
  }
  if (node.type === "listItem") {
    const { padding = 1 } = node as Annotated<ListItem, ListItemNotation>;
    return columnAt(source, start) + itemMarker(source, node).length + padding;
  }
  return undefined;
}

function annotateLink(link: Annotated<Link, LinkNotation>, source: string): void {
  const start = startOf(link);
  const first = start === undefined ? "" : source.charAt(start);
  if (first === "[") {
    link.form = "resource";
  } else {
    link.form = first === "<" ? null : "bare";
  }
}

/** 行の、元のテキストでの文字数。求められない場合は undefined */
function sourceLength(node: Nodes): number | undefined {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  return start === undefined || end === undefined ? undefined : end - start;
}

/** 見出し行とすべての行の長さが同じなら、桁を揃えた表とみなす（1行だけの表は判断できないため、揃えた表とする） */
function annotateTable(table: Annotated<Table, TableNotation>): void {
  const lengths = table.children.map(sourceLength);
  table.padded = lengths.every((length) => length !== undefined && length === lengths[0]);
}

/** 元のテキストから記法を読み取り、構文木のノードに付ける */
export function annotateNotation(tree: Root, source: string): void {
  const visit = (node: Nodes, enclosing?: EnclosingList) => {
    if (node.type === "listItem") {
      annotateListItem(node, source);
    } else if (node.type === "link") {
      annotateLink(node, source);
    } else if (node.type === "table") {
      annotateTable(node);
    }
    if (!("children" in node)) {
      return;
    }
    const contentColumn = contentColumnOf(node, source);
    for (const child of node.children) {
      if (child.type === "list") {
        annotateList(child, source, contentColumn, enclosing);
        const marker = itemMarker(source, child.children.at(0)).slice(-1);
        visit(child, { ordered: child.ordered === true, marker });
      } else {
        visit(child, enclosing);
      }
    }
  };
  visit(tree);
}
