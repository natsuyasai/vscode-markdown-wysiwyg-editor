import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection, Selection, type Transaction } from "@milkdown/kit/prose/state";
import type { Decoration, EditorView, NodeView } from "@milkdown/kit/prose/view";
import { createRoot } from "react-dom/client";
import { classifyHtmlBlock } from "../../utilities/classifyHtmlBlock";
import { HTML_PREVIEW_ATTRIBUTE } from "../../utilities/headingElements";
import { type InlineHtmlKind, parseTag, renameTag } from "../../utilities/inlineHtml";
import { SanitizedMarkdown } from "../SanitizedMarkdown";
import { findPartner } from "./htmlInline";
import {
  createHtmlReplacement,
  draftValue,
  EMPTY_HTML,
  HTML_NODE,
  isBesideContent,
  markHtmlEdit,
  sourceOf,
} from "./replaceHtml";

export interface HtmlNodeViewOptions {
  /** 文書のディレクトリ。エディタを作った後に分かることがあるため、描画のたびに取得する */
  getBaseUri: () => string;
  parse: (markdown: string) => Node | undefined;
}

type HtmlKind = "block" | InlineHtmlKind;

interface Content {
  dom: HTMLElement;
  destroy?: () => void;
}

/** 編集中のソース */
interface Editing {
  field: HTMLInputElement | HTMLTextAreaElement;
  /** 編集を始めたときのノードの値 */
  original: string;
  /** 対応するタグの、同じ段落の中での相対位置 */
  partnerOffset?: number;
}

/** 開いている編集欄。フォーカスが必要なため、エディタごとに1つだけ */
const activeViews = new WeakMap<EditorView, HtmlNodeView>();
const viewsByDom = new WeakMap<globalThis.Node, HtmlNodeView>();

export function getEditingHtmlView(view: EditorView): HtmlNodeView | undefined {
  return activeViews.get(view);
}

/** `position` にあるHTMLのソース編集を始める */
export function openHtmlEditor(view: EditorView, position: number): boolean {
  const dom = view.nodeDOM(position);
  return (dom && viewsByDom.get(dom)?.startEditing()) ?? false;
}

/** ソースを文字列のまま表示する要素 */
function createSourceElement(html: string, attribute: string): Content {
  const dom = document.createElement("div");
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
      return createSourceElement(html, "data-html-fragment");
    case "source":
      return createSourceElement(html, "data-html-source");
  }
}

interface HtmlSpec {
  htmlBlock?: boolean;
  htmlInline?: InlineHtmlKind;
  htmlRevealed?: boolean;
}

function readSpec(decorations: readonly Decoration[]): { kind: HtmlKind; isRevealed: boolean } {
  const spec = Object.assign(
    {},
    ...decorations.map((decoration) => decoration.spec as HtmlSpec)
  ) as HtmlSpec;
  return {
    kind: spec.htmlBlock ? "block" : (spec.htmlInline ?? "label"),
    isRevealed: spec.htmlRevealed ?? false,
  };
}

