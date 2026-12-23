import { describe, expect, it } from "vitest";
import { placePicker } from "./placePicker";

const picker = { width: 200, height: 300 };
const viewport = { width: 800, height: 600 };

describe("placePicker", () => {
  it("開いた場所のすぐ下に置く", () => {
    expect(placePicker({ left: 100, top: 10, bottom: 30 }, picker, viewport)).toEqual({
      left: 100,
      top: 34,
    });
  });

  it("下に入らなければ、上に置く", () => {
    expect(placePicker({ left: 100, top: 500, bottom: 520 }, picker, viewport)).toEqual({
      left: 100,
      top: 196,
    });
  });

  it("上にも下にも入らなければ、画面の下端に合わせる", () => {
    expect(
      placePicker({ left: 100, top: 200, bottom: 220 }, picker, { width: 800, height: 400 })
    ).toEqual({ left: 100, top: 92 });
  });

  it("右にはみ出すときは、左へずらす", () => {
    expect(placePicker({ left: 700, top: 10, bottom: 30 }, picker, viewport).left).toBe(592);
  });

  it("画面より大きいときは、左上を見えるようにする", () => {
    expect(
      placePicker({ left: 50, top: 10, bottom: 30 }, picker, { width: 180, height: 200 })
    ).toEqual({ left: 8, top: 8 });
  });
});
