/* eslint-disable @typescript-eslint/unbound-method */
import { renderHook, act, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useLinkHandler } from "@/hooks/useLinkHandler";

// vscodeモジュールをモック
vi.mock("@/utilities/vscode", () => ({
  vscode: {
    postMessage: vi.fn(),
  },
}));

function appendLink(parent: HTMLElement, href: string): HTMLAnchorElement {
  const link = document.createElement("a");
  link.setAttribute("href", href);
  link.textContent = "link";
  parent.appendChild(link);
  return link;
}

function appendHeading(parent: HTMLElement, text: string): HTMLHeadingElement {
  const heading = document.createElement("h2");
  heading.textContent = text;
  heading.scrollIntoView = vi.fn();
  parent.appendChild(heading);
  return heading;
}

/** クリックし、既定の動作が止められたかと、要素まで届いたかを返す */
function click(
  element: HTMLElement,
  init: MouseEventInit = {}
): { defaultPrevented: boolean; reachedTarget: boolean } {
  let reachedTarget = false;
  let defaultPrevented = false;
  const onClick = (event: Event) => {
    reachedTarget = true;
    defaultPrevented = event.defaultPrevented;
    // jsdomでの画面遷移を避ける
    event.preventDefault();
  };
  element.addEventListener("click", onClick);
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
  act(() => {
    element.dispatchEvent(event);
  });
  element.removeEventListener("click", onClick);
  return {
    defaultPrevented: reachedTarget ? defaultPrevented : event.defaultPrevented,
    reachedTarget,
  };
}

