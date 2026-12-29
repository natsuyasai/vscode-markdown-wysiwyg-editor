import type { Crepe } from "@milkdown/crepe";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createCrepeForTest, insertAfter, roundtrip, saveAfter } from "../../test/crepeForTest";
import { configureHtml } from "./configureHtml";

describe("表の桁揃えの保持", () => {
  let crepe: Crepe;

  beforeAll(async () => {
    crepe = await createCrepeForTest((editor) => configureHtml(editor, () => ""));
  });

  afterAll(async () => {
    await crepe.destroy();
    vi.unstubAllGlobals();
  });

  const edit = (source: string) =>
    saveAfter(crepe, source, () => {
      insertAfter(crepe, "TARGET", "Z");
    });

  it("桁を揃えていない表のセルを編集しても、その行だけが変わり、空白で桁を揃えない", () => {
    const source = "| a | b |\n|---|---|\n| TARGET | 2 |\n| b | 3 |\n";

    expect(edit(source)).toBe("| a | b |\n|---|---|\n| TARGETZ | 2 |\n| b | 3 |\n");
  });

  it("列の配置（:--、--:）を指定した、桁を揃えていない表でも、区切り行は変わらない", () => {
    const source = "| a | b |\n|:--|--:|\n| TARGET | 2 |\n";

    expect(edit(source)).toBe("| a | b |\n|:--|--:|\n| TARGETZ | 2 |\n");
  });

  it("桁を揃えていない表では、エスケープした | を含むセルを保つ", () => {
    const source = "| a | b |\n|---|---|\n| TARGET | x \\| y `p\\|q` |\n";

    expect(edit(source)).toBe("| a | b |\n|---|---|\n| TARGETZ | x \\| y `p\\|q` |\n");
  });

  it("桁を揃えていない表では、- だけのセルを区切り行と取り違えない", () => {
    const source = "| a | b |\n|---|---|\n| TARGET | - |\n| --- | :-: |\n";

    expect(edit(source)).toBe("| a | b |\n|---|---|\n| TARGETZ | - |\n| --- | :-: |\n");
    expect(roundtrip(crepe, source)).toBe(
      "| a | b |\n| --- | --- |\n| TARGET | - |\n| --- | :-: |\n"
    );
  });

  it("桁を揃えた表のセルを編集すると、今までどおり桁を揃える", () => {
    const source = "| a      | b |\n| ------ | - |\n| TARGET | 2 |\n| b      | 3 |\n";

    expect(edit(source)).toBe(
      "| a       | b |\n| ------- | - |\n| TARGETZ | 2 |\n| b       | 3 |\n"
    );
  });

  it("桁を揃えていない表は、読み直しても同じ表として読める", () => {
    const source = "| a | b |\n|---|---|\n| TARGET | 2 |\n| long cell | 3 |\n";
    const first = roundtrip(crepe, source);

    expect(first).toBe("| a | b |\n| --- | --- |\n| TARGET | 2 |\n| long cell | 3 |\n");
    expect(roundtrip(crepe, first)).toBe(first);
  });
});
