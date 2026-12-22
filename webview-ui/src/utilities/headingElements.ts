const HEADING_SELECTOR = "h1, h2, h3, h4, h5, h6";

/** 本文を描画している領域（編集モードと閲覧モード） */
const CONTENT_SELECTOR = ".ProseMirror, .markdown-viewer";

/**
 * 本文の見出し要素を文書順に返す。アウトラインに載らない空の見出しは含めない。
 * エディタの作り直し中は新旧の領域が並ぶため、最後（新しい方）の領域を使う。
 */
export function getHeadingElements(root: ParentNode): HTMLElement[] {
  const content = [...root.querySelectorAll(CONTENT_SELECTOR)].at(-1);
  if (!content) {
    return [];
  }
  return [...content.querySelectorAll<HTMLElement>(HEADING_SELECTOR)].filter(
    (heading) => (heading.textContent ?? "").trim() !== ""
  );
}
