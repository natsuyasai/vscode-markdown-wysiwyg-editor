import { Fragment, type Node } from "@milkdown/kit/prose/model";
import {
  type EditorState,
  NodeSelection,
  Selection,
  type Transaction,
} from "@milkdown/kit/prose/state";

export const HTML_NODE = "html";

/**
 * 内容が空であることを表すHTML
 *
 * 挿入した直後や、編集の途中で空になったHTMLを文書に置いておくときに使う。空の段落と同じ書き方なので、保存では取り除かれる。
 */
export const EMPTY_HTML = "<br />";

const CELL_TYPES = ["table_cell", "table_header"];

type Parse = (markdown: string) => Node | undefined;

export interface HtmlReplacement {
  tr: Transaction;
  /** 置き換えた後の内容の範囲 */
  from: number;
  to: number;
}

const HTML_EDIT = "HTML_EDIT";

/** タグの組を合わせて編集した変更に付ける印。片方だけ消えたタグの後始末をしない */
export function markHtmlEdit(tr: Transaction): Transaction {
  return tr.setMeta(HTML_EDIT, true);
}

export function isHtmlEdit(tr: Transaction): boolean {
  return tr.getMeta(HTML_EDIT) === true;
}

/** 編集欄に表示するソース */
export function sourceOf(html: string): string {
  return html === EMPTY_HTML ? "" : html;
}

/** ほかの内容と並んでいる、文中のHTMLか（段落に1つだけのHTMLは、ブロックとして読まれる） */
export function isBesideContent(state: EditorState, position: number): boolean {
  const { parent } = state.doc.resolve(position);
  return parent.childCount > 1 || parent.type.name !== "paragraph";
}

/**
 * 編集途中のソースを、読み直さずにそのままHTMLのノードに入れるための値
 *
 * 書き出しではノードの値がそのまま出力されるため、確定する前でも、入力したとおりに保存できる。
 */
export function draftValue(state: EditorState, position: number, source: string): string {
  if (isInCell(state, position)) {
    return toCellSource(source);
  }
  return source.trim() === "" && !isBesideContent(state, position) ? EMPTY_HTML : source;
}

/** `position` にあるHTMLを、ソースをMarkdownとして読み直した内容に置き換える */
export function createHtmlReplacement(
  state: EditorState,
  position: number,
  source: string,
  parse: Parse
): HtmlReplacement {
  return isBesideContent(state, position)
    ? replaceInline(state, position, source, parse)
    : replaceParagraph(state, position, source, parse);
}

function replaceInline(
  state: EditorState,
  position: number,
  source: string,
  parse: Parse
): HtmlReplacement {
  const node = state.doc.nodeAt(position);
  const isCell = isInCell(state, position);
  const parsed = isCell ? parseCell(source, parse) : parseInline(source, parse);
  const { tr } = state;
  if (!parsed.eq(Fragment.from(node))) {
    tr.replaceWith(position, position + 1, parsed);
  }
  return { tr, from: position, to: position + parsed.size };
}

/** 文中に書かれたものとして読む */
export function parseInline(source: string, parse: Parse): Fragment {
  if (source.trim() === "") {
    return Fragment.empty;
  }
  // 先頭に文字を置いて、ブロックとして読まれないようにする
  const paragraph = parse(`a ${source}`)?.firstChild;
  return paragraph?.content.cut(2) ?? Fragment.empty;
}

/** HTMLだけの段落を、読み直した内容に置き換える。空行があれば複数のブロックになる */
function replaceParagraph(
  state: EditorState,
  position: number,
  source: string,
  parse: Parse
): HtmlReplacement {
  const $position = state.doc.resolve(position);
  const paragraph = $position.parent;
  const container = $position.node(-1);
  const index = $position.index(-1);
  const from = $position.before();

  const parsed = isInCell(state, position) ? parseCell(source, parse) : parseBlocks(source, parse);
  const following = Fragment.from(container.children.slice(index + 1));
  // リスト項目の先頭は段落でなければならないなど、入れ物の決まりに合わせて空の段落を補う
  const filler = container.contentMatchAt(index).fillBefore(parsed.append(following), true);
  const content = filler
    ? filler.append(parsed)
    : Fragment.from(paragraph.type.create(null, state.schema.text(source)));

  const { tr } = state;
  if (!content.eq(Fragment.from(paragraph))) {
    tr.replaceWith(from, from + paragraph.nodeSize, content);
  }
  return { tr, from, to: from + content.size };
}

/**
 * 編集途中のHTMLを保ったまま、文書全体を更新する
 *
 * 編集途中のソースは、読み直すと複数のブロックに分かれることがある。そのまま比べると、変わっていなくても
 * 違いとみなされて編集欄が閉じるため、読み直した形で更新し、そこが変わっていなければ元のノードに戻す。
 */
export function updateAroundDraft(
  state: EditorState,
  position: number,
  parse: Parse,
  createUpdate: (state: EditorState) => Transaction
): Transaction {
  const $position = state.doc.resolve(position);
  const isInline = isBesideContent(state, position);
  const draft = isInline ? state.doc.nodeAt(position) : $position.parent;
  const source = sourceOf($position.nodeAfter?.attrs.value as string);
  const { tr: confirmation, from, to } = createHtmlReplacement(state, position, source, parse);
  if (!confirmation.docChanged || !draft) {
    return createUpdate(state);
  }

  const update = createUpdate(state.apply(confirmation));
  if (!update.docChanged) {
    return state.tr;
  }
  const { tr } = state;
  for (const step of [...confirmation.steps, ...update.steps]) {
    tr.step(step);
  }
  tr.setSelection(Selection.fromJSON(tr.doc, update.selection.toJSON()));
  const start = update.mapping.map(from, 1);
  const end = Math.max(start, update.mapping.map(to, -1));
  const $start = tr.doc.resolve(start);
  const isKept =
    tr.doc.slice(start, end).eq(confirmation.doc.slice(from, to)) &&
    $start.parent.canReplaceWith($start.index(), tr.doc.resolve(end).index(), draft.type);
  if (isKept) {
    tr.replaceWith(start, end, draft);
    tr.setSelection(NodeSelection.create(tr.doc, isInline ? start : start + 1));
  }
  return markHtmlEdit(tr).setMeta("addToHistory", false);
}

function isInCell(state: EditorState, position: number): boolean {
  return CELL_TYPES.includes(state.doc.resolve(position).node(-1).type.name);
}

function parseBlocks(source: string, parse: Parse): Fragment {
  return source.trim() === "" ? Fragment.empty : (parse(source)?.content ?? Fragment.empty);
}

/** 表のセルでは文中の書き方だけが使えるため、同じ内容の表として読む */
function parseCell(source: string, parse: Parse): Fragment {
  const table = parse(`| ${toCellSource(source)} |\n| - |`)?.firstChild;
  return table?.firstChild?.firstChild?.content ?? Fragment.empty;
}

/** 改行と縦線はセルの区切りになるため、使わない書き方にする */
function toCellSource(source: string): string {
  return source
    .trim()
    .replace(/\s*\n\s*/g, " ")
    .replaceAll("|", "&#124;");
}
