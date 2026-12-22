import type { Crepe } from "@milkdown/crepe";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createCrepeForTest, load, roundtrip, viewOf } from "../../test/crepeForTest";

describe("インライン数式の解釈", () => {
  let crepe: Crepe;

  beforeAll(async () => {
    crepe = await createCrepeForTest();
  });

  afterAll(async () => {
    await crepe.destroy();
    vi.unstubAllGlobals();
  });

  function html(markdown: string): string {
    load(crepe, markdown);
    return viewOf(crepe).dom.innerHTML;
  }

  function mathValues(markdown: string): unknown[] {
    load(crepe, markdown);
    const values: unknown[] = [];
    viewOf(crepe).state.doc.descendants((node) => {
      if (node.type.name === "math_inline") {
        values.push(node.attrs.value);
      }
    });
    return values;
  }

  it.each([
    ["閉じの直後が数字", "$5 と **太字** で $10"],
    ["閉じの直前が空白", "$a **太字** $ です"],
    ["開きの直後が空白", "$ a **太字**$ です"],
  ])("数式にしない$の間の装飾を保つ（%s）", (_name, markdown) => {
    expect(html(markdown)).toMatch(/<strong[^>]*>太字<\/strong>/);
    expect(roundtrip(crepe, markdown)).toContain("**太字**");
  });

  it("数式にしない$の後ろにある数式は、数式として読む", () => {
    expect(mathValues("$5 と $10 と $x^2$ です")).toEqual(["x^2"]);
  });

  it("$の間のリンクとコードも保つ", () => {
    const markdown = "$5 の [リンク](https://example.com) と `コード` で $10\n";
    expect(roundtrip(crepe, markdown)).toContain("[リンク](https://example.com) と `コード`");
  });

  it.each([
    ["$x^2$", "x^2"],
    ["$a b$", "a b"],
    ["$$x$$ 1", "x"],
    ["$$ 5 $$1", "5"],
    ["$x$、", "x"],
  ])("数式は、これまでどおり数式として読む: %s", (markdown, value) => {
    expect(mathValues(markdown)).toEqual([value]);
  });
});
