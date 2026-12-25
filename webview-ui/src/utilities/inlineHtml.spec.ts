import { describe, expect, it } from "vitest";
import { analyzeInlineHtml, renameTag } from "@/utilities/inlineHtml";

/** 文中のHTMLと文字の並びを分ける。文字はnullにする */
function analyze(source: string) {
  const parts = source.match(/<!--.*?-->|<[^>]*>|[^<]+/g) ?? [];
  return analyzeInlineHtml(parts.map((part) => (part.startsWith("<") ? part : null)));
}

const kinds = (source: string) => analyze(source).map((item) => item?.kind ?? null);

describe("analyzeInlineHtml", () => {
  it.each([
    ["<kbd>Ctrl</kbd>", ["tag", null, "tag"]],
    ["<sub><i>a</i></sub>", ["tag", "tag", null, "tag", "tag"]],
    ["<KBD>a</kbd>", ["tag", null, "tag"]],
    ["a<br>b<br/>", [null, "break", null, "break"]],
    ['<img src="a.png">', ["image"]],
    ['<span><img src="a.png"></span>', ["tag", "image", "tag"]],
  ])("描画する: %s", (source, expected) => {
    expect(kinds(source)).toEqual(expected);
  });

  it.each([
    ["開始タグだけ", "<kbd>a", ["label", null]],
    ["終了タグだけ", "a</kbd>", [null, "label"]],
    ["名前が違う", "<kbd>a</sub>", ["label", null, "label"]],
    ["交差している内側", "<i>a<b>b</i>c</b>", ["tag", null, "label", null, "tag", null, "label"]],
    ["中身がない", '<a id="x"></a>', ["label", "label"]],
    ["中身が見えない", "<span><!-- a --></span>", ["label", "source", "label"]],
    ["許可されない要素", "<mark>a</mark>", ["label", null, "label"]],
    ["ブロックの要素", "<div>a</div>", ["label", null, "label"]],
    ["表示しない指定", '<span style="display: none">a</span>', ["label", null, "label"]],
    ["参照先のない画像", '<img src="javascript:alert(1)">', ["source"]],
    ["script", "<script>a</script>", ["label", null, "label"]],
  ])("描画せずにタグを見せる: %s", (_name, source, expected) => {
    expect(kinds(source)).toEqual(expected);
  });

  it("対応する相手の位置を返す", () => {
    expect(analyze("<i>a<b>b</b></i>").map((item) => item?.partner)).toEqual([
      5,
      undefined,
      4,
      undefined,
      2,
      0,
    ]);
  });

  it.each([
    ['<span class="a b" title="t">', { class: "a b", title: "t" }],
    ['<span style="color: red" onclick="alert(1)">', { style: "color: red;" }],
    ['<span style="position: fixed; top: 0">', { style: "top: 0px;" }],
    ['<a href="b.md">', { href: "b.md" }],
    ['<a href="javascript:alert(1)">', {}],
    ['<a href=" java&#10;script:alert(1)">', {}],
  ])("無害化した属性だけを付ける: %s", (open, attributes) => {
    const [item] = analyzeInlineHtml([open, null, open.startsWith("<a") ? "</a>" : "</span>"]);

    expect(item?.wrapper?.attributes).toEqual(attributes);
  });
});

describe("renameTag", () => {
  it.each([
    ["<kbd>", "sub", "<sub>"],
    ['<span class="span">', "b", '<b class="span">'],
    ["</kbd >", "sub", "</sub >"],
  ])("属性と書き方を変えずに名前だけを変える: %s", (tag, name, expected) => {
    expect(renameTag(tag, name)).toBe(expected);
  });
});
