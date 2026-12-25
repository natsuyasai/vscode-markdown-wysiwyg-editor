import { type Editor, editorViewOptionsCtx } from "@milkdown/kit/core";
import type { EditorView } from "@milkdown/kit/prose/view";
import { createHtmlBlockPlugin, openHtmlOnEnter } from "./htmlBlockView";
import { htmlInlinePlugin, moveAroundHtml, prepareComposition } from "./htmlInlinePlugin";
import { htmlInputPlugin, revertHtmlInput } from "./htmlInputPlugin";
import { readSelectionBeforeKey } from "./selectionSync";

const KEY_HANDLERS = [
  readSelectionBeforeKey,
  revertHtmlInput,
  openHtmlOnEnter,
  moveAroundHtml,
  prepareComposition,
];

function handleKeyDown(view: EditorView, event: KeyboardEvent): boolean {
  return KEY_HANDLERS.some((handle) => handle(view, event));
}

/** HTMLの描画と編集をエディタに加える。`getBaseUri` は、描画のたびに文書のディレクトリを返す */
export function configureHtml(editor: Editor, getBaseUri: () => string): void {
  editor
    .use(createHtmlBlockPlugin(getBaseUri))
    .use(htmlInlinePlugin)
    .use(htmlInputPlugin)
    // 段落の分割やカーソルの移動など、ほかのプラグインのキーの処理より先に呼ばれるようにする
    .config((ctx) => {
      ctx.update(editorViewOptionsCtx, (options) => ({ ...options, handleKeyDown }));
    });
}
