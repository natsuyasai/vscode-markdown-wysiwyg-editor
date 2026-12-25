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
import { findChangedBlocks, forEachBlock, type Range, replaceDecorations } from "./changedBlocks";
import { isHtmlBlock } from "./htmlInline";
import { getEditingHtmlView, HtmlNodeView, openHtmlEditor } from "./HtmlNodeView";
import { HTML_NODE, markHtmlEdit, updateAroundDraft } from "./replaceHtml";

function markHtmlBlocks(doc: Node, range: Range): Decoration[] {
  const decorations: Decoration[] = [];
  forEachBlock(doc, range, (block, offset) => {
    const mark = (node: Node, position: number) => {
      if (!node.isTextblock) {
        return true;
      }
      if (isHtmlBlock(node)) {
        const start = position + 1;
        decorations.push(
          Decoration.node(start, start + node.content.size, {}, { htmlBlock: true })
        );
      }
      return false;
    };
    if (mark(block, offset)) {
      block.descendants((node, position) => mark(node, offset + 1 + position));
    }
  });
  return decorations;
}

function updateMarks(marks: DecorationSet, transaction: Transaction): DecorationSet {
  const { before, doc, mapping } = transaction;
  const range = findChangedBlocks(before, doc, mapping).new;
  return replaceDecorations(marks.map(mapping, doc), doc, range, markHtmlBlocks(doc, range));
}

/** HTMLを選択してEnterを押すと、ソースの編集を始める */
export function openHtmlOnEnter(view: EditorView, event: KeyboardEvent): boolean {
  const { selection } = view.state;
  if (
    event.key !== "Enter" ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey ||
    !(selection instanceof NodeSelection) ||
    selection.node.type.name !== HTML_NODE
  ) {
    return false;
  }
  return openHtmlEditor(view, selection.from);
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
        init: (_config, { doc }: EditorState) =>
          DecorationSet.create(doc, markHtmlBlocks(doc, { from: 0, to: doc.content.size })),
        apply: (transaction, marks) =>
          transaction.docChanged ? updateMarks(marks, transaction) : marks,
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
  const tr =
    position === undefined
      ? createUpdate(view.state)
      : updateAroundDraft(view.state, position, ctx.get(parserCtx), createUpdate);
  // 外部で片方だけになったタグを、エディタが消さないようにする
  return markHtmlEdit(tr);
}
