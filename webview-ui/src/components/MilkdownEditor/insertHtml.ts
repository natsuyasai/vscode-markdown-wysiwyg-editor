import { editorViewCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { EditorState, Transaction } from "@milkdown/kit/prose/state";
import { openHtmlEditor } from "./HtmlNodeView";
import { insertBlock } from "./insertBlock";
import { EMPTY_HTML, HTML_NODE } from "./replaceHtmlBlock";

/** カーソルのある場所に空のHTMLブロックを入れる。戻り値の `position` は、入れたHTMLの位置 */
export function createInsertHtmlTransaction(state: EditorState): {
  tr: Transaction;
  position: number;
} {
  const { paragraph, [HTML_NODE]: html } = state.schema.nodes;
  const { tr, position } = insertBlock(
    state,
    paragraph.create(null, html.create({ value: EMPTY_HTML }))
  );
  return { tr, position: position + 1 };
}

/** 空のHTMLブロックを入れて、すぐにソースを入力できるようにする */
export function insertHtml(ctx: Ctx): void {
  const view = ctx.get(editorViewCtx);
  const { tr, position } = createInsertHtmlTransaction(view.state);
  view.dispatch(tr);
  openHtmlEditor(view, position);
}
