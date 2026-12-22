import { type Editor, remarkStringifyOptionsCtx } from "@milkdown/kit/core";
import { htmlBlockSchema, htmlSchema } from "./htmlPlugin";
import { remarkPandocInlineMath } from "./pandocInlineMath";
import { createRemarkStringifyOptions } from "./remarkConfig";

/** Markdownの読み込みと書き出しを、利用者が書いた記法をできるだけ保つように設定する */
export function configureSerialization(editor: Editor): void {
  editor
    // HTMLサポート: デフォルトのhtmlスキーマを上書き
    .use(htmlSchema)
    .use(htmlBlockSchema)
    .use(remarkPandocInlineMath)
    // remark-stringifyのオプションをカスタマイズ（箇条書きマーカー、改行方式など）
    .config((ctx) => {
      const customOptions = createRemarkStringifyOptions();
      ctx.update(remarkStringifyOptionsCtx, (prev) => ({
        ...prev,
        ...customOptions,
        handlers: { ...prev.handlers, ...customOptions.handlers },
      }));
    });
}
