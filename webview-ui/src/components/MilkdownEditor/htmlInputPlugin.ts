import { parserCtx } from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import type { ResolvedPos } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/utils";
import { isAllowedInlineTag, parseTag } from "../../utilities/inlineHtml";
import { HTML_NODE, markHtmlEdit, parseInline } from "./replaceHtml";

/** 直前にHTMLにした入力 */
interface Conversion {
  position: number;
  text: string;
}

/** カーソルの直前にある、閉じる前のタグ */
function textBeforeCaret($caret: ResolvedPos): string {
  const { nodeBefore } = $caret;
  const isCode =
    $caret.parent.type.spec.code ||
    nodeBefore?.marks.some(({ type }) => type.name === "inlineCode");
  return isCode ? "" : (/<\/?[a-z][^<>]*$/.exec(nodeBefore?.text ?? "")?.[0] ?? "");
}

const key = new PluginKey<Conversion | null>("HTML_INPUT");

/** 直前にHTMLにした入力を、文字に戻す */
export function revertHtmlInput(view: EditorView, event: KeyboardEvent): boolean {
  const { state } = view;
  const conversion = key.getState(state);
  if (
    !conversion ||
    event.key !== "Backspace" ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.isComposing
  ) {
    return false;
  }
  const { position, text } = conversion;
  const marks = state.doc.nodeAt(position)?.marks;
  const tr = state.tr.replaceWith(position, position + 1, state.schema.text(text, marks));
  tr.setSelection(TextSelection.create(tr.doc, position + text.length));
  // 終了タグを文字に戻したとき、開始タグまで消さない
  view.dispatch(markHtmlEdit(tr));
  return true;
}

/**
 * 既知のタグを入力し終えたら、HTMLにする
 *
 * 型引数（`List<T>`）などと区別するため、無害化で許可される小文字のタグだけを対象にする。
 */
export const htmlInputPlugin: MilkdownPlugin = $prose((ctx) => {
  const convert = (view: EditorView, from: number, to: number): boolean => {
    const { state } = view;
    const $from = state.doc.resolve(from);
    const text = textBeforeCaret($from) + ">";
    const tag = parseTag(text);
    if (!tag || !isAllowedInlineTag(tag.name)) {
      return false;
    }
    // 引用符の対応など、Markdownとして読んだときにHTMLになるかを確かめる
    const parsed = parseInline(text, ctx.get(parserCtx));
    if (parsed.childCount !== 1 || parsed.firstChild?.type.name !== HTML_NODE) {
      return false;
    }
    const position = from - (text.length - 1);
    const node = state.schema.nodes[HTML_NODE].create({ value: text }, null, $from.marks());
    const tr = state.tr.replaceWith(position, to, node);
    tr.setSelection(TextSelection.create(tr.doc, position + 1));
    view.dispatch(tr.setMeta(key, { position, text } satisfies Conversion).scrollIntoView());
    return true;
  };

  return new Plugin<Conversion | null>({
    key,
    state: {
      init: () => null,
      apply: (transaction, previous) => {
        const conversion = transaction.getMeta(key) as Conversion | undefined;
        if (conversion) {
          return conversion;
        }
        return transaction.docChanged || transaction.selectionSet ? null : previous;
      },
    },
    props: {
      handleTextInput: (view, from, to, text) =>
        text === ">" && !view.composing && convert(view, from, to),
    },
  });
});
