import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/utils";

/**
 * ブラウザで動いたカーソルを、通知（selectionchange）が届く前でも、すぐにエディタの状態へ取り込む
 *
 * 取り込む前にエディタの状態からカーソルを決めると、利用者が動かしたカーソルを古い位置に戻してしまう。
 * 通知が届いたときと同じ処理を、その場でProseMirrorにさせる。変わっていなければ何も起きない。
 */
export function readSelectionFromDom(view: EditorView): void {
  if (!view.isDestroyed && view.hasFocus()) {
    view.dom.ownerDocument.dispatchEvent(new Event("selectionchange"));
  }
}

/** キーを、直前までに動かしたカーソルの位置で処理させる */
export function readSelectionBeforeKey(view: EditorView, event: KeyboardEvent): boolean {
  if (!event.isComposing && !view.composing) {
    readSelectionFromDom(view);
  }
  return false;
}

/** イベントの既定の動作でカーソルが動いた後、溜まっているタイマーより先に取り込む */
function readSelectionAfterDefault(view: EditorView): boolean {
  void scheduler.postTask(
    () => {
      if (!view.composing) {
        readSelectionFromDom(view);
      }
    },
    { priority: "user-blocking" }
  );
  return false;
}

/**
 * フォーカスした直後にキーやマウスで動かしたカーソルが、元の位置に戻らないようにする
 *
 * ProseMirrorは、フォーカスの20ms後にカーソルを自分の状態に合わせ直す。遅い環境では、それがカーソルの移動と
 * 通知の間に割り込む。
 */
export const selectionSyncPlugin: MilkdownPlugin = $prose(
  () =>
    new Plugin({
      key: new PluginKey("SELECTION_SYNC"),
      props: {
        handleDOMEvents: {
          keydown: readSelectionAfterDefault,
          mousedown: readSelectionAfterDefault,
        },
      },
    })
);
