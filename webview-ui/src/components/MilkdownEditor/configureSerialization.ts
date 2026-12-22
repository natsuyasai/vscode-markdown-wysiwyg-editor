import { type Editor, remarkStringifyOptionsCtx } from "@milkdown/kit/core";
import { $remark } from "@milkdown/utils";
import type { Root } from "mdast";
import type { Handle } from "mdast-util-to-markdown";
import { annotateNotation } from "./annotateNotation";
import { htmlBlockSchema, htmlSchema } from "./htmlPlugin";
import { extendImageBlockWithAlt } from "./imageBlockAlt";
import { keepNotation } from "./notationHandlers";
import { extendSchemasWithNotation } from "./notationSchema";
import { remarkPandocInlineMath } from "./pandocInlineMath";
import { createRemarkStringifyOptions } from "./remarkConfig";

const remarkNotation = $remark("remarkNotation", () => () => (tree, file) => {
  annotateNotation(tree as Root, String(file.value));
});

/**
 * 文書全体を書き出す
 *
 * 書き出しの state は毎回作られ、設定からは参照できないため、最初に呼ばれるここで差し替える。
 */
const rootHandler: Handle = (node: Root, _parent, state, info) => {
  keepNotation(state);
  return state.containerFlow(node, info);
};

/** Markdownの読み込みと書き出しを、利用者が書いた記法をできるだけ保つように設定する */
export function configureSerialization(editor: Editor): void {
  editor
    // HTMLサポート: デフォルトのhtmlスキーマを上書き
    .use(htmlSchema)
    .use(htmlBlockSchema)
    .use(remarkPandocInlineMath)
    .use(remarkNotation)
    .config(extendSchemasWithNotation)
    .config(extendImageBlockWithAlt)
    // remark-stringifyのオプションをカスタマイズ（箇条書きマーカー、改行方式など）
    .config((ctx) => {
      const customOptions = createRemarkStringifyOptions();
      ctx.update(remarkStringifyOptionsCtx, (prev) => ({
        ...prev,
        ...customOptions,
        handlers: { ...prev.handlers, ...customOptions.handlers, root: rootHandler },
      }));
    });
}
