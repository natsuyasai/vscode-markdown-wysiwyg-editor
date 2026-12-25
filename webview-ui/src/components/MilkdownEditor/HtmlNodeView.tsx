import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection, Selection } from "@milkdown/kit/prose/state";
import type { Decoration, EditorView, NodeView } from "@milkdown/kit/prose/view";
import { createRoot } from "react-dom/client";
import { classifyHtmlBlock } from "../../utilities/classifyHtmlBlock";
import { HTML_PREVIEW_ATTRIBUTE } from "../../utilities/headingElements";
import { SanitizedMarkdown } from "../SanitizedMarkdown";
import {
  createHtmlReplacement,
  draftValue,
  EMPTY_HTML,
  HTML_NODE,
  sourceOf,
} from "./replaceHtmlBlock";

export interface HtmlNodeViewOptions {
  /** 文書のディレクトリ。エディタを作った後に分かることがあるため、描画のたびに取得する */
  getBaseUri: () => string;
  parse: (markdown: string) => Node | undefined;
}

interface Content {
  dom: HTMLElement;
  destroy?: () => void;
}

/** 編集中のソース */
interface Editing {
  textarea: HTMLTextAreaElement;
  /** 編集を始めたときのノードの値 */
  original: string;
}

/** 開いている編集欄。フォーカスが必要なため、エディタごとに1つだけ */
const activeViews = new WeakMap<EditorView, HtmlNodeView>();
const viewsByDom = new WeakMap<globalThis.Node, HtmlNodeView>();

export function getEditingHtmlView(view: EditorView): HtmlNodeView | undefined {
  return activeViews.get(view);
}

/** `position` にあるHTMLブロックのソース編集を始める */
export function openHtmlEditor(view: EditorView, position: number): boolean {
  const dom = view.nodeDOM(position);
  return (dom && viewsByDom.get(dom)?.startEditing()) ?? false;
}

/** ソースを文字列のまま表示する要素 */
function createSourceElement(html: string, tagName: "div" | "span", attribute: string): Content {
  const dom = document.createElement(tagName);
  dom.setAttribute(attribute, "");
  dom.textContent = html;
  return { dom };
}