/** HTMLの表示。描画結果かタグを表示し、その場でソースを編集できる */
export class HtmlNodeView implements NodeView {
  readonly dom = document.createElement("span");
  readonly #view: EditorView;
  readonly #getPos: () => number | undefined;
  readonly #options: HtmlNodeViewOptions;
  #node: Node;
  #kind: HtmlKind;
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
    const { kind, isRevealed } = readSpec(decorations);
    this.#node = node;
    this.#view = view;
    this.#getPos = getPos;
    this.#kind = kind;
    this.#options = options;
    this.dom.setAttribute("data-type", HTML_NODE);
    this.dom.toggleAttribute("data-html-revealed", isRevealed);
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
    const { kind, isRevealed } = readSpec(decorations);
    const isSameValue = next.attrs.value === this.#value;
    const canKeep = this.#editing
      ? isSameValue || next.attrs.value === this.#syncingValue
      : isSameValue && kind === this.#kind;
    if (!canKeep) {
      // 編集中でも、外部で変わった内容を優先して作り直す
      return false;
    }
    this.#node = next;
    this.#kind = kind;
    this.dom.toggleAttribute("data-html-revealed", isRevealed);
    return true;
  }

  /** 中の部品（編集欄、ボタン、タグ、折りたたみ）の操作を、エディタに処理させない */
  stopEvent(event: Event): boolean {
    if (event instanceof KeyboardEvent) {
      return true;
    }
    return (
      event.target instanceof Element &&
      event.target.closest("textarea, input, button, summary, [data-html-inline]") !== null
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
    const { state } = this.#view;
    const partner = findPartner(state.doc, position);
    const field = this.#createField(isBesideContent(state, position));
    this.#editing = {
      field,
      original: this.#value,
      partnerOffset: partner === undefined ? undefined : partner - position,
    };
    activeViews.set(this.#view, this);
    this.#content?.destroy?.();
    this.#content = undefined;
    this.dom.replaceChildren(field);

    this.#view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, position)));
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
    return true;
  }

  #createField(isSingleLine: boolean): Editing["field"] {
    const field = document.createElement(isSingleLine ? "input" : "textarea");
    if (field instanceof HTMLTextAreaElement) {
      field.rows = 1;
    }
    field.setAttribute("aria-label", "HTMLのソース");
    field.spellcheck = false;
    field.value = sourceOf(this.#value);
    field.addEventListener("keydown", this.#handleKeyDown);
    field.addEventListener("blur", this.#handleBlur);
    return field;
  }

  /** 編集欄を開いたまま、入力した内容を文書へ反映する */
  syncDraft(): void {
    const position = this.#getPos();
    if (!this.#editing || position === undefined) {
      return;
    }
    const { field, original } = this.#editing;
    const { state } = this.#view;
    const value =
      field.value === sourceOf(original) ? original : draftValue(state, position, field.value);
    if (value === this.#value) {
      return;
    }
    const tr = state.tr.setNodeAttribute(position, "value", value);
    this.#renamePartner(tr, position, value, this.#editing);
    this.#syncingValue = value;
    this.#view.dispatch(markHtmlEdit(tr));
    this.#syncingValue = undefined;
  }

  /** 編集を終える。`focusEditor` なら、編集したHTMLを選択してエディタにフォーカスを戻す */
  finishEditing({ commit, focusEditor }: { commit: boolean; focusEditor: boolean }): void {
    const editing = this.#stopEditing();
    const position = this.#getPos();
    if (!editing || position === undefined) {
      return;
    }
    this.#render();
    if (focusEditor) {
      this.#view.focus();
    }
    const source = commit ? editing.field.value : sourceOf(editing.original);
    const { tr, end } = this.#createChange(source, editing, position);
    if (focusEditor) {
      tr.setSelection(selectionAt(tr, position, end));
    }
    if (tr.docChanged || tr.selectionSet) {
      this.#view.dispatch(markHtmlEdit(tr));
    }
  }

  #createChange(
    source: string,
    editing: Editing,
    position: number
  ): { tr: Transaction; end: number } {
    const { state } = this.#view;
    const { original } = editing;
    const { tr } = state;
    if (source.trim() === "" && original === EMPTY_HTML) {
      // 挿入したHTMLに何も入力しなかった。挿入する前の空の段落に戻して、続けて入力できるようにする
      const { $from } = NodeSelection.create(state.doc, position);
      tr.replaceWith($from.before(), $from.after(), $from.parent.type.create());
      return { tr, end: position };
    }
    if (source !== "" && source === sourceOf(original)) {
      if (this.#value !== original) {
        tr.setNodeAttribute(position, "value", original);
        this.#renamePartner(tr, position, original, editing);
      }
      return { tr, end: position + 1 };
    }

    const replacement = createHtmlReplacement(state, position, source, this.#options.parse);
    const partner = this.#partnerPosition(editing, position);
    if (partner !== undefined && replacement.to === position) {
      // 片方を消したら、もう片方も消す
      const mapped = replacement.tr.mapping.map(partner, 1);
      replacement.tr.delete(mapped, mapped + 1);
      return { tr: replacement.tr, end: position - (partner < position ? 1 : 0) };
    }
    const next = replacement.to === position + 1 ? replacement.tr.doc.nodeAt(position) : undefined;
    if (next?.type.name === HTML_NODE) {
      this.#renamePartner(replacement.tr, position, next.attrs.value as string, editing);
    }
    return { tr: replacement.tr, end: replacement.to };
  }

  #partnerPosition({ partnerOffset }: Editing, position: number): number | undefined {
    if (partnerOffset === undefined) {
      return undefined;
    }
    const partner = position + partnerOffset;
    const { doc } = this.#view.state;
    const $partner = partner > 0 && partner < doc.content.size ? doc.resolve(partner) : undefined;
    const isTag =
      $partner?.sameParent(doc.resolve(position)) &&
      $partner.nodeAfter?.type.name === HTML_NODE &&
      parseTag($partner.nodeAfter.attrs.value as string)?.isClosing === partnerOffset > 0;
    return isTag ? partner : undefined;
  }

  /** 開始・終了タグの組が崩れないよう、対応するタグの名前を `value` に合わせる */
  #renamePartner(tr: Transaction, position: number, value: string, editing: Editing): void {
    const partner = this.#partnerPosition(editing, position);
    const tag = parseTag(value);
    if (partner === undefined || !tag || tag.isClosing !== (editing.partnerOffset ?? 0) < 0) {
      return;
    }
    const mapped = tr.mapping.map(partner, 1);
    const current = tr.doc.nodeAt(mapped)?.attrs.value as string;
    if (parseTag(current)?.name !== tag.name) {
      tr.setNodeAttribute(mapped, "value", renameTag(current, tag.name));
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

  readonly #handleKeyDown = (event: Event): void => {
    if (!(event instanceof KeyboardEvent) || event.isComposing) {
      return;
    }
    const isSingleLine = event.currentTarget instanceof HTMLInputElement;
    const isConfirm = event.key === "Enter" && (isSingleLine || event.ctrlKey || event.metaKey);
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
    this.#content = undefined;
    switch (this.#kind) {
      case "block":
        this.#content = createBlockContent(this.#value, this.#options.getBaseUri());
        this.dom.replaceChildren(this.#content.dom, this.#createEditButton());
        return;
      case "image":
        this.#content = createPreview(this.#value, this.#options.getBaseUri());
        this.dom.replaceChildren(this.#content.dom, this.#createEditButton());
        return;
      case "break":
        this.dom.replaceChildren(this.#createTag("tag"), document.createElement("br"));
        return;
      default:
        this.dom.replaceChildren(this.#createTag(this.#kind));
    }
  }

  /** 文字列のまま表示し、クリックで編集できるタグ */
  #createTag(kind: "tag" | "label" | "source"): HTMLElement {
    const tag = document.createElement("span");
    tag.setAttribute("data-html-inline", kind);
    tag.textContent = this.#value;
    tag.addEventListener("click", (event) => {
      if (!event.shiftKey) {
        this.startEditing();
      }
    });
    return tag;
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

/** 編集を終えた後の選択。HTMLのままならそれを選択し、続けてEnterで編集できるようにする */
function selectionAt({ doc }: Transaction, position: number, end: number): Selection {
  // 空にしたときは、元の位置が文書の外になることがある
  const isStillHtml =
    end > position && end <= position + 2 && doc.nodeAt(position)?.type.name === HTML_NODE;
  return isStillHtml ? NodeSelection.create(doc, position) : Selection.near(doc.resolve(end), -1);
}
