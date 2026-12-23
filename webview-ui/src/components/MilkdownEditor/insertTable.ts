import { editorViewCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { createTable } from "@milkdown/kit/preset/gfm";
import type { Node } from "@milkdown/kit/prose/model";
import { type EditorState, Selection, type Transaction } from "@milkdown/kit/prose/state";
import type { TableSize } from "../TableSizePicker";

const REPLACEABLE_TYPES = ["paragraph", "heading"];

/**
 * カーソルのある場所に表を入れて、先頭のセルにカーソルを置く
 *
 * 空の段落は表に置き換える。それ以外は、カーソルのあるブロックの直後に入れる。
 * 表・リスト・コードブロックなどの中では、構造を壊さないよう、その全体の直後に入れる
 * （引用は表を含められるため、引用の中に入れる）。
 */
export function createInsertTableTransaction(state: EditorState, table: Node): Transaction {
  const { $head } = state.selection;
  let depth = 0;
  while (depth < $head.depth && $head.node(depth + 1).type.name === "blockquote") {
    depth++;
  }

  const tr = state.tr;
  let position = $head.pos;
  if ($head.depth === depth) {
    // 画像や区切り線などを、ブロックごと選択している
    tr.insert(position, table);
  } else {
    const block = $head.node(depth + 1);
    if (REPLACEABLE_TYPES.includes(block.type.name) && block.content.size === 0) {
      position = $head.before(depth + 1);
      tr.replaceWith(position, position + block.nodeSize, table);
    } else {
      position = $head.after(depth + 1);
      tr.insert(position, table);
    }
  }
  return tr.setSelection(Selection.near(tr.doc.resolve(position + 1)));
}

/** 指定した大きさの空の表を入れて、そのまま入力できるようにする */
export function insertTable({ rows, columns }: TableSize) {
  return (ctx: Ctx): void => {
    const view = ctx.get(editorViewCtx);
    view.dispatch(createInsertTableTransaction(view.state, createTable(ctx, rows, columns)));
    view.focus();
    // ProseMirrorのスクロールは固定ツールバーの高さを考えないため、ブラウザの機能（scroll-padding-top）を使う
    const { node } = view.domAtPos(view.state.selection.head);
    const element = node instanceof Element ? node : node.parentElement;
    element?.closest("tr")?.scrollIntoView({ block: "nearest" });
  };
}
