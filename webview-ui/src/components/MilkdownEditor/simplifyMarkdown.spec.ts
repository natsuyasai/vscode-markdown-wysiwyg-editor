import type { Crepe } from "@milkdown/crepe";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createCrepeForTest,
  insertAfter,
  load,
  roundtrip,
  saveAfter,
  viewOf,
} from "../../test/crepeForTest";

describe("書き出しの不要なエスケープ", () => {
  let crepe: Crepe;

  beforeAll(async () => {
    crepe = await createCrepeForTest();
  });

  afterAll(async () => {
    await crepe.destroy();
    vi.unstubAllGlobals();
  });

  /** 段落に文字として入力したときの書き出し */
  function typed(text: string): string {
    load(crepe, "x\n");
    const view = viewOf(crepe);
    view.dispatch(view.state.tr.insertText(text, 1, 2));
    return crepe.getMarkdown().replace(/\n$/, "");
  }

  function linkUrls(): unknown[] {
    const urls = new Set<unknown>();
    viewOf(crepe).state.doc.descendants((node) => {
      node.marks.filter((mark) => mark.type.name === "link").forEach((m) => urls.add(m.attrs.href));
    });
    return [...urls];
  }

  it.each([
    "https://example.com/a_b_c",
    "https://example.com/a_b_c?x=1&y=*z*~w",
    "見る: https://example.com/a_b_c/ です",
    "(https://example.com/a_b_(c)) と www.example.com/a_b と a.b@example.com",
  ])("入力したURLはそのまま書き出し、リンクとして読み直せる: %s", (text) => {
    expect(typed(text)).toBe(text);
    load(crepe, text);
    expect(linkUrls().length).toBeGreaterThan(0);
    expect(viewOf(crepe).state.doc.textContent).toBe(text);
  });

  it.each([
    "a_b と snake_case_name",
    "語中の_下線_は強調にならない",
    "2 * 3 * 4",
    "R&D と AT&T",
    "a [note] b",
    "[注意] 確認",
    "約~5分",
    "#tag",
    "x < y と a <b",
    "$5",
    "$5 と $10",
    "C:\\work\\x_y",
    "_private と *",
  ])("意味が変わらない記号はエスケープしない: %s", (text) => {
    expect(typed(text)).toBe(text);
  });

  it.each([
    ["*a* と _b_", "\\*a* と \\_b_"],
    ["$x$", "\\$x$"],
    ["`a`", "\\`a`"],
    ["[a](b)", "\\[a](b)"],
    ["<br>", "\\<br>"],
    ["&nbsp;", "\\&nbsp;"],
    ["# a", "\\# a"],
    ["- a", "\\- a"],
    ["1. a", "1\\. a"],
    ["> a", "\\> a"],
    ["[ ] a", "\\[ ] a"],
    ["[x] a", "\\[x] a"],
    ["[^1]", "\\[^1]"],
    ["[a]: b", "\\[a]: b"],
    ["$*x*$", "\\$\\*x*$"],
    ["a\\*b", "a\\\\*b"],
    ["a_b *c*", "a_b \\*c*"],
  ])("意味が変わる記号はエスケープを残す: %s", (text, expected) => {
    const markdown = typed(text);
    load(crepe, markdown);
    expect(viewOf(crepe).state.doc.textContent).toBe(text);
    expect(crepe.getMarkdown()).toBe(`${markdown}\n`);
    expect(markdown).toBe(expected);
  });

  it("リストの記号と合わせて水平線になる記号は、エスケープを残す", () => {
    const original = "* a\n* \\*\\*\n";
    expect(roundtrip(crepe, original)).toBe(original);
  });

  it("見出しと表のセルでも外す", () => {
    const original = "# a_b\n\n| a_b | c\\|d |\n| --- | --- |\n| R&D | x |\n";
    expect(roundtrip(crepe, original)).toBe(
      "# a_b\n\n| a_b | c\\|d |\n| --- | ---- |\n| R&D | x    |\n"
    );
  });

  it("文書に参照の定義がある [label] は、エスケープを残す", () => {
    const original = "TARGET \\[ref] と [note]\n\n[a][ref]\n\n[ref]: http://example.com\n";
    const saved = saveAfter(crepe, original, () => insertAfter(crepe, "TARGET", "!"));
    expect(saved).toBe(original.replace("TARGET", "TARGET!"));
  });

  it.each([
    ["*", "a \\*b", "c\\* TARGET"],
    ["_", "\\_a", "b\\_ TARGET"],
    ["`", "a \\`b", "c\\` TARGET"],
    ["[", "a \\[b", "c](d) TARGET"],
    ["<", "a \\<b", "c> TARGET"],
    ["$", "a \\$b", "c\\$ TARGET"],
    ["~", "a \\~\\~b", "c\\~\\~ TARGET"],
  ])("ほかの行と組になりうる %s は、複数行の段落ではエスケープを残す", (_name, first, second) => {
    // 保存は行単位で元のテキストに戻すため、1行だけが書き出しの内容になっても意味が変わらない必要がある
    const original = `${first}\n${second}\n`;
    const text = (markdown: string) => {
      load(crepe, markdown);
      return viewOf(crepe).state.doc.textContent;
    };
    const before = text(original);
    const saved = saveAfter(crepe, original, () => insertAfter(crepe, "TARGET", "!"));
    expect(text(saved)).toBe(before.replace("TARGET", "TARGET!"));
    expect(roundtrip(crepe, original).split("\n")[0].trimEnd()).toBe(first);
  });

  it("複数行の段落でも、どの行と並べても意味が変わらない記号はエスケープしない", () => {
    const original = "a_b R&D\n2 * 3 [note]\n";
    expect(roundtrip(crepe, original)).toBe(original);
  });

  it.each([
    "https://example.com/a_b TARGET\n",
    "<https://example.com/a_b> TARGET\n",
    "[https://example.com/a](https://example.com/a) TARGET\n",
    "www.example.com/a_b と a_b@example.com TARGET\n",
    "https://example.com/a_b\nTARGET\n",
  ])("URLの書き方を保つ: %s", (original) => {
    const saved = saveAfter(crepe, original, () => insertAfter(crepe, "TARGET", "!"));
    expect(saved).toBe(original.replace("TARGET", "TARGET!"));
  });

  it("表のセルのURLは囲まない", () => {
    const original = "| https://example.com/a_b |\n| ----------------------- |\n";
    expect(roundtrip(crepe, original)).toBe(original);
  });

  it("URLの直後に文字を足してリンクの範囲が変わるなら、囲んだ形にする", () => {
    load(crepe, "https://example.com/a TARGET\n");
    const view = viewOf(crepe);
    const end = "https://example.com/a".length + 1;
    view.dispatch(view.state.tr.replaceWith(end, end + 1, view.state.schema.text("x")));
    expect(crepe.getMarkdown()).toBe("<https://example.com/a>xTARGET\n");
  });

  it("エスケープが必要な記号が大量にあっても、時間がかかりすぎない", () => {
    const text = "*a* ".repeat(2_000).trim();
    const start = performance.now();
    const markdown = typed(text);
    expect(performance.now() - start).toBeLessThan(5_000);
    load(crepe, markdown);
    expect(viewOf(crepe).state.doc.textContent).toBe(text);
  });
});
