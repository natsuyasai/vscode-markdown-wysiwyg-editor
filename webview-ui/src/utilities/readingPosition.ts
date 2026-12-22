/**
 * 読んでいる位置を、描画の高さが違う表示（編集モードと閲覧モードなど）の間で引き継ぐための計算。
 * 画面上端の近くに見出しがあればその見出しを基準にし、なければ前後の見出しの間の割合を使う。
 */

export interface ReadingLayout {
  scrollTop: number;
  /** 画面の上端に固定されている要素（ツールバー）の高さ */
  headerHeight: number;
  viewportHeight: number;
  scrollHeight: number;
  /** 本文の見出し（文書順）。topは文書の先頭からの位置 */
  headings: { text: string; top: number }[];
}

export type ReadingPosition =
  | { kind: "top" }
  | { kind: "heading"; index: number; text: string; offset: number }
  /** indexが-1なら、最初の見出しより前 */
  | { kind: "section"; index: number; text: string; fraction: number }
  | { kind: "ratio"; ratio: number };

/** 見出しを「画面上端の近く」とみなす範囲（画面の高さに対する割合） */
const NEAR_RATIO = 1 / 3;

function maxScrollTop(layout: ReadingLayout): number {
  return Math.max(0, layout.scrollHeight - layout.viewportHeight);
}

export function captureReadingPosition(layout: ReadingLayout): ReadingPosition {
  const { scrollTop, headerHeight, viewportHeight, headings } = layout;
  if (scrollTop <= 0) {
    return { kind: "top" };
  }
  if (headings.length === 0) {
    const max = maxScrollTop(layout);
    return { kind: "ratio", ratio: max === 0 ? 0 : scrollTop / max };
  }

  const readLine = scrollTop + headerHeight;
  const distances = headings.map((heading) => Math.abs(heading.top - readLine));
  const nearest = distances.indexOf(Math.min(...distances));
  if (distances[nearest] <= viewportHeight * NEAR_RATIO) {
    const { text, top } = headings[nearest];
    return { kind: "heading", index: nearest, text, offset: top - readLine };
  }

  const index = headings.findLastIndex((heading) => heading.top <= readLine);
  const start = index < 0 ? 0 : headings[index].top;
  const end = headings[index + 1]?.top ?? layout.scrollHeight;
  const fraction = end > start ? (readLine - start) / (end - start) : 0;
  return { kind: "section", index, text: headings[index]?.text ?? "", fraction };
}

/** 同じテキストの見出しのうち、元の順番に最も近いもの。なければ -1 */
function findHeading(headings: ReadingLayout["headings"], index: number, text: string): number {
  let found = -1;
  headings.forEach((heading, candidate) => {
    if (heading.text !== text) return;
    if (found < 0 || Math.abs(candidate - index) < Math.abs(found - index)) {
      found = candidate;
    }
  });
  return found;
}

/** 読んでいた位置にするためのスクロール位置。基準の見出しがまだ描画されていなければ null */
export function computeScrollTop(position: ReadingPosition, layout: ReadingLayout): number | null {
  const { headerHeight, headings } = layout;
  const clamp = (value: number) => Math.min(Math.max(value, 0), maxScrollTop(layout));
  switch (position.kind) {
    case "top":
      return 0;
    case "ratio":
      return clamp(position.ratio * maxScrollTop(layout));
    case "heading": {
      const index = findHeading(headings, position.index, position.text);
      return index < 0 ? null : clamp(headings[index].top - headerHeight - position.offset);
    }
    case "section": {
      const index = position.index < 0 ? -1 : findHeading(headings, position.index, position.text);
      if (position.index >= 0 && index < 0) return null;
      if (headings.length === 0) return null;
      const start = index < 0 ? 0 : headings[index].top;
      const end = headings[index + 1]?.top ?? layout.scrollHeight;
      return clamp(start + position.fraction * (end - start) - headerHeight);
    }
  }
}
