/**
 * 拡張機能の要求などで見出しへ移動したことを、表示の位置を扱う側へ知らせる。
 * 利用者の操作を伴わない移動のため、知らせないと読んでいた位置の復元に打ち消される。
 */
const NAVIGATION_EVENT = "markdown-editor:navigate";

export function announceNavigation(target: Element): void {
  window.dispatchEvent(new CustomEvent<Element>(NAVIGATION_EVENT, { detail: target }));
}

/** 戻り値で購読をやめる */
export function onNavigation(listener: (target: Element) => void): () => void {
  const handle = (event: Event) => listener((event as CustomEvent<Element>).detail);
  window.addEventListener(NAVIGATION_EVENT, handle);
  return () => window.removeEventListener(NAVIGATION_EVENT, handle);
}
