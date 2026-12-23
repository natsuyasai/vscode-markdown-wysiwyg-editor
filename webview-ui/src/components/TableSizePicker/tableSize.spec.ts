import { describe, expect, it } from "vitest";
import { formatTableSize, gridSizeAt, moveInGrid, parseCount } from "./tableSize";

describe("parseCount", () => {
  const limits = { min: 2, max: 100 };

  it.each([
    ["2", 2],
    ["100", 100],
    ["007", 7],
  ])("範囲内の整数 %s を受け付ける", (text, expected) => {
    expect(parseCount(text, limits)).toBe(expected);
  });

  it.each(["", "1", "101", "-3", "2.5", "1e1", "三"])("不正な値 %j を受け付けない", (text) => {
    expect(parseCount(text, limits)).toBeUndefined();
  });
});

describe("gridSizeAt", () => {
  it("マスの位置を、そのまま行数と列数にする", () => {
    expect(gridSizeAt(4, 5)).toEqual({ rows: 4, columns: 5 });
  });

  it("1行目のマスは、見出し行と本文1行の2行にする", () => {
    expect(gridSizeAt(1, 4)).toEqual({ rows: 2, columns: 4 });
  });
});

describe("moveInGrid", () => {
  it.each([
    ["ArrowUp", { rows: 3, columns: 4 }],
    ["ArrowDown", { rows: 5, columns: 4 }],
    ["ArrowLeft", { rows: 4, columns: 3 }],
    ["ArrowRight", { rows: 4, columns: 5 }],
  ])("%s で隣のマスへ移る", (key, expected) => {
    expect(moveInGrid({ rows: 4, columns: 4 }, key)).toEqual(expected);
  });

  it("マス目の端では止まる", () => {
    expect(moveInGrid({ rows: 2, columns: 1 }, "ArrowUp")).toEqual({ rows: 2, columns: 1 });
    expect(moveInGrid({ rows: 2, columns: 1 }, "ArrowLeft")).toEqual({ rows: 2, columns: 1 });
    expect(moveInGrid({ rows: 10, columns: 10 }, "ArrowDown")).toEqual({ rows: 10, columns: 10 });
    expect(moveInGrid({ rows: 10, columns: 10 }, "ArrowRight")).toEqual({ rows: 10, columns: 10 });
  });

  it("数値欄でマス目より大きくした後は、マス目の端から移る", () => {
    expect(moveInGrid({ rows: 50, columns: 15 }, "ArrowUp")).toEqual({ rows: 9, columns: 10 });
  });

  it("矢印以外のキーでは移らない", () => {
    expect(moveInGrid({ rows: 4, columns: 4 }, "a")).toBeUndefined();
  });
});

it("大きさを「行 × 列」で表す", () => {
  expect(formatTableSize({ rows: 3, columns: 4 })).toBe("3行 × 4列");
});
