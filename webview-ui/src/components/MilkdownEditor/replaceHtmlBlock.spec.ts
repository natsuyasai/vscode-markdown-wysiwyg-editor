import type { Crepe } from "@milkdown/crepe";
import { parserCtx } from "@milkdown/kit/core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHtmlReplacement } from "@/components/MilkdownEditor/replaceHtmlBlock";
import { createCrepeForTest, load, viewOf } from "@/test/crepeForTest";

describe("HTMLブロックの置き換え", () => {
  let crepe: Crepe;

  beforeAll(async () => {
    crepe = await createCrepeForTest();
  });

  afterAll(async () => {
    await crepe.destroy();
    vi.unstubAllGlobals();
  });

  /** 文書の最初のHTMLを `source` に置き換えた後のMarkdown */
  function replaceIn(markdown: string, source: string): string {
    load(crepe, markdown);
    const view = viewOf(crepe);
    let position = -1;
    view.state.doc.descendants((node, pos) => {
      if (position < 0 && node.type.name === "html") {
        position = pos;
      }
    });
    const parse = crepe.editor.action((ctx) => ctx.get(parserCtx));
    const { tr } = createHtmlReplacement(view.state, position, source, parse);
    view.dispatch(tr);
    view.state.doc.check();
    return crepe.getMarkdown();
  }

  it.each([
    ["書き換える", "<div>a</div>\n", "<p>b</p>", "<p>b</p>\n"],
    [
      "空行で分割される",
      "<div>a</div>\n",
      "<div>\n\n**b**\n\n</div>",
      "<div>\n\n**b**\n\n</div>\n",
    ],
    ["HTMLでなくなれば段落になる", "前\n\n<div>a</div>\n", "**b** c", "前\n\n**b** c\n"],
    ["空なら削除する", "前\n\n<div>a</div>\n\n後\n", " \n", "前\n\n後\n"],
    ["文書に1つだけのHTMLを空にする", "<div>a</div>\n", "", ""],
    ["引用の中", "> <div>a</div>\n>\n> 後\n", "<p>\n\nb", "> <p>\n>\n> b\n>\n> 後\n"],
    ["引用に1つだけのHTMLを空にする", "> <div>a</div>\n", "", "> <br />\n"],
    [
      "リスト項目の2つ目",
      "- 前\n\n  <div>a</div>\n",
      "<p>\nb\n</p>",
      "- 前\n\n  <p>\n  b\n  </p>\n",
    ],
    ["リスト項目の2つ目を空にする", "- 前\n\n  <div>a</div>\n- 後\n", "", "- 前\n- 後\n"],
    ["リスト項目の先頭", "- <div>a</div>\n- 後\n", "<p>b</p>", "- <p>b</p>\n- 後\n"],
    ["リスト項目の先頭を空にする", "- <div>a</div>\n- 後\n", "", "- <br />\n- 後\n"],
  ])("%s", (_name, markdown, source, expected) => {
    expect(replaceIn(markdown, source)).toBe(expected);
  });

  it("リスト項目の先頭に段落以外を入れても、項目は壊れない", () => {
    const markdown = replaceIn("- <div>a</div>\n- 後\n", "# 見出し");

    expect(markdown).toContain("# 見出し");
    expect(markdown).toContain("- 後");
  });

  it.each([
    ["改行と空行", "<div>\n\nb\n</div>", "<div> b </div>"],
    ["縦線", '<b title="a|b">c</b>', '<b title="a&#124;b">c</b>'],
    ["空", "", ""],
  ])("表のセルの中では、1行に収めて表を壊さない: %s", (_name, source, cell) => {
    const markdown = replaceIn("| a | b |\n| - | - |\n| <hr> | c |\n", source);

    load(crepe, markdown);
    expect(viewOf(crepe).state.doc.childCount).toBe(1);
    expect(viewOf(crepe).state.doc.firstChild?.childCount).toBe(2);
    expect(markdown.split("\n")[2].replace(/ +/g, " ")).toBe(`| ${cell} | c |`.replace(/ +/g, " "));
  });

  it("内容が同じなら、文書を変えない", () => {
    load(crepe, "- <div>a</div>\n");
    const view = viewOf(crepe);
    const parse = crepe.editor.action((ctx) => ctx.get(parserCtx));

    expect(createHtmlReplacement(view.state, 3, "<div>a</div>", parse).tr.docChanged).toBe(false);
  });
});
