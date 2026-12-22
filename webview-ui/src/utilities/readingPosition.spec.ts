import { describe, expect, it } from "vitest";
import {
  captureReadingPosition,
  computeScrollTop,
  type ReadingLayout,
} from "@/utilities/readingPosition";

const layout = (
  scrollTop: number,
  headings: [string, number][],
  overrides: Partial<ReadingLayout> = {}
): ReadingLayout => ({
  scrollTop,
  headerHeight: 40,
  viewportHeight: 600,
  scrollHeight: 4000,
  headings: headings.map(([text, top]) => ({ text, top })),
  ...overrides,
});

const EDIT: [string, number][] = [
  ["はじめ", 100],
  ["中", 1100],
  ["終わり", 3100],
];
const VIEW: [string, number][] = [
  ["はじめ", 80],
  ["中", 580],
  ["終わり", 1580],
];

describe("readingPosition", () => {
  it("先頭にいるときは、切り替え先でも先頭になる", () => {
    const position = captureReadingPosition(layout(0, EDIT));

    expect(computeScrollTop(position, layout(500, VIEW))).toBe(0);
  });

  it("画面上端の近くに見出しがあれば、その見出しを同じ高さに戻す", () => {
    // 「中」は、固定ツールバーのすぐ下から30pxの位置にある
    const position = captureReadingPosition(layout(1030, EDIT));

    expect(computeScrollTop(position, layout(0, VIEW))).toBe(580 - 40 - 30);
  });

  it("見出しが遠いときは、前後の見出しの間の割合を保つ", () => {
    // 読んでいる行(2100) は「中」と「終わり」の中間
    const position = captureReadingPosition(layout(2060, EDIT));

    expect(computeScrollTop(position, layout(0, VIEW))).toBe(1080 - 40);
  });

  it("最初の見出しより前は、文書の先頭から最初の見出しまでの割合を保つ", () => {
    const headings: [string, number][] = [["後の見出し", 2000]];
    const position = captureReadingPosition(layout(960, headings));

    expect(computeScrollTop(position, layout(0, [["後の見出し", 1000]]))).toBe(500 - 40);
  });

  it("見出しがない文書は、スクロール量の割合を保つ", () => {
    const position = captureReadingPosition(layout(1700, []));

    expect(computeScrollTop(position, layout(0, [], { scrollHeight: 2300 }))).toBe(850);
  });

  it("同じ見出しが複数あっても、同じ順番の見出しを基準にする", () => {
    const headings: [string, number][] = [
      ["節", 100],
      ["節", 1100],
    ];
    const position = captureReadingPosition(layout(1060, headings));

    expect(
      computeScrollTop(
        position,
        layout(0, [
          ["節", 200],
          ["節", 700],
        ])
      )
    ).toBe(660);
  });

  it("基準の見出しがまだ描画されていなければ、位置を決めない", () => {
    const position = captureReadingPosition(layout(1030, EDIT));

    expect(computeScrollTop(position, layout(0, []))).toBeNull();
  });
});
