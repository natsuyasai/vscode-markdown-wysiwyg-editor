import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerPendingEditsFlusher } from "@/utilities/pendingEditsFlusher";
import { vscode } from "@/utilities/vscode";
import { useHistoryKeys } from "./useHistoryKeys";

/** 対象の要素を作り、キーを押す。VS Codeのキー転送（windowのバブリング）に届いたかも返す */
function press(html: string, init: KeyboardEventInit) {
  document.body.innerHTML = html;
  const target = document.querySelector("[data-target]") ?? document.body;
  const forwarded = vi.fn();
  window.addEventListener("keydown", forwarded);
  const reachedTarget = vi.fn();
  target.addEventListener("keydown", reachedTarget);
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  window.removeEventListener("keydown", forwarded);
  return {
    event,
    reachedTarget: reachedTarget.mock.calls.length > 0,
    forwardedToVsCode: forwarded.mock.calls.length > 0,
  };
}

const EDITOR = `<div class="ProseMirror" contenteditable="true"><p data-target>本文</p></div>`;

describe("useHistoryKeys", () => {
  const sent: { type: string }[] = [];

  beforeEach(() => {
    sent.length = 0;
    vi.spyOn(vscode, "postMessage").mockImplementation((message) => {
      sent.push(message);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it.each([
    ["Ctrl+Z", { key: "z", ctrlKey: true }, "undo"],
    ["CapsLock中のCtrl+Z", { key: "Z", ctrlKey: true }, "undo"],
    ["Ctrl+Shift+Z", { key: "Z", ctrlKey: true, shiftKey: true }, "redo"],
    ["Ctrl+Y", { key: "y", ctrlKey: true }, "redo"],
    ["英字以外の配列でのCtrl+Z", { key: "я", code: "KeyZ", ctrlKey: true }, "undo"],
  ])("編集領域の%sは、%sとして拡張機能へ1回だけ送ること", (_label, init, type) => {
    renderHook(() => useHistoryKeys());
    const result = press(EDITOR, init);
    expect(sent).toEqual([{ type }]);
    expect(result.event.defaultPrevented).toBe(true);
    expect(result.reachedTarget).toBe(false);
    expect(result.forwardedToVsCode).toBe(false);
  });

  it("macOSではCmdキーを使い、Ctrlキーの組み合わせは扱わないこと", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    renderHook(() => useHistoryKeys());
    press(EDITOR, { key: "z", ctrlKey: true });
    press(EDITOR, { key: "y", metaKey: true });
    expect(sent).toEqual([]);
    press(EDITOR, { key: "z", metaKey: true });
    press(EDITOR, { key: "z", metaKey: true, shiftKey: true });
    expect(sent).toEqual([{ type: "undo" }, { type: "redo" }]);
  });

  it.each([
    ["修飾キーなし", { key: "z" }],
    ["AltGrとの組み合わせ", { key: "z", ctrlKey: true, altKey: true }],
    ["別のキー", { key: "b", ctrlKey: true }],
    ["IMEの変換中", { key: "z", ctrlKey: true, isComposing: true }],
  ])("%sのキーは扱わないこと", (_label, init) => {
    renderHook(() => useHistoryKeys());
    const result = press(EDITOR, init);
    expect(sent).toEqual([]);
    expect(result.event.defaultPrevented).toBe(false);
    expect(result.reachedTarget).toBe(true);
  });

  it.each([
    ["入力欄", `<input data-target />`],
    ["複数行の入力欄", `<textarea data-target></textarea>`],
    [
      "数式の編集欄",
      `<div class="milkdown-latex-inline-edit"><div class="ProseMirror" data-target></div></div>`,
    ],
  ])("%sでは、その欄の元に戻す動作に任せ、文書は元に戻さないこと", (_label, html) => {
    renderHook(() => useHistoryKeys());
    const result = press(html, { key: "z", ctrlKey: true });
    expect(sent).toEqual([]);
    expect(result.event.defaultPrevented).toBe(false);
    expect(result.reachedTarget).toBe(true);
    expect(result.forwardedToVsCode).toBe(false);
  });

  it("アンマウントすると、キーを扱わなくなること", () => {
    const { unmount } = renderHook(() => useHistoryKeys());
    unmount();
    press(EDITOR, { key: "z", ctrlKey: true });
    expect(sent).toEqual([]);
  });

  it.each([
    ["Ctrl+Z", { key: "z", ctrlKey: true }],
    ["Ctrl+Y", { key: "y", ctrlKey: true }],
  ])(
    "閲覧モードの%sは、拡張機能へ送らず、VS Codeにも渡さないこと（見えないまま文書が戻らない）",
    (_label, init) => {
      renderHook(() => useHistoryKeys(true));
      const result = press(`<div class="markdown-viewer"><p data-target>本文</p></div>`, init);

      expect(sent).toEqual([]);
      expect(result.event.defaultPrevented).toBe(true);
      expect(result.forwardedToVsCode).toBe(false);
    }
  );
});

describe("元に戻す・やり直しの要求", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(["undo", "redo"] as const)("%sを送る前に、未反映の編集を送ること", (type) => {
    const order: string[] = [];
    vi.spyOn(console, "log").mockImplementation((message: { type: string }) => {
      order.push(message.type);
    });
    const unregister = registerPendingEditsFlusher(() => {
      vscode.postMessage({ type: "update", payload: "編集" });
    });
    vscode.postMessage({ type });
    unregister();
    expect(order).toEqual(["update", type]);
  });
});
