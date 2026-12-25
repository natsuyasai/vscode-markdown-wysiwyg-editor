import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import type { Node } from "@milkdown/kit/prose/model";
import {
  type EditorState,
  NodeSelection,
  Plugin,
  PluginKey,
  type Selection,
  TextSelection,
  type Transaction,
} from "@milkdown/kit/prose/state";
import { Mapping } from "@milkdown/kit/prose/transform";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/utils";
import { findChangedBlocks, forEachBlock, type Range, replaceDecorations } from "./changedBlocks";
import { findInlineHtml, type InlineHtmlNode, isHtmlBlock, shift } from "./htmlInline";
import { HTML_NODE, isHtmlEdit } from "./replaceHtml";
import { readSelectionFromDom } from "./selectionSync";

interface InlineHtmlState {
  /** タグを表示しているノードの位置 */
  revealed: ReadonlySet<number>;
  decorations: DecorationSet;
}

/** 表示の状態が変わったことだけを知らせるトランザクション */
const REFRESH = "refresh";

function collect(doc: Node, range: Range): InlineHtmlNode[] {
  const nodes: InlineHtmlNode[] = [];
  forEachBlock(doc, range, (block, position) => {
    nodes.push(...shift(findInlineHtml(block), position));
  });
  return nodes;
}

/** カーソルか選択が触れている組（単独のものはそれ自身）の位置 */
function findTouched(doc: Node, { from, to }: Selection): Set<number> {
  const touched = new Set<number>();
  doc.nodesBetween(from, to, (block, start) => {
    if (!block.isTextblock) {
      return true;
    }
    for (const { position, partner = position } of shift(findInlineHtml(block), start)) {
      if (from <= Math.max(position, partner) + 1 && to >= Math.min(position, partner)) {
        touched.add(position);
      }
    }
    return false;
  });
  return touched;
}

function decorateNode(
  position: number,
  kind: InlineHtmlNode["kind"],
  isRevealed: boolean
): Decoration {
  const spec = { htmlInline: kind, htmlRevealed: isRevealed };
  return Decoration.node(position, position + 1, {}, spec);
}

function decorate(nodes: readonly InlineHtmlNode[], revealed: ReadonlySet<number>): Decoration[] {
  return nodes.flatMap(({ position, partner, kind, wrapper }) => {
    const decorations = [decorateNode(position, kind, revealed.has(position))];
    if (wrapper && partner !== undefined) {
      const attributes = { ...wrapper.attributes, nodeName: wrapper.tagName };
      decorations.push(Decoration.inline(position + 1, partner, attributes));
    }
    return decorations;
  });
}

/** 表示するかどうかが変わったタグだけを付け替える */
function changeRevealed(
  decorations: DecorationSet,
  doc: Node,
  before: ReadonlySet<number>,
  after: ReadonlySet<number>
): DecorationSet {
  const old: Decoration[] = [];
  const next: Decoration[] = [];
  for (const position of [...before, ...after]) {
    if (before.has(position) === after.has(position)) {
      continue;
    }
    for (const decoration of decorations.find(position, position + 1)) {
      const { htmlInline } = decoration.spec as { htmlInline?: InlineHtmlNode["kind"] };
      if (decoration.from === position && htmlInline !== undefined) {
        old.push(decoration);
        next.push(decorateNode(position, htmlInline, after.has(position)));
      }
    }
  }
  return old.length === 0 ? decorations : decorations.remove(old).add(doc, next);
}

function isSame(a: ReadonlySet<number>, b: ReadonlySet<number>): boolean {
  return a.size === b.size && [...a].every((position) => b.has(position));
}

/**
 * 編集で片方だけ消えた組の、残ったタグも消す
 *
 * 選択範囲が片方のタグだけを含むと、残ったタグが後ろの文章全体に効いてしまうため。
 */
