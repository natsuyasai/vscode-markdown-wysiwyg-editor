import * as assert from "assert";
import { generateHtmlDocument, generateScopedHtmlDocument } from "../../export/htmlTemplate";
import { renderMarkdownToHtml } from "../../export/htmlExporter";

type Theme = "light" | "dark";

const documents: Array<[string, string, (theme: Theme) => string]> = [
  ["HTML・PDF", "body", (theme) => generateHtmlDocument("", "t", theme)],
  [
    "ブログ（CSSスコープ）",
    ".mwe-content",
    (theme) => generateScopedHtmlDocument("", "t", theme, false),
  ],
  ["ブログ（Shadow DOM）", ":host", (theme) => generateScopedHtmlDocument("", "t", theme, true)],
];

/** 指定したルートに定義された配色の変数（定義順） */
function paletteBlocks(html: string, root: string): string[] {
  const escaped = root.replace(/[.]/g, "\\.");
  return [...html.matchAll(new RegExp(`${escaped} \\{\\s*(--mwe-[^}]*)\\}`, "g"))].map((m) =>
    m[1].replace(/\s+/g, " ").trim()
  );
}

suite("export: 印刷時の配色", () => {
  for (const [name, root, generate] of documents) {
    test(`${name}: ダークテーマでも印刷時はすべてlightの配色になる`, () => {
      const [lightScreen] = paletteBlocks(generate("light"), root);
      const dark = generate("dark");
      const [darkScreen, darkPrint] = paletteBlocks(dark, root);

      assert.notStrictEqual(darkScreen, lightScreen);
      assert.strictEqual(darkPrint, lightScreen);
      assert.match(dark, /@media print \{\s*[^{}]*\{\s*--mwe-/);
    });

    test(`${name}: 配色はすべて変数を通して指定する`, () => {
      const rules = generate("dark")
        .replace(/--mwe-[\w-]+: [^;]+;/g, "")
        .replace(/\.mermaid-diagram \{[^}]*\}/g, "");
      assert.deepStrictEqual(rules.match(/#[\da-f]{3,8}\b/gi), null);
    });
  }

  test("ダークテーマの図は、印刷しても読めるように暗い背景を残す", () => {
    const image = new Map([["graph TD", "data:image/png;base64,AAAA"]]);
    assert.ok(
      renderMarkdownToHtml("```mermaid\ngraph TD\n```", image).includes('class="mermaid-diagram"')
    );
    assert.match(
      generateHtmlDocument("", "t", "dark"),
      /\.mermaid-diagram \{[^}]*background-color: #1e1e1e;[^}]*print-color-adjust: exact;/
    );
    assert.ok(!generateHtmlDocument("", "t", "light").includes(".mermaid-diagram {"));
  });
});
