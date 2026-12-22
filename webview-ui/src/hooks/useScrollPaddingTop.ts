import { RefObject, useEffect } from "react";

/**
 * 画面上部に固定する要素の高さを、文書のスクロール位置の余白にする。
 * アンカーやアウトラインの移動先が、固定要素の下に隠れないようにする。
 */
export function useScrollPaddingTop(fixedElementRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = fixedElementRef.current;
    if (!element || typeof ResizeObserver === "undefined") {
      return;
    }

    const root = document.documentElement;
    // 競合の通知が出ると高さが変わるため、大きさの変化を監視する
    const observer = new ResizeObserver(() => {
      const height = `${element.getBoundingClientRect().height}px`;
      root.style.scrollPaddingTop = height;
      // 固定表示の要素（アウトライン）を、ツールバーの下に置くために使う
      root.style.setProperty("--fixed-header-height", height);
    });
    observer.observe(element);

    return () => {
      observer.disconnect();
      root.style.scrollPaddingTop = "";
      root.style.removeProperty("--fixed-header-height");
    };
  }, [fixedElementRef]);
}