function removeOrphans(
  transactions: readonly Transaction[],
  before: EditorState,
  after: EditorState
): Transaction | undefined {
  const mapping = new Mapping();
  for (const { mapping: next } of transactions) {
    mapping.appendMapping(next);
  }
  const nodes = collect(before.doc, findChangedBlocks(before.doc, after.doc, mapping).old);
  // mapResultの削除の判定は、直前への挿入でも真になるため、ノードの範囲が残るかで調べる
  const isDeleted = (position: number) => mapping.map(position, 1) >= mapping.map(position + 1, -1);
  const orphans = nodes
    .filter(
      ({ position, partner }) => partner !== undefined && !isDeleted(position) && isDeleted(partner)
    )
    .map(({ position }) => ({ position, mapped: mapping.map(position, 1) }))
    .filter(
      ({ position, mapped }) =>
        mapped < after.doc.content.size &&
        before.doc.nodeAt(position)?.eq(after.doc.nodeAt(mapped) ?? before.doc)
    );
  if (orphans.length === 0) {
    return undefined;
  }
  const { tr } = after;
  for (const { mapped } of orphans.toSorted((a, b) => b.mapped - a.mapped)) {
    tr.delete(mapped, mapped + 1);
  }
  return tr;
}

const graphemes = new Intl.Segmenter();

/**
 * 左右の矢印キーで、カーソルの隣のHTMLを1つずつ通る
 *
 * 編集できない要素の前後では、ブラウザの移動は向きによって要素を飛び越えたり、同じ位置にとどまったりする。
 */
export function moveAroundHtml(view: EditorView, event: KeyboardEvent): boolean {
  const { selection, doc, tr } = view.state;
  const isArrow = event.key === "ArrowLeft" || event.key === "ArrowRight";
  if (
    !isArrow ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    !(selection instanceof TextSelection) ||
    !(event.shiftKey || selection.empty)
  ) {
    return false;
  }
  const { $head, $anchor } = selection;
  const isForward = event.key === "ArrowRight";
  const direction = isForward ? 1 : -1;
  const [next, passed] = isForward
    ? [$head.nodeAfter, $head.nodeBefore]
    : [$head.nodeBefore, $head.nodeAfter];
  let distance: number;
  if (next?.type.name === HTML_NODE) {
    if (!event.shiftKey) {
      const position = isForward ? $head.pos : $head.pos - 1;
      view.dispatch(tr.setSelection(NodeSelection.create(doc, position)));
      return true;
    }
    distance = 1;
  } else if (event.shiftKey && passed?.type.name === HTML_NODE && next?.isText) {
    const letters = [...graphemes.segment(next.text ?? "")];
    distance = letters.at(isForward ? 0 : -1)?.segment.length ?? 1;
  } else {
    return false;
  }
  const head = doc.resolve($head.pos + distance * direction);
  view.dispatch(tr.setSelection(TextSelection.between($anchor, head)));
  return true;
}

/** 選択しているHTMLを入力で置き換えないよう、HTMLの直後にカーソルを移す */
function moveAfterSelectedHtml(view: EditorView): boolean {
  const { selection, tr, schema } = view.state;
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== HTML_NODE) {
    return false;
  }
  let caret = selection.to;
  if (isHtmlBlock(selection.$from.parent)) {
    const end = selection.$from.after();
    if (
      !selection.$from
        .node(-1)
        .canReplaceWith(
          selection.$from.indexAfter(-1),
          selection.$from.indexAfter(-1),
          schema.nodes.paragraph
        )
    ) {
      return false;
    }
    tr.insert(end, schema.nodes.paragraph.create());
    caret = end + 1;
  }
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, caret)));
  return true;
}

/** IMEの変換は選択を置き換えて始まるため、始まる前に選択を移す */
export function prepareComposition(view: EditorView, event: KeyboardEvent): boolean {
  if (event.keyCode === 229 && /^(?:Key|Digit|Numpad)/.test(event.code)) {
    moveAfterSelectedHtml(view);
  }
  return false;
}

/**
 * 文中のHTMLを描画する
 *
 * 対応する開始・終了タグの間に、無害化した要素を付ける。タグは普段は隠し、カーソルか選択が触れている間だけ見せる。
 * ノードの構造と書き出しは変えない。
 */
