import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  captureReadingPosition,
  computeScrollTop,
  type ReadingLayout,
} from "@/utilities/readingPosition";

/**
 * 検証する性質:
 * - 配置が変わらなければ、取得した位置へ戻すとスクロール位置は変わらない
 * - 配置がどう変わっても、戻し先はスクロールできる範囲に収まる
 */

const layoutArb: fc.Arbitrary<ReadingLayout> = fc
  .record({
    gaps: fc.array(
      fc.record({ text: fc.constantFrom("a", "b", "c"), gap: fc.integer({ min: 30, max: 2000 }) }),
      { maxLength: 8 }
    ),
    tail: fc.integer({ min: 0, max: 3000 }),
    ratio: fc.double({ min: 0, max: 1, noNaN: true }),
    headerHeight: fc.integer({ min: 0, max: 80 }),
    viewportHeight: fc.integer({ min: 200, max: 1200 }),
  })
  .map(({ gaps, tail, ratio, headerHeight, viewportHeight }) => {
    let top = headerHeight;
    const headings = gaps.map(({ text, gap }) => ({ text, top: (top += gap) }));
    const scrollHeight = Math.max(viewportHeight, top + tail);
    const scrollTop = Math.round(ratio * (scrollHeight - viewportHeight));
    return { scrollTop, headerHeight, viewportHeight, scrollHeight, headings };
  });

describe("readingPosition の性質", () => {
  it("配置が変わらなければ、スクロール位置は変わらない", () => {
    fc.assert(
      fc.property(layoutArb, (layout) => {
        const restored = computeScrollTop(captureReadingPosition(layout), layout);

        expect(restored).not.toBeNull();
        expect(restored).toBeCloseTo(layout.scrollTop, 6);
      })
    );
  });

  it("戻し先は、スクロールできる範囲に収まる", () => {
    fc.assert(
      fc.property(layoutArb, layoutArb, (from, to) => {
        const restored = computeScrollTop(captureReadingPosition(from), to);

        if (restored !== null) {
          expect(restored).toBeGreaterThanOrEqual(0);
          expect(restored).toBeLessThanOrEqual(to.scrollHeight - to.viewportHeight);
        }
      })
    );
  });
});
