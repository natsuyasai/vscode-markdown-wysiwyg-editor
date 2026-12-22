import { Fragment, type Node, type ResolvedPos, Slice } from "@milkdown/kit/prose/model";
import {
  type EditorState,
  Selection,
  TextSelection,
  type Transaction,
} from "@milkdown/kit/prose/state";
import { ReplaceStep } from "@milkdown/kit/prose/transform";
import { diffIndices } from "node-diff3";

export interface ExternalUpdateOptions {
  /**
   * 更新後のカーソルの位置
   * - keep: 今の位置に残す（他のエディタなど、外部での変更）
   * - follow-change: 変更箇所の直後へ移す（元に戻す・やり直し）
   */
  caret: "keep" | "follow-change";
}

/** 置き換えるブロックの並び。from は置き換え前の文書での開始位置 */
interface BlockChange {
  from: number;
  oldBlocks: Node[];
  newBlocks: Node[];
}

/**
 * 文書を next にするトランザクションを、差分のある範囲だけを置き換えて作る。
 *
 * 全体を置き換えないことで、フォーカス・カーソル・スクロール位置と、
 * 画像やコードブロックなどの表示中の部品（NodeView）を保つ。
 */
export function createExternalUpdateTransaction(
  state: EditorState,
  next: Node,
  { caret }: ExternalUpdateOptions
): Transaction {
  const tr = state.tr.setMeta("addToHistory", false);
  // 前の変更で後ろの位置がずれないよう、後ろから置き換える
  const changes = diffBlocks(state.doc, next).reverse();
  let lastChangeEnd: { position: number; stepCount: number } | undefined;
  for (const change of changes) {
    const position = replaceBlocks(tr, change);
    lastChangeEnd ??= { position, stepCount: tr.steps.length };
  }
  if (lastChangeEnd === undefined) {
    return tr;
  }

  if (caret === "follow-change") {
    const { position, stepCount } = lastChangeEnd;
    const $end = tr.doc.resolve(tr.mapping.slice(stepCount).map(position));
    return tr.setSelection(textSelectionNear($end));
  }
  if (state.doc.childCount === 1 && isEmptyParagraph(state.doc.child(0))) {
    // 空の文書への読み込み（文書を開いた直後など）では、文書の先頭から始める
    const start = Selection.findFrom(tr.doc.resolve(0), 1, true) ?? Selection.atStart(tr.doc);
    return tr.setSelection(start);
  }
  if (state.selection instanceof TextSelection) {
    // カーソルの位置に挿入された文字の前にカーソルを残す
    const $anchor = tr.doc.resolve(tr.mapping.map(state.selection.anchor, -1));
    const $head = tr.doc.resolve(tr.mapping.map(state.selection.head, -1));
    tr.setSelection(TextSelection.between($anchor, $head));
  }
  return tr;
}

/** 画像などを選択した状態にしない（続けて入力した文字で置き換わってしまうため） */
function textSelectionNear($pos: ResolvedPos): Selection {
  return (
    Selection.findFrom($pos, -1, true) ?? Selection.findFrom($pos, 1, true) ?? Selection.near($pos)
  );
}

function diffBlocks(current: Node, next: Node): BlockChange[] {
  const oldPositions = blockPositions(current);
  return diffIndices(current.children.map(blockKey), next.children.map(blockKey))
    .map(({ buffer1: [oldStart, oldLength], buffer2: [newStart, newLength] }) => ({
      from: oldPositions[oldStart],
      oldBlocks: current.children.slice(oldStart, oldStart + oldLength),
      newBlocks: next.children.slice(newStart, newStart + newLength),
    }))
    .map(keepTrailingEmptyParagraphs)
    .flatMap(splitIntoPairs);
}

/** 各ブロックの開始位置と、文書の末尾の位置 */
function blockPositions(doc: Node): number[] {
  const positions = [0];
  for (const block of doc.children) {
    positions.push(positions[positions.length - 1] + block.nodeSize);
  }
  return positions;
}

/** ブロックが同じ内容かを比べるためのキー。見出しのidはエディタが後から付けるため、違いとみなさない */
function blockKey(block: Node): string {
  return JSON.stringify(block.toJSON(), (key, value: unknown) =>
    key === "id" ? undefined : value
  );
}

/** 改行しただけの空の段落はMarkdownに現れないため、外部で削除されたとみなさずに残す */
function keepTrailingEmptyParagraphs(change: BlockChange): BlockChange {
  const oldBlocks = [...change.oldBlocks];
  while (oldBlocks.length > change.newBlocks.length && isEmptyParagraph(oldBlocks.at(-1))) {
    oldBlocks.pop();
  }
  return { ...change, oldBlocks };
}

function isEmptyParagraph(node: Node | undefined): boolean {
  return node?.type.name === "paragraph" && node.content.size === 0;
}

/** ブロックの数が同じなら1つずつ対応させ、変わっていない部分を広く残す */
function splitIntoPairs(change: BlockChange): BlockChange[] {
  const { oldBlocks, newBlocks } = change;
  if (oldBlocks.length !== newBlocks.length) {
    return [change];
  }
  let from = change.from;
  return oldBlocks.map((oldBlock, index) => {
    const pair = { from, oldBlocks: [oldBlock], newBlocks: [withIdOf(oldBlock, newBlocks[index])] };
    from += oldBlock.nodeSize;
    return pair;
  });
}

/** 見出しのidの違いで見出し全体が置き換わらないよう、今のidを引き継ぐ */
function withIdOf(oldBlock: Node, newBlock: Node): Node {
  if (oldBlock.type !== newBlock.type || !("id" in newBlock.attrs)) {
    return newBlock;
  }
  const attrs = { ...newBlock.attrs, id: oldBlock.attrs.id as unknown };
  return newBlock.type.create(attrs, newBlock.content, newBlock.marks);
}

/** ブロックの並びを置き換え、置き換えた内容の終わりの位置を返す */
function replaceBlocks(tr: Transaction, { from, oldBlocks, newBlocks }: BlockChange): number {
  const oldContent = Fragment.from(oldBlocks);
  const newContent = Fragment.from(newBlocks);
  const start = oldContent.findDiffStart(newContent);
  const end = oldContent.findDiffEnd(newContent);
  if (start === null || end === null) {
    return from + newContent.size;
  }
  // 同じ文字が続くと前後の共通部分が重なるため、重なった分だけ終わりを後ろへずらす
  const overlap = Math.max(0, start - Math.min(end.a, end.b));
  const oldEnd = end.a + overlap;
  const newEnd = end.b + overlap;
  const slice = tr.doc.type.create(null, newContent).slice(start, newEnd);
  const step = new ReplaceStep(from + start, from + oldEnd, slice);
  const result = step.apply(tr.doc).doc;
  if (result && containsAt(result, from, newContent)) {
    tr.step(step);
    return from + newEnd;
  }
  // 入れ子の深さが変わるなど、途中から置き換えられない場合はブロックごと置き換える
  tr.step(new ReplaceStep(from, from + oldContent.size, new Slice(newContent, 0, 0)));
  return from + newContent.size;
}

function containsAt(doc: Node, from: number, content: Fragment): boolean {
  const end = from + content.size;
  if (end > doc.content.size) {
    return false;
  }
  const slice = doc.slice(from, end);
  return slice.openStart === 0 && slice.openEnd === 0 && slice.content.eq(content);
}
