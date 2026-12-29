import { useEffect } from "react";
import { vscode } from "../utilities/vscode";

type HistoryCommand = "undo" | "redo";

/** 独自に入力の履歴を持つ欄（画像の説明やリンク先の入力欄、数式の編集欄） */
const INDEPENDENT_FIELDS = "input, textarea, .milkdown-latex-inline-edit";

function isMac(): boolean {
  return navigator.platform.startsWith("Mac");
}

/** 押されたキーの英字（小文字）。英字以外の配列では、キーの位置から求める */
function letterOf(event: KeyboardEvent): string {
  if (/^[a-z]$/i.test(event.key)) {
    return event.key.toLowerCase();
  }
  return event.code.startsWith("Key") ? event.code.slice(3).toLowerCase() : "";
}

function historyCommandFor(event: KeyboardEvent): HistoryCommand | undefined {
  const mac = isMac();
  const hasModifier = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (!hasModifier || event.altKey || event.isComposing) {
    return undefined;
  }
  const letter = letterOf(event);
  if (letter === "z") {
    return event.shiftKey ? "redo" : "undo";
  }
  return letter === "y" && !event.shiftKey && !mac ? "redo" : undefined;
}

function isInIndependentField(event: KeyboardEvent): boolean {
  return event.target instanceof Element && event.target.closest(INDEPENDENT_FIELDS) !== null;
}

/**
 * 元に戻す・やり直しのキーを、VS Codeの文書の履歴への操作として拡張機能へ送る。
 *
 * VS Codeは、windowまで届いたキーを自分のキーバインドとしても処理する。
 * エディタ内の履歴と二重に処理されたり、未反映の編集より先に文書が戻ったりしないよう、
 * どこにも届く前に止めて、未反映の編集・元に戻す要求の順に送る（vscode.postMessage が先に編集を送る）。
 * 閲覧モード（readonly）では、キーを止めるだけで文書は変えない。
 */
export function useHistoryKeys(readonly = false): void {
  useEffect(() => {
    const requestHistoryCommand = (event: KeyboardEvent) => {
      const command = historyCommandFor(event);
      if (command === undefined || isInIndependentField(event)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (readonly) {
        // 閲覧モードでは文書を変えない（貼り付けやドロップと同じ扱い）
        return;
      }
      vscode.postMessage({ type: command });
    };

    // 入力欄では、その欄だけを元に戻す（キーがVS Codeへ届いて文書まで戻るのを防ぐ）
    const keepInField = (event: KeyboardEvent) => {
      if (historyCommandFor(event) !== undefined && isInIndependentField(event)) {
        event.stopPropagation();
      }
    };

    document.addEventListener("keydown", requestHistoryCommand, true);
    document.addEventListener("keydown", keepInField);
    return () => {
      document.removeEventListener("keydown", requestHistoryCommand, true);
      document.removeEventListener("keydown", keepInField);
    };
  }, [readonly]);
}