function createPreview(html: string, baseUri: string): Content {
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

function createBlockContent(html: string, baseUri: string): Content {
  switch (classifyHtmlBlock(html)) {
    case "preview":
      return createPreview(html, baseUri);
    case "fragment":
      return createSourceElement(html, "div", "data-html-fragment");
    case "source":
      return createSourceElement(html, "div", "data-html-source");
  }
}

export function isMarkedAsBlock(decorations: readonly Decoration[]): boolean {
  return decorations.some(({ spec }) => (spec as { htmlBlock?: boolean }).htmlBlock === true);
}

/** HTMLの表示。ブロックのHTMLは描画結果を表示し、その場でソースを編集できる */
export class HtmlNodeView implements NodeView {
  readonly dom = document.createElement("span");
  readonly #view: EditorView;
  readonly #getPos: () => number | undefined;
  readonly #options: HtmlNodeViewOptions;
  #node: Node;
  #isBlock: boolean;
  #content: Content | undefined;
  #editing: Editing | undefined;
  /** 編集途中のソースを文書へ反映している間の、反映する値 */
  #syncingValue: string | undefined;

  constructor(
    node: Node,
    view: EditorView,
    getPos: () => number | undefined,
    decorations: readonly Decoration[],
    options: HtmlNodeViewOptions
  ) {
    this.#node = node;
    this.#view = view;
    this.#getPos = getPos;
    this.#isBlock = isMarkedAsBlock(decorations);
    this.#options = options;
    this.dom.setAttribute("data-type", HTML_NODE);
    viewsByDom.set(this.dom, this);
    this.#render();
  }

  get position(): number | undefined {
    return this.#getPos();
  }

  get #value(): string {
    return this.#node.attrs.value as string;
  }

  update(next: Node, decorations: readonly Decoration[]): boolean {
    if (next.type !== this.#node.type) {
      return false;
    }
    const isBlock = isMarkedAsBlock(decorations);
    const isSameValue = next.attrs.value === this.#value;
    const canKeep = this.#editing
      ? isSameValue || next.attrs.value === this.#syncingValue
      : isSameValue && isBlock === this.#isBlock;
    if (!canKeep) {
      // 編集中でも、外部で変わった内容を優先して作り直す
      return false;
    }
    this.#node = next;
    this.#isBlock = isBlock;
    return true;
  }

  /** 中の部品（編集欄、ボタン、リンク、折りたたみ）の操作を、エディタに処理させない */
  stopEvent(event: Event): boolean {
    return (
      event instanceof KeyboardEvent ||
      (event.target instanceof Element &&
        event.target.closest("textarea, button, summary") !== null)
    );
  }

  destroy(): void {
    this.#stopEditing();
    this.#content?.destroy?.();
  }

  startEditing(): boolean {
    const position = this.#getPos();
    if (this.#editing || !this.#view.editable || position === undefined) {
      return false;
    }
    const textarea = document.createElement("textarea");
    textarea.setAttribute("aria-label", "HTMLのソース");
    textarea.spellcheck = false;
    textarea.rows = 1;
    textarea.value = sourceOf(this.#value);
    textarea.addEventListener("keydown", this.#handleKeyDown);
    textarea.addEventListener("blur", this.#handleBlur);

    this.#editing = { textarea, original: this.#value };
    activeViews.set(this.#view, this);
    this.#content?.destroy?.();
    this.#content = undefined;
    this.dom.replaceChildren(textarea);

    const { state } = this.#view;
    this.#view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, position)));
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    return true;
  }

  /** 編集欄を開いたまま、入力した内容を文書へ反映する */
  syncDraft(): void {
    const position = this.#getPos();
    if (!this.#editing || position === undefined) {
      return;
    }
    const { textarea, original } = this.#editing;
    const { state } = this.#view;
    const value =
      textarea.value === sourceOf(original)
        ? original
        : draftValue(state, position, textarea.value);
    if (value === this.#value) {
      return;
    }
    this.#syncingValue = value;
    this.#view.dispatch(state.tr.setNodeAttribute(position, "value", value));
    this.#syncingValue = undefined;
  }

  /** 編集を終える。`focusEditor` なら、編集したブロックを選択してエディタにフォーカスを戻す */
  finishEditing({ commit, focusEditor }: { commit: boolean; focusEditor: boolean }): void {
    const editing = this.#stopEditing();
    const position = this.#getPos();
    if (!editing || position === undefined) {
      return;
    }
    this.#render();
    const source = commit ? editing.textarea.value : sourceOf(editing.original);
    if (focusEditor) {
      this.#view.focus();
    }
    this.#replaceWith(source, editing.original, position, focusEditor);
  }

  #replaceWith(source: string, original: string, position: number, select: boolean): void {
    const { state } = this.#view;
    let { tr } = state;
    let end = position + this.#node.nodeSize;
    if (source.trim() === "" && original === EMPTY_HTML) {
      // 挿入したHTMLに何も入力しなかった。挿入する前の空の段落に戻して、続けて入力できるようにする
      const { $from } = NodeSelection.create(state.doc, position);
      tr.replaceWith($from.before(), $from.after(), $from.parent.type.create());
      end = position;
    } else if (source !== "" && source === sourceOf(original)) {
      if (this.#value !== original) {
        tr.setNodeAttribute(position, "value", original);
      }
    } else {
      const replacement = createHtmlReplacement(state, position, source, this.#options.parse);
      tr = replacement.tr;
      end = replacement.to;
    }
    if (select) {
      // 空にしたときは、元の位置が文書の外になることがある
      const isStillHtml =
        end > position && end <= position + 2 && tr.doc.nodeAt(position)?.type.name === HTML_NODE;
      tr.setSelection(
        isStillHtml
          ? NodeSelection.create(tr.doc, position)
          : Selection.near(tr.doc.resolve(end), -1)
      );
    }
    if (tr.docChanged || tr.selectionSet) {
      this.#view.dispatch(tr);
    }
  }

  /** 表示を戻さずに編集をやめる。エディタを破棄する前に、残った編集欄が文書を変えないようにする */
  abandonEditing(): void {
    this.#stopEditing();
  }

  #stopEditing(): Editing | undefined {
    const editing = this.#editing;
    // 編集欄を取り除くとblurが起きるため、先に編集中でなくする
    this.#editing = undefined;
    if (editing && activeViews.get(this.#view) === this) {
      activeViews.delete(this.#view);
    }
    return editing;
  }

  readonly #handleKeyDown = (event: KeyboardEvent): void => {
    if (event.isComposing) {
      return;
    }
    const isConfirm = event.key === "Enter" && (event.ctrlKey || event.metaKey);
    if (!isConfirm && event.key !== "Escape") {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.finishEditing({ commit: isConfirm, focusEditor: true });
  };

  readonly #handleBlur = (): void => {
    if (!this.#editing) {
      return;
    }
    if (document.hasFocus()) {
      this.finishEditing({ commit: true, focusEditor: false });
    } else {
      // 別のウィンドウへ移っただけなら、戻ったときに続けられるようにする
      this.syncDraft();
    }
  };

  #render(): void {
    this.#content?.destroy?.();
    if (!this.#isBlock) {
      this.#content = createSourceElement(this.#value, "span", "data-html-inline");
      this.dom.replaceChildren(this.#content.dom);
      return;
    }
    this.#content = createBlockContent(this.#value, this.#options.getBaseUri());
    this.dom.replaceChildren(this.#content.dom, this.#createEditButton());
  }

  #createEditButton(): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "html-edit-button";
    button.textContent = "HTMLを編集";
    button.addEventListener("click", () => this.startEditing());
    return button;
  }
}
