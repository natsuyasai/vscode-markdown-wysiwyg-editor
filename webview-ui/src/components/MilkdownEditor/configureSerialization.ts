import { type Editor, remarkCtx, remarkStringifyOptionsCtx } from "@milkdown/kit/core";
import { $remark } from "@milkdown/utils";
import type { Root } from "mdast";
import type { Handle } from "mdast-util-to-markdown";
import { annotateNotation } from "./annotateNotation";
import { htmlBlockSchema, htmlSchema } from "./htmlPlugin";
import { extendImageBlockWithAlt } from "./imageBlockAlt";
import { linkHrefSchema } from "./linkPlugin";
import { keepNotation } from "./notationHandlers";
import { extendSchemasWithNotation } from "./notationSchema";
import { remarkPandocInlineMath } from "./pandocInlineMath";
import { createRemarkStringifyOptions } from "./remarkConfig";
import { isPhrasingContainer, MarkdownSimplifier } from "./simplifyMarkdown";

/**
 * 文書全体の書き出し
 *
 * 書き出しの state は毎回作られ、設定からは参照できないため、最初に呼ばれるここで差し替える。
 */
function createRootHandler(simplifier: MarkdownSimplifier): Handle {
  return (node: Root, _parent, state, info) => {
    keepNotation(state);
    const containerPhrasing = state.containerPhrasing.bind(state);
    state.containerPhrasing = (parent, innerInfo) => {
      const value = containerPhrasing(parent, innerInfo);
      return isPhrasingContainer(parent) ? simplifier.simplify(value, parent) : value;
    };
    return state.containerFlow(node, info);
  };
}

/** Markdownの読み込みと書き出しを、利用者が書いた記法をできるだけ保つように設定する */
export function configureSerialization(editor: Editor): void {
  const simplifier = new MarkdownSimplifier((markdown) =>
    editor.ctx.get(remarkCtx).parse(markdown)
  );
  const remarkNotation = $remark("remarkNotation", () => () => (tree: Root, file) => {
    const source = String(file.value);
    simplifier.rememberDefinitions(source);
    annotateNotation(tree, source);
  });
  editor
    // HTMLサポート: デフォルトのhtmlスキーマを上書き
    .use(htmlSchema)
    .use(htmlBlockSchema)
    // リンクのhrefの表記を保つ
    .use(linkHrefSchema)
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
        handlers: {
          ...prev.handlers,
          ...customOptions.handlers,
          root: createRootHandler(simplifier),
        },
      }));
    });
}
