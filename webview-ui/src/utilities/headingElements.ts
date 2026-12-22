const HEADING_SELECTOR = "h1, h2, h3, h4, h5, h6";

/** 本文を描画している領域（編集モードと閲覧モード） */
const CONTENT_SELECTOR = ".ProseMirror, .markdown-viewer";

/**
 * 本文の見出し要素を文書順に返す。アウトラインに載らない空の見出しは含めない。
 * エディタの作り直し中は新旧の領域が並ぶため、最後（新しい方）の領域を使う。
 */
export function getHeadingElements(root: ParentNode): HTMLElement[] {
  const content = [...root.querySelectorAll(CONTENT_SELECTOR)].at(-1);
  return content ? headingsIn(content) : [];
}

function headingsIn(content: Element): HTMLElement[] {
  return [...content.querySelectorAll<HTMLElement>(HEADING_SELECTOR)].filter(
    (heading) => (heading.textContent ?? "").trim() !== ""
  );
}

/** 要素が本文の見出しなら、その本文の中での順番とテキスト */
export function locateHeading(element: Element): { index: number; text: string } | undefined {
  const content = element.closest(CONTENT_SELECTOR);
  const index = content ? headingsIn(content).indexOf(element as HTMLElement) : -1;
  return index < 0 ? undefined : { index, text: element.textContent ?? "" };
}
