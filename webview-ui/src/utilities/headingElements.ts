const HEADING_SELECTOR = "h1, h2, h3, h4, h5, h6";

/** 編集モードで、HTMLブロックの描画結果を表示している要素の目印 */
export const HTML_PREVIEW_ATTRIBUTE = "data-html-preview";

/** 本文を描画している領域（編集モードと閲覧モード） */
const CONTENT_SELECTOR = ".ProseMirror, .markdown-viewer";

/** 編集モードの、HTMLブロックの描画結果の中か。その中の見出しはアウトラインに載らない */
export function isInHtmlPreview(element: Element): boolean {
  return element.closest(`[${HTML_PREVIEW_ATTRIBUTE}]`) !== null;
}

/**
 * 本文の見出し要素を文書順に返す。アウトラインに載らない見出し（空の見出しと、編集モードのHTML）は含めない。
 * エディタの作り直し中は新旧の領域が並ぶため、最後（新しい方）の領域を使う。
 */
export function getHeadingElements(root: ParentNode): HTMLElement[] {
  const content = [...root.querySelectorAll(CONTENT_SELECTOR)].at(-1);
  return content ? headingsIn(content) : [];
}

function headingsIn(content: Element): HTMLElement[] {
  return [...content.querySelectorAll<HTMLElement>(HEADING_SELECTOR)].filter(
    (heading) => (heading.textContent ?? "").trim() !== "" && !isInHtmlPreview(heading)
  );
}

/** 要素が本文の見出しなら、その本文の中での順番とテキスト */
export function locateHeading(element: Element): { index: number; text: string } | undefined {
  const content = element.closest(CONTENT_SELECTOR);
  const index = content ? headingsIn(content).indexOf(element as HTMLElement) : -1;
  return index < 0 ? undefined : { index, text: element.textContent ?? "" };
}
