import { OpenFileMessage } from "@message/messageTypeToExtention";
import type { Message } from "@message/messageTypeToWebview";
import { useEffect } from "react";
import { findAnchorTarget } from "../utilities/findAnchorTarget";
import { classifyLink, type LinkTarget } from "../utilities/linkTarget";
import { announceNavigation } from "../utilities/navigationEvent";
import { vscode } from "../utilities/vscode";

/** 開いた直後の文書で、移動先の見出しが描画されるのを待つ時間の上限（ms） */
const REVEAL_TIMEOUT_MS = 10000;

/**
 * リンクの操作を扱うカスタムフック
 * - 編集領域では、通常のクリックはカーソルの移動だけ。Ctrl（macOSはCmd）+クリックで開く
 * - それ以外（Readonly表示・リンクのツールチップ）では、通常のクリックで開く
 * - 拡張機能からの要求で、見出しへ移動する
 */
export function useLinkHandler(): void {
  useEffect(() => {
    const isMac = /Mac/.test(navigator.userAgent);
    // 操作の案内（CSS）の表記を切り替える
    document.documentElement.dataset.linkModifier = isMac ? "meta" : "ctrl";
    const hasModifier = (event: MouseEvent) => (isMac ? event.metaKey : event.ctrlKey);

    const handleMouseDown = (event: MouseEvent) => {
      // 修飾キー付きのクリックを、エディタのブロック選択にしない
      if (hasModifier(event) && findLink(event)?.inEditor) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    const handleClick = (event: MouseEvent) => {
      const link = findLink(event);
      if (!link) return;

      const target = classifyLink(link.href);
      const opens = !link.inEditor || hasModifier(event);
      // 外部リンクは、VS Codeがクリックを受け取って開く
      if (opens && target.kind === "external") return;
      // Readonly表示の、独自に開けないスキームは既定の処理のままにする
      if (!link.inEditor && target.kind === "none") return;

      // VS CodeがWebViewのリンクを開く前に止める
      event.preventDefault();
      event.stopPropagation();
      if (opens) {
        openLink(target);
      }
    };

    let cancelReveal = () => {};
    const handleMessage = (event: MessageEvent<Message>) => {
      if (event.data.type !== "revealAnchor") return;
      cancelReveal();
      cancelReveal = revealWhenRendered(
        (event.data.payload as { anchor: string }).anchor,
        announceNavigation
      );
    };

    document.addEventListener("mousedown", handleMouseDown, true);
    document.addEventListener("click", handleClick, true);
    window.addEventListener("message", handleMessage);
    return () => {
      cancelReveal();
      document.removeEventListener("mousedown", handleMouseDown, true);
      document.removeEventListener("click", handleClick, true);
      window.removeEventListener("message", handleMessage);
    };
  }, []);
}

/** クリックされたリンクの宛先と、編集領域の中かどうか */
function findLink(event: MouseEvent): { href: string; inEditor: boolean } | undefined {
  const anchor = (event.target as Element).closest("a");
  const href = anchor?.getAttribute("href");
  if (!anchor || href === null || href === undefined) return undefined;
  return { href, inEditor: anchor.closest(".ProseMirror") !== null };
}

function openLink(target: LinkTarget): void {
  if (target.kind === "anchor") {
    scrollToAnchor(target.anchor);
  } else if (target.kind === "local") {
    vscode.postMessage({
      type: "openFile",
      payload: { filePath: target.filePath, anchor: target.anchor },
    } satisfies OpenFileMessage);
  }
}

function scrollToAnchor(anchor: string, behavior: ScrollBehavior = "smooth"): Element | undefined {
  const target = findAnchorTarget(anchor);
  target?.scrollIntoView({ behavior, block: "start" });
  return target;
}

/** 見出しへ移動する。まだ描画されていなければ、描画されるまで待つ。戻り値で待機を取り消せる */
function revealWhenRendered(anchor: string, revealed: (target: Element) => void): () => void {
  const reveal = () => {
    // 移動先は読んでいる位置の復元に引き継ぐため、途中の位置が生じないようにすぐ移動する
    const target = scrollToAnchor(anchor, "instant");
    if (target) {
      revealed(target);
    }
    return target !== undefined;
  };
  if (reveal()) {
    return () => {};
  }
  const observer = new MutationObserver(() => {
    if (reveal()) {
      cancel();
    }
  });
  const timer = setTimeout(() => cancel(), REVEAL_TIMEOUT_MS);
  const cancel = () => {
    observer.disconnect();
    clearTimeout(timer);
  };
  observer.observe(document.body, { childList: true, subtree: true });
  return cancel;
}
