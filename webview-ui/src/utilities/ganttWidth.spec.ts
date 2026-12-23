import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MAX_GANTT_WIDTH, requiredGanttWidth, type TickLabel } from "./ganttWidth";

/** 左右の余白が計150pxの図で、間隔 `spacing` の目盛りを `count` 個並べたときのラベルの位置 */
function evenTicks(count: number, spacing: number, labelWidth: number): TickLabel[] {
  return Array.from({ length: count }, (_, i) => ({
    left: 75 + i * spacing - labelWidth / 2,
    right: 75 + i * spacing + labelWidth / 2,
  }));
}

describe("requiredGanttWidth", () => {
  it("目盛りが重ならなければ、描いた幅のままにする", () => {
    expect(requiredGanttWidth({ width: 900, gridWidth: 750, axes: [evenTicks(6, 150, 55)] })).toBe(
      900
    );
  });

  it("目盛りが重なるときは、余白を除いた部分を文字が収まる倍率まで広げる", () => {
    // 必要な間隔は文字52px+余白8px=60pxで、描いた間隔20pxの3倍
    expect(requiredGanttWidth({ width: 900, gridWidth: 750, axes: [evenTicks(38, 20, 52)] })).toBe(
      150 + 750 * 3
    );
  });

  it("上下の軸のうち、広い幅が必要な方に合わせる", () => {
    const wide = evenTicks(6, 150, 55);
    const narrow = evenTicks(38, 20, 52);
    const only = requiredGanttWidth({ width: 900, gridWidth: 750, axes: [narrow] });
    expect(requiredGanttWidth({ width: 900, gridWidth: 750, axes: [wide, narrow] })).toBe(only);
  });

  it("等間隔でなければ、最も狭い間隔に合わせる", () => {
    const [first, second] = evenTicks(2, 20, 52);
    const far = { left: 600, right: 652 };
    expect(requiredGanttWidth({ width: 900, gridWidth: 750, axes: [[first, second, far]] })).toBe(
      150 + 750 * 3
    );
  });

  it("目盛りが1個以下なら、描いた幅のままにする", () => {
    expect(
      requiredGanttWidth({ width: 900, gridWidth: 750, axes: [[], evenTicks(1, 0, 55)] })
    ).toBe(900);
  });

  it("目盛りが同じ位置に重なっていても、上限の幅を超えない", () => {
    expect(
      requiredGanttWidth({ width: 19_000, gridWidth: 18_850, axes: [evenTicks(500, 0, 55)] })
    ).toBe(MAX_GANTT_WIDTH);
  });

  it("求めた幅で描き直すと、上限に達しない限り目盛りは重ならない", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 150 }),
        fc.integer({ min: 10, max: 60 }),
        fc.integer({ min: 20, max: 100 }),
        (count, spacing, labelWidth) => {
          const gridWidth = (count - 1) * spacing;
          const width = gridWidth + 150;
          const next = requiredGanttWidth({
            width,
            gridWidth,
            axes: [evenTicks(count, spacing, labelWidth)],
          });
          fc.pre(next < MAX_GANTT_WIDTH);
          expect(next).toBeGreaterThanOrEqual(width);
          expect((next - 150) / (count - 1)).toBeGreaterThan(labelWidth);
        }
      )
    );
  });
});
