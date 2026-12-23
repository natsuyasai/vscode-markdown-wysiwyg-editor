/** 連続する幅の変更（ウィンドウの端のドラッグなど）を1回にまとめる待ち時間 */
const SETTLE_DELAY_MS = 150;

/** 左右の内側の余白の合計（px） */
export function horizontalPadding(element: Element): number {
  const style = getComputedStyle(element);
  return (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
}

/** 内側の余白を除いた、中身を置ける幅（px） */
export function contentWidth(element: Element): number {
  return element.clientWidth - horizontalPadding(element);
}

/**
 * 要素の幅が変わり、変更が落ち着いたときに通知する。監視の開始直後にも1回通知する。
 *
 * @returns 監視を解除する関数
 */
export function observeWidth(element: Element, onSettled: () => void): () => void {
  if (typeof ResizeObserver === "undefined") {
    return () => {};
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastWidth: number | undefined;
  const observer = new ResizeObserver((entries) => {
    const width = entries[entries.length - 1].contentRect.width;
    // 高さだけの変更（本文の編集など）では通知しない
    if (width === lastWidth) {
      return;
    }
    lastWidth = width;
    clearTimeout(timer);
    timer = setTimeout(onSettled, SETTLE_DELAY_MS);
  });
  observer.observe(element);
  return () => {
    observer.disconnect();
    clearTimeout(timer);
  };
}