describe("useLinkHandler", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (document.body.contains(container)) {
      document.body.removeChild(container);
    }
  });

  it("アンカーリンクのクリックでscrollIntoViewが呼ばれること", () => {
    // ターゲット要素を作成
    const targetElement = document.createElement("h2");
    targetElement.id = "test-section";
    targetElement.textContent = "Test Section";
    container.appendChild(targetElement);

    // リンクを作成
    const link = document.createElement("a");
    link.href = "#test-section";
    link.textContent = "Go to section";
    container.appendChild(link);

    // scrollIntoViewをモック
    const scrollIntoViewMock = vi.fn();
    targetElement.scrollIntoView = scrollIntoViewMock;

    renderHook(() => useLinkHandler());

    // クリックイベントをシミュレート
    act(() => {
      link.click();
    });

    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      behavior: "smooth",
      block: "start",
    });
  });

  it("ローカルファイルへのリンクのクリックで、書かれた表記のパスとアンカーを送ること", async () => {
    const { vscode } = await import("@/utilities/vscode");
    const link = appendLink(container, "sub/other.md#target");
    renderHook(() => useLinkHandler());

    const event = click(link);

    expect(event.defaultPrevented).toBe(true);
    expect(vscode.postMessage).toHaveBeenCalledWith({
      type: "openFile",
      payload: { filePath: "sub/other.md", anchor: "#target" },
    });
  });

  it("外部リンクのクリックは、VS Codeの既定の処理に任せること", async () => {
    const { vscode } = await import("@/utilities/vscode");
    const link = appendLink(container, "https://example.invalid/");
    renderHook(() => useLinkHandler());

    const event = click(link);

    expect(event.reachedTarget).toBe(true);
    expect(vscode.postMessage).not.toHaveBeenCalled();
  });

  describe("編集領域のリンク", () => {
    let editor: HTMLDivElement;

    beforeEach(() => {
      editor = document.createElement("div");
      editor.className = "ProseMirror";
      container.appendChild(editor);
    });

    it.each(["sub/other.md", "https://example.invalid/", "#section", ""])(
      "通常のクリックでは何も開かず、移動もしないこと: %j",
      async (href) => {
        const { vscode } = await import("@/utilities/vscode");
        const heading = appendHeading(editor, "section");
        const link = appendLink(editor, href);
        renderHook(() => useLinkHandler());

        const event = click(link);

        expect(event.defaultPrevented).toBe(true);
        expect(event.reachedTarget).toBe(false);
        expect(heading.scrollIntoView).not.toHaveBeenCalled();
        expect(vscode.postMessage).not.toHaveBeenCalled();
      }
    );

    it("Ctrl+クリックでローカルファイルを開くこと", async () => {
      const { vscode } = await import("@/utilities/vscode");
      const link = appendLink(editor, "other.md");
      renderHook(() => useLinkHandler());

      click(link, { ctrlKey: true });

      expect(vscode.postMessage).toHaveBeenCalledWith({
        type: "openFile",
        payload: { filePath: "other.md", anchor: undefined },
      });
    });

    it.each(["https://example.invalid/", "http://127.0.0.1/", "mailto:a@example.invalid"])(
      "Ctrl+クリックで外部リンクを既定の処理に任せること: %s",
      (href) => {
        const link = appendLink(editor, href);
        renderHook(() => useLinkHandler());

        const event = click(link, { ctrlKey: true });

        expect(event.reachedTarget).toBe(true);
      }
    );

    it("Ctrl+クリックでも、許可していないスキームは開かないこと", async () => {
      const { vscode } = await import("@/utilities/vscode");
      const link = appendLink(editor, "javascript:alert(1)");
      renderHook(() => useLinkHandler());

      const event = click(link, { ctrlKey: true });

      expect(event.reachedTarget).toBe(false);
      expect(vscode.postMessage).not.toHaveBeenCalled();
    });

    it("Ctrl+クリックで見出しへ移動すること（記号と重複の連番はアウトラインと同じ規則）", () => {
      appendHeading(editor, "概要, その1");
      const second = appendHeading(editor, "概要 その1");
      const link = appendLink(editor, "#概要-その1-1");
      renderHook(() => useLinkHandler());

      click(link, { ctrlKey: true });

      expect(second.scrollIntoView).toHaveBeenCalled();
    });

    it("修飾キー付きのmousedownは、エディタに渡さないこと", () => {
      const link = appendLink(editor, "other.md");
      const onEditorMouseDown = vi.fn();
      editor.addEventListener("mousedown", onEditorMouseDown);
      renderHook(() => useLinkHandler());

      const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true, ctrlKey: true });
      link.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      expect(onEditorMouseDown).not.toHaveBeenCalled();
    });

    it("macOSではCmd+クリックで開き、Ctrl+クリックでは開かないこと", async () => {
      vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Macintosh)");
      const { vscode } = await import("@/utilities/vscode");
      const link = appendLink(editor, "other.md");
      renderHook(() => useLinkHandler());

      click(link, { ctrlKey: true });
      expect(vscode.postMessage).not.toHaveBeenCalled();

      click(link, { metaKey: true });
      expect(vscode.postMessage).toHaveBeenCalledTimes(1);
      expect(document.documentElement.dataset.linkModifier).toBe("meta");
    });
  });

  describe("開いた文書の見出しへの移動要求", () => {
    function requestReveal(anchor: string): void {
      window.dispatchEvent(
        new MessageEvent("message", { data: { type: "revealAnchor", payload: { anchor } } })
      );
    }

    it("見出しがあれば、すぐに移動すること", () => {
      const heading = appendHeading(container, "Target");
      renderHook(() => useLinkHandler());

      act(() => requestReveal("#target"));

      expect(heading.scrollIntoView).toHaveBeenCalled();
    });

    it("見出しがまだ描画されていなければ、描画されてから移動すること", async () => {
      renderHook(() => useLinkHandler());
      act(() => requestReveal("#late"));

      const heading = appendHeading(container, "Late");

      await waitFor(() => expect(heading.scrollIntoView).toHaveBeenCalledTimes(1));
    });
  });

  it("アンカーリンクでIDが見つからない場合、見出しテキストで検索されること", () => {
    // ターゲット見出し要素を作成（IDなし）
    const targetElement = document.createElement("h2");
    targetElement.textContent = "my-section";
    container.appendChild(targetElement);

    // リンクを作成
    const link = document.createElement("a");
    link.href = "#my-section";
    link.textContent = "Go to section";
    container.appendChild(link);

    // scrollIntoViewをモック
    const scrollIntoViewMock = vi.fn();
    targetElement.scrollIntoView = scrollIntoViewMock;

    renderHook(() => useLinkHandler());

    // クリックイベントをシミュレート
    act(() => {
      link.click();
    });

    expect(scrollIntoViewMock).toHaveBeenCalled();
  });

  it("パーセントエンコードされた日本語アンカーで、対応するIDの要素へスクロールすること", () => {
    // 日本語IDを持つ見出し要素を作成
    const targetElement = document.createElement("h2");
    targetElement.id = "日本語見出し";
    targetElement.textContent = "日本語見出し";
    container.appendChild(targetElement);

    // パーセントエンコードされたhrefを持つリンクを作成
    const link = document.createElement("a");
    link.href = "#" + encodeURIComponent("日本語見出し");
    link.textContent = "見出しへ";
    container.appendChild(link);

    const scrollIntoViewMock = vi.fn();
    targetElement.scrollIntoView = scrollIntoViewMock;

    renderHook(() => useLinkHandler());

    act(() => {
      link.click();
    });

    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      behavior: "smooth",
      block: "start",
    });
  });

  it("パーセントエンコードされた日本語アンカーで、IDが無くても見出しテキストで検索されること", () => {
    // IDを持たない日本語見出し要素を作成
    const targetElement = document.createElement("h2");
    targetElement.textContent = "日本語見出し";
    container.appendChild(targetElement);

    // パーセントエンコードされたhrefを持つリンクを作成
    const link = document.createElement("a");
    link.href = "#" + encodeURIComponent("日本語見出し");
    link.textContent = "見出しへ";
    container.appendChild(link);

    const scrollIntoViewMock = vi.fn();
    targetElement.scrollIntoView = scrollIntoViewMock;

    renderHook(() => useLinkHandler());

    act(() => {
      link.click();
    });

    expect(scrollIntoViewMock).toHaveBeenCalled();
  });

  it("不正なパーセントエンコーディングのアンカーでもエラーがスローされないこと", () => {
    // 見出し要素を作成（マッチしない）
    const targetElement = document.createElement("h2");
    targetElement.id = "test-section";
    targetElement.textContent = "Test Section";
    container.appendChild(targetElement);

    // 壊れたパーセントエンコーディングのhrefを持つリンクを作成
    const link = document.createElement("a");
    link.setAttribute("href", "#%");
    link.textContent = "壊れたリンク";
    container.appendChild(link);

    const scrollIntoViewMock = vi.fn();
    targetElement.scrollIntoView = scrollIntoViewMock;

    renderHook(() => useLinkHandler());

    expect(() => {
      act(() => {
        link.click();
      });
    }).not.toThrow();

    // マッチしないためスクロールは行われない
    expect(scrollIntoViewMock).not.toHaveBeenCalled();
  });

  it("hookがアンマウントされたときにイベントリスナーが削除されること", async () => {
    const { vscode } = await import("@/utilities/vscode");

    // リンクを作成
    const link = document.createElement("a");
    link.setAttribute("href", "file.md");
    link.textContent = "Open file";
    container.appendChild(link);

    const { unmount } = renderHook(() => useLinkHandler());

    // アンマウント前はイベントが処理される
    act(() => {
      link.click();
    });
    expect(vscode.postMessage).toHaveBeenCalled();

    // アンマウント
    unmount();
    vi.clearAllMocks();

    // アンマウント後はイベントが処理されない
    act(() => {
      link.click();
    });
    expect(vscode.postMessage).not.toHaveBeenCalled();
  });

  it("リンク以外の要素のクリックでは何も起こらないこと", async () => {
    const { vscode } = await import("@/utilities/vscode");

    // divを作成
    const div = document.createElement("div");
    div.textContent = "Not a link";
    container.appendChild(div);

    renderHook(() => useLinkHandler());

    // クリックイベントをシミュレート
    act(() => {
      div.click();
    });

    expect(vscode.postMessage).not.toHaveBeenCalled();
  });
});
