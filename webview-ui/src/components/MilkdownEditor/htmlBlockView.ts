import { editorViewCtx, parserCtx } from "@milkdown/kit/core";
import type { Ctx, MilkdownPlugin } from "@milkdown/kit/ctx";
import type { Node } from "@milkdown/kit/prose/model";
import {
  type EditorState,
  NodeSelection,
  Plugin,
  PluginKey,
  type Transaction,
} from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/utils";
import { getEditingHtmlView, HtmlNodeView, openHtmlEditor } from "./HtmlNodeView";
import { isBlockHtml } from "./htmlPlugin";
import { HTML_NODE, updateAroundDraft } from "./replaceHtmlBlock";

/** 段落の唯一の子で、ブロックのHTMLか */
function isHtmlBlock(paragraph: Node): boolean {
  const child = paragraph.childCount === 1 ? paragraph.firstChild : null;
  return (
    paragraph.type.name === "paragraph" &&
    child?.type.name === HTML_NODE &&
    isBlockHtml(child.attrs.value as string)
  );
}

function markHtmlBlocks(doc: Node): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, position) => {
    if (!node.isTextblock) {
      return true;
    }
    if (isHtmlBlock(node)) {
      const start = position + 1;
      decorations.push(Decoration.node(start, start + node.content.size, {}, { htmlBlock: true }));
    }
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

/** HTMLブロックを選択してEnterを押すと、ソースの編集を始める */
function openOnEnter(view: EditorView, event: KeyboardEvent): boolean {
  const { selection } = view.state;
  if (
    event.key !== "Enter" ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey ||
    !(selection instanceof NodeSelection) ||
    !isHtmlBlock(selection.$from.parent)
  ) {
    return false;
  }
  if (!openHtmlEditor(view, selection.from)) {
    return false;
  }
  event.preventDefault();
  return true;
}

/**
 * ブロックのHTMLを、閲覧モードと同じ基準で無害化した描画結果で表示し、その場でソースを編集できるようにする
 *
 * 表示だけを差し替え、ノードの構造と書き出しは変えない（編集していないHTMLを元の表記のまま保存するため）。
 *
 * @param getBaseUri 文書のディレクトリ。エディタを作った後に分かることがあるため、描画のたびに取得する
 */
export function createHtmlBlockPlugin(getBaseUri: () => string): MilkdownPlugin {
  return $prose((ctx) => {
    const key = new PluginKey<DecorationSet>("HTML_BLOCK");
    const options = { getBaseUri, parse: (markdown: string) => ctx.get(parserCtx)(markdown) };
    return new Plugin<DecorationSet>({
      key,
      state: {
        init: (_config, state: EditorState) => markHtmlBlocks(state.doc),
        apply: (transaction, marks) =>
          transaction.docChanged ? markHtmlBlocks(transaction.doc) : marks,
      },
      view: () => ({
        update: (view) => {
          if (!view.editable) {
            getEditingHtmlView(view)?.finishEditing({ commit: true, focusEditor: false });
          }
        },
      }),
      props: {
        decorations: (state) => key.getState(state),
        // 段落を分割するキーの設定より先に処理する
        handleDOMEvents: { keydown: openOnEnter },
        nodeViews: {
          [HTML_NODE]: (node, view, getPos, decorations) =>
            new HtmlNodeView(node, view, getPos, decorations, options),
        },
      },
    });
  });
}

/** 編集途中のHTMLがあれば、編集欄を開いたまま文書へ反映する */
export function syncHtmlDraft(ctx: Ctx): void {
  getEditingHtmlView(ctx.get(editorViewCtx))?.syncDraft();
}

/** エディタを破棄する前に、編集途中のHTMLを文書へ反映して編集を終える */
export function takeHtmlDraft(ctx: Ctx): void {
  syncHtmlDraft(ctx);
  getEditingHtmlView(ctx.get(editorViewCtx))?.abandonEditing();
}

/** 編集途中のHTMLがあれば、それが変わらない限り編集欄を開いたまま、文書を更新する */
export function updateKeepingHtmlDraft(
  ctx: Ctx,
  createUpdate: (state: EditorState) => Transaction
): Transaction {
  const view = ctx.get(editorViewCtx);
  const position = getEditingHtmlView(view)?.position;
  return position === undefined
    ? createUpdate(view.state)
    : updateAroundDraft(view.state, position, ctx.get(parserCtx), createUpdate);
}
