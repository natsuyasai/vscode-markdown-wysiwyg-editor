import * as assert from "assert";
import { renderMarkdownToHtml } from "../../export/htmlExporter";

/** 指定した大きさのPNGのdata URI（大きさの読み取りに必要なヘッダーだけ） */
function pngDataUri(width: number, height: number): string {
  const header = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  const size = Buffer.alloc(8);
  size.writeUInt32BE(width, 0);
  size.writeUInt32BE(height, 4);
  return `data:image/png;base64,${Buffer.concat([header, size]).toString("base64")}`;
}

const render = (language: "mermaid" | "plantuml", dataUri: string) => {
  const images = new Map([["x", dataUri]]);
  return renderMarkdownToHtml(
    "```" + language + "\nx\n```",
    language === "mermaid" ? images : undefined,
    undefined,
    language === "plantuml" ? images : undefined
  );
};

suite("export: 図の表示幅", () => {
  for (const language of ["mermaid", "plantuml"] as const) {
    test(`${language}の図は、2倍の解像度の画像を半分の幅で表示する`, () => {
      const html = render(language, pngDataUri(392, 328));

      assert.match(html, /<img [^>]*width="196"[^>]*style="display:block;max-width:100%;"/);
      assert.doesNotMatch(html, /height="/);
    });
  }

  test("幅が奇数のときは四捨五入する", () => {
    assert.ok(render("mermaid", pngDataUri(251, 10)).includes('width="126"'));
  });

  for (const [name, dataUri] of [
    ["PNGでない", "data:image/png;base64,AAAA"],
    ["幅が0の", pngDataUri(0, 0)],
  ]) {
    test(`${name}画像には幅を指定しない`, () => {
      const html = render("mermaid", dataUri);

      assert.ok(html.includes("<img "), html);
      assert.ok(!html.includes("width="), html);
    });
  }
});
