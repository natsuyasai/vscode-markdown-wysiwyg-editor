import { describe, expect, it } from "vitest";
import { classifyHtmlBlock } from "@/utilities/classifyHtmlBlock";

describe("classifyHtmlBlock", () => {
  it.each([
    ["文字を含む要素", "<div>本文</div>"],
    ["改行を含む要素", '<p align="center">\n本文\n</p>'],
    ["画像だけの要素", '<p align="center"><img src="a.png"></p>'],
    ["水平線", "<hr>"],
    ["見出しと中身のある折りたたみ", "<details>\n<summary>見出し</summary>\n中身\n</details>"],
    ["見出しだけの閉じた折りたたみ", "<details><summary>見出し</summary></details>"],
    ["閉じていないが中身のある要素", '<div align="center">\n<h1>題名</h1>'],
    ["閉じるタグを省いたリスト", "<ul><li>項目1<li>項目2</ul>"],
    ["許可されない要素の中の文字", "<form>本文</form>"],
  ])("描画する: %s", (_name, html) => {
    expect(classifyHtmlBlock(html)).toBe("preview");
  });

  it.each([
    ["開始タグ", "<details>"],
    ["属性のある開始タグ", '<div class="a > b">'],
    ["終了タグ", "</details>"],
    ["複数の終了タグ", "</div>\n</div>"],
    ["折りたたみの開始タグと見出し", "<details>\n<summary>見出し</summary>"],
    ["開始タグとコメント", "<div>\n<!-- 説明 -->"],
  ])("分断されたタグとして扱う: %s", (_name, html) => {
    expect(classifyHtmlBlock(html)).toBe("fragment");
  });

  it.each([
    ["コメント", "<!-- 説明 -->"],
    ["タグを含むコメント", "<!-- <div> -->"],
    ["閉じていないコメント", "<!-- <div>"],
    ["script", "<script>alert(1)</script>"],
    ["タグの文字列を含むscript", '<script>document.write("<div>")</script>'],
    ["style", "<style>\n.a { color: red }\n</style>"],
    ["閉じていないstyle", "<style>.a { color: red }"],
    ["iframe", '<iframe src="https://example.com"></iframe>'],
    ["閉じていないiframe", '<iframe src="https://example.com">'],
    ["空の要素", '<div style="page-break-after: always"></div>'],
    ["参照先が無害化で消える画像", '<p><img src="javascript:alert(1)"></p>'],
    ["DOCTYPE", "<!DOCTYPE html>"],
  ])("ソースのまま表示する: %s", (_name, html) => {
    expect(classifyHtmlBlock(html)).toBe("source");
  });
});
