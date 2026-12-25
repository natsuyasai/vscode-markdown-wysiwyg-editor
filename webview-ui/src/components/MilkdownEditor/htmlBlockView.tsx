import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import type { Node } from "@milkdown/kit/prose/model";
import { type EditorState, Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type NodeView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/utils";
import { createRoot } from "react-dom/client";
import { classifyHtmlBlock } from "../../utilities/classifyHtmlBlock";
import { HTML_PREVIEW_ATTRIBUTE } from "../../utilities/headingElements";
import { SanitizedMarkdown } from "../SanitizedMarkdown";
import { createHtmlElement, isBlockHtml } from "./htmlPlugin";

const HTML_NODE = "html";

/** 段落の唯一の子で、ブロックのHTMLであるノードの範囲に印を付ける */
function markHtmlBlocks(doc: Node): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, position) => {
    if (!node.isTextblock) {
      return true;
    }
    const child = node.childCount === 1 ? node.firstChild : null;
    if (
      node.type.name === "paragraph" &&
      child?.type.name === HTML_NODE &&
      isBlockHtml(child.attrs.value as string)
    ) {
      const start = position + 1;
      decorations.push(Decoration.node(start, start + child.nodeSize, {}, { htmlBlock: true }));
    }
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

function isMarkedAsBlock(decorations: readonly Decoration[]): boolean {
  return decorations.some(({ spec }) => (spec as { htmlBlock?: boolean }).htmlBlock === true);
}

/** ソースを文字列のまま表示する要素 */
function createSourceElement(html: string, attribute: string): HTMLElement {
  const dom = document.createElement("div");
  dom.setAttribute(attribute, "");
  dom.textContent = html;
  return dom;
}

function createPreview(html: string, baseUri: string): { dom: HTMLElement; destroy: () => void } {
  const dom = document.createElement("div");
  dom.setAttribute(HTML_PREVIEW_ATTRIBUTE, "");
  const root = createRoot(dom);
  root.render(<SanitizedMarkdown baseUri={baseUri}>{html}</SanitizedMarkdown>);
  return {
    dom,
    // エディタはReactの描画の途中（テーマの切り替えなど）でも破棄される。その間は同期的に取り外せない
    destroy: () => queueMicrotask(() => root.unmount()),
  };
}

function createBlockContent(
  html: string,
  baseUri: string
): { dom: HTMLElement; destroy?: () => void } {
  switch (classifyHtmlBlock(html)) {
    case "preview":
      return createPreview(html, baseUri);
    case "fragment":
      return { dom: createSourceElement(html, "data-html-fragment") };
    case "source":
      return { dom: createSourceElement(html, "data-html-source") };
  }
}

/** プレビューの中で完結し、エディタに処理させない操作か */
function isHandledInPreview(event: Event): boolean {
  // プレビューの中の部品にフォーカスがあるときのキー入力。文書の編集にしない
  if (event instanceof KeyboardEvent) {
    return true;
  }
  // 折りたたみの開閉
  return event.target instanceof Element && event.target.closest("summary") !== null;
}

function createHtmlView(node: Node, isBlock: boolean, getBaseUri: () => string): NodeView {
  const html = node.attrs.value as string;
  const { dom, destroy }: { dom: HTMLElement; destroy?: () => void } = isBlock
    ? createBlockContent(html, getBaseUri())
    : { dom: createHtmlElement(html, false) };
  dom.setAttribute("data-type", HTML_NODE);
  return {
    dom,
    // 段落の中で唯一の子でなくなったときなど、表示方法が変わるときは作り直す
    update: (next, decorations) =>
      next.type === node.type &&
      next.attrs.value === html &&
      isMarkedAsBlock(decorations) === isBlock,
    stopEvent: isHandledInPreview,
    destroy,
  };
}

/**
 * ブロックのHTMLを、閲覧モードと同じ基準で無害化した描画結果で表示する
 *
 * 表示だけを差し替え、ノードの構造と書き出しは変えない（編集していないHTMLを元の表記のまま保存するため）。
 *
 * @param getBaseUri 文書のディレクトリ。エディタを作った後に分かることがあるため、描画のたびに取得する
 */
export function createHtmlBlockPlugin(getBaseUri: () => string): MilkdownPlugin {
  return $prose(() => {
    const key = new PluginKey<DecorationSet>("HTML_BLOCK");
    return new Plugin<DecorationSet>({
      key,
      state: {
        init: (_config, state: EditorState) => markHtmlBlocks(state.doc),
        apply: (transaction, marks) =>
          transaction.docChanged ? markHtmlBlocks(transaction.doc) : marks,
      },
      props: {
        decorations: (state) => key.getState(state),
        nodeViews: {
          [HTML_NODE]: (node, _view, _getPos, decorations) =>
            createHtmlView(node, isMarkedAsBlock(decorations), getBaseUri),
        },
      },
    });
  });
}
