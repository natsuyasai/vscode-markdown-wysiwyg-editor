import { After, Then, When } from "quickpickle";
import { expect } from "vitest";
import { userEvent } from "vitest/browser";

/** 選択の変更がまだエディタに伝わっていない状態にする。ブラウザからの通知だけを止める */
function holdNotification(event: Event): void {
  if (event.isTrusted) {
    event.stopImmediatePropagation();
  }
}

const hold = () => window.addEventListener("selectionchange", holdNotification, true);
const release = () => window.removeEventListener("selectionchange", holdNotification, true);

After("@selection-sync", () => {
  release();
  return Promise.resolve();
});

function editor(): HTMLElement {
  const element = document.querySelector<HTMLElement>(".ProseMirror");
  if (!element) {
    throw new Error("編集領域が描画されていません");
  }
  return element;
}

function textNode(text: string): Node {
  const walker = document.createTreeWalker(editor(), NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    if (walker.currentNode.textContent === text) {
      return walker.currentNode;
    }
  }
  throw new Error(`文字 "${text}" がありません`);
}

const moveCaret = (text: string, offset: number) =>
  getSelection()?.collapse(textNode(text), offset);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** カーソルを置き、エディタに伝わるまで待つ */
async function settleCaret(text: string, offset: number): Promise<void> {
  editor().focus();
  moveCaret(text, offset);
  await wait(100);
}

const firePointer = (type: "pointerdown" | "pointerup") =>
  editor().dispatchEvent(new PointerEvent(type, { bubbles: true }));

/** 操作のイベントと、その既定の動作としてのカーソルの移動を、続けて起こす */
function moveCaretBy(type: string, text: string, offset: number): void {
  const init = { bubbles: true, cancelable: true };
  editor().dispatchEvent(
    type === "keydown"
      ? new KeyboardEvent(type, { ...init, key: "Home" })
      : new MouseEvent(type, { ...init, clientX: 1, clientY: 1 })
  );
  moveCaret(text, offset);
}

When(
  "フォーカスして{string}の{int}文字目の後にカーソルを置き、{string}で{int}文字目の後へ動かした直後に処理が遅れる",
  async (_world: unknown, text: string, fromOffset: number, type: string, toOffset: number) => {
    editor().focus();
    moveCaret(text, fromOffset);
    // 置いたカーソルは伝わり、フォーカスの後の合わせ直し（20ms後）はまだ起きていない時点で動かす
    await wait(5);
    hold();
    moveCaretBy(type, text, toOffset);
    // 合わせ直しのタイマーを期限切れにして、すぐ次に走れる状態にする
    const start = performance.now();
    while (performance.now() - start < 40) {
      // 遅い環境で処理が詰まっている状態
    }
  }
);

When(
  "文字{string}の{int}文字目の後を押して離し、伝わる前に{string}の{int}文字目の後へ動かす",
  async (_world: unknown, from: string, fromOffset: number, to: string, toOffset: number) => {
    await settleCaret(to, toOffset);
    firePointer("pointerdown");
    await settleCaret(from, fromOffset);
    hold();
    firePointer("pointerup");
    moveCaret(to, toOffset);
  }
);

When(
  "文字{string}の{int}文字目の後にカーソルがあり、伝わる前に{string}の{int}文字目の後へ動かして{string}を押す",
  async (
    _world: unknown,
    from: string,
    fromOffset: number,
    to: string,
    toOffset: number,
    keys: string
  ) => {
    await settleCaret(from, fromOffset);
    hold();
    moveCaret(to, toOffset);
    await userEvent.keyboard(keys);
  }
);

Then(
  "しばらく待っても、カーソルは{string}の{int}文字目の後にある",
  async (_world: unknown, text: string, offset: number) => {
    await wait(100);
    release();
    await wait(100);
    const { anchorNode, anchorOffset } = getSelection() ?? {};
    expect({ text: anchorNode?.textContent, offset: anchorOffset }).toEqual({ text, offset });
  }
);
