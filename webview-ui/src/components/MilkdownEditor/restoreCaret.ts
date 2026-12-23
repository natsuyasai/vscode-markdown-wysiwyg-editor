import { editorViewCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { Selection } from "@milkdown/kit/prose/state";

export function readCaret(ctx: Ctx): number {
  return ctx.get(editorViewCtx).state.selection.head;
}

/** 作り直したエディタで、前のエディタのカーソル位置を引き継ぐ（フォーカスは移さない） */
export function restoreCaret(position: number) {
  return (ctx: Ctx): void => {
    const view = ctx.get(editorViewCtx);
    const { doc, tr } = view.state;
    const target = doc.resolve(Math.min(position, doc.content.size));
    view.dispatch(tr.setSelection(Selection.near(target)));
  };
}
