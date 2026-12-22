import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReadingLayout, ReadingPosition } from "@/utilities/readingPosition";
import { restoreReadingPosition } from "@/utilities/restoreReadingPosition";

const position: ReadingPosition = { kind: "heading", index: 0, text: "見出し", offset: 0 };

describe("restoreReadingPosition", () => {
  let scrollTop = 0;
  let headingTop = 0;
  const measure = (): ReadingLayout => ({
    scrollTop,
    headerHeight: 0,
    viewportHeight: 600,
    scrollHeight: headingTop + 2000,
    headings: headingTop === 0 ? [] : [{ text: "見出し", top: headingTop }],
  });
  const scrollTo = vi.fn((top: number) => {
    scrollTop = top;
  });
  const nextFrames = () => vi.advanceTimersByTimeAsync(100);

  beforeEach(() => {
    vi.useFakeTimers();
    scrollTop = 0;
    headingTop = 0;
    scrollTo.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("描画されるのを待って戻し、遅れて位置がずれたら合わせ直す", async () => {
    restoreReadingPosition(position, measure, scrollTo);
    await nextFrames();
    expect(scrollTo).not.toHaveBeenCalled();

    headingTop = 500;
    await nextFrames();
    expect(scrollTop).toBe(500);

    // 図の描画で見出しが下がる
    headingTop = 900;
    await nextFrames();
    expect(scrollTop).toBe(900);
  });

  it.each(["wheel", "touchstart", "pointerdown", "keydown"])(
    "利用者が操作したら（%s）、補正をやめる",
    async (type) => {
      headingTop = 500;
      restoreReadingPosition(position, measure, scrollTo);
      await nextFrames();

      window.dispatchEvent(new Event(type));
      headingTop = 900;
      await nextFrames();

      expect(scrollTop).toBe(500);
    }
  );

  it("文書の高さが変わらないのにスクロール位置が動いたら（スクロールバー操作）、補正をやめる", async () => {
    headingTop = 500;
    restoreReadingPosition(position, measure, scrollTo);
    await nextFrames();

    scrollTop = 1200;
    await nextFrames();

    expect(scrollTop).toBe(1200);
  });

  it("一定時間が過ぎたら補正をやめる", async () => {
    headingTop = 500;
    restoreReadingPosition(position, measure, scrollTo);
    await vi.advanceTimersByTimeAsync(11_000);

    headingTop = 900;
    await nextFrames();

    expect(scrollTop).toBe(500);
  });

  it("戻し終える前かどうかが分かる", async () => {
    const restoring = restoreReadingPosition(position, measure, scrollTo);
    await nextFrames();
    expect(restoring.isPending()).toBe(true);

    headingTop = 500;
    await nextFrames();
    expect(restoring.isPending()).toBe(false);
    restoring.cancel();
  });
});
