import { describe, it, expect } from "vitest";
import { cleanupMarkdown } from "@/utilities/markdownCleanup";

describe("cleanupMarkdown", () => {
  describe("空段落の <br /> だけを取り除く", () => {
    it.each([
      ["段落の間", "A\n\n<br />\n\nB\n", "A\n\nB\n"],
      ["段落の間に連続", "A\n\n<br />\n\n<br />\n\nB\n", "A\n\nB\n"],
      ["文書の先頭", "<br />\n\nA\n", "A\n"],
      ["文書の末尾", "A\n\n<br />\n\n<br />\n", "A\n"],
      ["文書全体", "<br />\n", ""],
      ["引用の途中", "> a\n>\n> <br />\n>\n> b\n", "> a\n>\n> b\n"],
      ["引用の末尾", "> a\n>\n> <br />\n", "> a\n"],
      ["引用全体", "> <br />\n", ">\n"],
      ["リスト項目の2つ目の段落", "- a\n\n  <br />\n\n- b\n", "- a\n\n- b\n"],
      ["空のリスト項目", "- a\n- <br />\n", "- a\n-\n"],
      ["空のタスク項目", "- [ ] a\n- [ ] <br />\n", "- [ ] a\n- [ ]\n"],
      ["入れ子のリストを持つ空の項目", "- <br />\n  - a\n", "-\n  - a\n"],
      ["入れ子のリストだけを持つ空の項目の入れ子", "- <br />\n  - <br />\n", "-\n  -\n"],
      ["入れ子のリストの前の空段落", "- a\n\n  <br />\n  - b\n", "- a\n\n  - b\n"],
      ["空行を挟んで続きがある空の項目", "- <br />\n\n  a\n", "- a\n"],
    ])("%s", (_name, input, expected) => {
      expect(cleanupMarkdown(input)).toBe(expected);
    });

    it("取り除くと直前の段落が見出しに変わる入れ子の空項目では残す", () => {
      const input = "- a\n  - <br />\n";
      expect(cleanupMarkdown(input)).toBe(input);
    });
  });

  describe("利用者が書いた内容は変えない", () => {
    it.each([
      ["段落の途中の <br>", "Line1<br>Line2\n\nA<br />B\n"],
      ["単独の行にあるが段落の一部の <br />", "A\n<br />\nB\n"],
      ["見出しの中の <br />", "# <br />\n"],
      ["表のセルの <br> と &nbsp;", "| a | b |\n| - | - |\n| x<br>y | &nbsp; |\n"],
      ["&nbsp; とノーブレークスペース", "a&nbsp;b\u00A0c\n"],
      ["行末のエスケープされたバックスラッシュ", "a\\\\\nb\n"],
      ["インラインコード", "use `<br>` and `<br />` and `&nbsp;`\n"],
      ["フェンスコード", "```bash\nls \\\n\n\n\n<br />\n\na&nbsp;b<br>c\n```\n"],
      ["リスト内のフェンスコード", "- a\n\n  ```\n  <br />\n\n\n  \\\n  ```\n"],
      ["字下げコード", "A\n\n    <br />\n\n\n    ls \\\n    b\n"],
      ["HTMLブロック", "<div>\n<br />\n</div>\n"],
      ["空文字", ""],
    ])("%s", (_name, input) => {
      expect(cleanupMarkdown(input)).toBe(input);
    });

    it("空段落を取り除くときも、コードの中の <br /> は残す", () => {
      const code = "```\n\n<br />\n\n```\n";
      expect(cleanupMarkdown(`${code}\n<br />\n\n${code}`)).toBe(`${code}\n${code}`);
    });
  });
});
