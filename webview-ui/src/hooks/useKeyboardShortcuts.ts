import { useEffect, useRef } from "react";

export interface KeyboardShortcut {
  key: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
  meta?: boolean;
  handler: (event: KeyboardEvent) => void;
  preventDefault?: boolean;
  stopPropagation?: boolean;
  condition?: () => boolean;
}

interface UseKeyboardShortcutsOptions {
  shortcuts: KeyboardShortcut[];
  element?: HTMLElement | null;
  enabled?: boolean;
  /** 他のリスナーより先に処理する（stopPropagation と合わせると、VS Codeへのキーの転送も止まる） */
  capture?: boolean;
}

export function useKeyboardShortcuts({
  shortcuts,
  element = null,
  enabled = true,
  capture = false,
}: UseKeyboardShortcutsOptions): void {
  // 最新のshortcutsをrefで保持し、リスナーを張り替えずに最新のhandlerクロージャを参照する
  // （毎レンダーの再購読をやめ、再購読前に古いクロージャが登録される一瞬の窓をなくす）
  const shortcutsRef = useRef(shortcuts);
  shortcutsRef.current = shortcuts;

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const targetElement = element || document;

    const handleKeyDown = (event: Event) => {
      if (!(event instanceof KeyboardEvent)) {
        return;
      }
      for (const shortcut of shortcutsRef.current) {
        if (isMatchingShortcut(event, shortcut)) {
          // 条件チェック
          if (shortcut.condition && !shortcut.condition()) {
            continue;
          }

          // イベント制御
          if (shortcut.preventDefault) {
            event.preventDefault();
          }
          if (shortcut.stopPropagation) {
            event.stopPropagation();
          }

          // ハンドラー実行
          shortcut.handler(event);
          break; // 最初にマッチしたショートカットのみ実行
        }
      }
    };

    targetElement.addEventListener("keydown", handleKeyDown, capture);

    return () => {
      targetElement.removeEventListener("keydown", handleKeyDown, capture);
    };
  }, [element, enabled, capture]);
}

/** 押されたキー（小文字）。英字以外の配列（キリル文字など）では、キーの位置から英字を求める */
function pressedKeyOf(event: KeyboardEvent): string {
  const isNonLatinLetter =
    event.key.length === 1 && /\p{L}/u.test(event.key) && !/[a-z]/i.test(event.key);
  if (isNonLatinLetter && event.code.startsWith("Key")) {
    return event.code.slice(3).toLowerCase();
  }
  return event.key.toLowerCase();
}

function isMatchingShortcut(event: KeyboardEvent, shortcut: KeyboardShortcut): boolean {
  // キーの比較（大文字小文字を区別しない）
  const keyMatches = pressedKeyOf(event) === shortcut.key.toLowerCase();

  // 修飾キーの比較
  const ctrlMatches = Boolean(event.ctrlKey) === Boolean(shortcut.ctrl);
  const shiftMatches = Boolean(event.shiftKey) === Boolean(shortcut.shift);
  const altMatches = Boolean(event.altKey) === Boolean(shortcut.alt);
  const metaMatches = Boolean(event.metaKey) === Boolean(shortcut.meta);

  return keyMatches && ctrlMatches && shiftMatches && altMatches && metaMatches;
}