export const htmlInlinePlugin: MilkdownPlugin = $prose(() => {
  const key = new PluginKey<InlineHtmlState>("HTML_INLINE");
  let hasFocus = false;
  // 押している間に表示が変わると、文字がずれて範囲選択になってしまうため、離すまで変えない
  let isPointerDown = false;

  const findRevealed = (
    { doc, selection }: EditorState,
    transaction: Transaction,
    { revealed }: InlineHtmlState
  ): ReadonlySet<number> => {
    if (isPointerDown) {
      return new Set([...revealed].map((position) => transaction.mapping.map(position)));
    }
    return hasFocus ? findTouched(doc, selection) : new Set();
  };

  const update = (
    transaction: Transaction,
    previous: InlineHtmlState,
    state: EditorState
  ): InlineHtmlState => {
    const { doc, mapping, docChanged, before } = transaction;
    const revealed = findRevealed(state, transaction, previous);
    if (!docChanged) {
      const decorations = changeRevealed(previous.decorations, doc, previous.revealed, revealed);
      return { revealed, decorations };
    }
    const range = findChangedBlocks(before, doc, mapping).new;
    const mappedRevealed = new Set([...previous.revealed].map((position) => mapping.map(position)));
    const decorations = replaceDecorations(
      changeRevealed(previous.decorations.map(mapping, doc), doc, mappedRevealed, revealed),
      doc,
      range,
      decorate(collect(doc, range), revealed)
    );
    return { revealed, decorations };
  };

  return new Plugin<InlineHtmlState>({
    key,
    state: {
      init: (_config, { doc }) => ({
        revealed: new Set(),
        decorations: DecorationSet.create(
          doc,
          decorate(collect(doc, { from: 0, to: doc.content.size }), new Set())
        ),
      }),
      apply: (transaction, previous, _before, state) =>
        transaction.docChanged || transaction.selectionSet || transaction.getMeta(key) === REFRESH
          ? update(transaction, previous, state)
          : previous,
    },
    appendTransaction: (transactions, before, after) => {
      const isEdit = transactions.some(({ docChanged }) => docChanged);
      return isEdit && !transactions.some(isHtmlEdit)
        ? removeOrphans(transactions, before, after)
        : null;
    },
    view: (view) => {
      const refresh = () => {
        if (view.isDestroyed) {
          return;
        }
        // 表示を変えると、カーソルがエディタの状態に合わせ直される。先に利用者の動かした位置を取り込む
        readSelectionFromDom(view);
        const { doc, selection } = view.state;
        const revealed = hasFocus ? findTouched(doc, selection) : new Set<number>();
        if (!isSame(key.getState(view.state)?.revealed ?? new Set(), revealed)) {
          view.dispatch(view.state.tr.setMeta(key, REFRESH));
        }
      };
      const updateFocus = () => {
        const next = view.dom.contains(document.activeElement);
        if (next !== hasFocus) {
          hasFocus = next;
          refresh();
        }
      };
      // フォーカスが移り終わってから調べる
      const handleFocusChange = () => setTimeout(updateFocus);
      const handlePointerDown = () => {
        isPointerDown = true;
      };
      const handlePointerUp = () => {
        if (isPointerDown) {
          isPointerDown = false;
          // 離した位置の選択が反映されてから表示を変える
          setTimeout(refresh);
        }
      };
      view.dom.addEventListener("focusin", handleFocusChange);
      view.dom.addEventListener("focusout", handleFocusChange);
      view.dom.addEventListener("pointerdown", handlePointerDown);
      window.addEventListener("pointerup", handlePointerUp, true);
      window.addEventListener("pointercancel", handlePointerUp, true);
      window.addEventListener("dragend", handlePointerUp, true);
      return {
        destroy: () => {
          view.dom.removeEventListener("focusin", handleFocusChange);
          view.dom.removeEventListener("focusout", handleFocusChange);
          view.dom.removeEventListener("pointerdown", handlePointerDown);
          window.removeEventListener("pointerup", handlePointerUp, true);
          window.removeEventListener("pointercancel", handlePointerUp, true);
          window.removeEventListener("dragend", handlePointerUp, true);
        },
      };
    },
    props: {
      decorations: (state) => key.getState(state)?.decorations,
      handleTextInput: (view, _from, _to, text) => {
        if (!moveAfterSelectedHtml(view)) {
          return false;
        }
        view.dispatch(view.state.tr.insertText(text));
        return true;
      },
    },
  });
});
