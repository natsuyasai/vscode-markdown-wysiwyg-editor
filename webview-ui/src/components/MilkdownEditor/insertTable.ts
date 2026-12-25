import { editorViewCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { createTable } from "@milkdown/kit/preset/gfm";
import type { Node } from "@milkdown/kit/prose/model";
import { type EditorState, Selection, type Transaction } from "@milkdown/kit/prose/state";
import type { TableSize } from "../TableSizePicker";
import { insertBlock } from "./insertBlock";

/** カーソルのある場所に表を入れて、先頭のセルにカーソルを置く */
export function createInsertTableTransaction(state: EditorState, table: Node): Transaction {
  const { tr, position } = insertBlock(state, table);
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
