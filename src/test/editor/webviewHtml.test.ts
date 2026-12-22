import * as assert from "assert";
import { buildWebviewHtml } from "../../editor/webviewHtml";

suite("webviewHtml", () => {
  const html = buildWebviewHtml({
    cspSource: "vscode-resource:",
    stylesUri: "style.css",
    scriptUri: "index.js",
    nonce: "abc",
    lang: "ja",
    documentUri: 'file:///c%3A/a"&<b>.md',
  });
  const directive = (name: string): string => new RegExp(`${name} ([^;"]*)`).exec(html)?.[1] ?? "";

  test("インライン化されたフォント（data:）を読み込めること", () => {
    assert.strictEqual(directive("font-src"), "vscode-resource: data:");
  });

  test("スクリプトはnonceを持つものだけを許可すること", () => {
    assert.strictEqual(directive("script-src"), "'nonce-abc'");
  });

  test("右クリックメニューのコマンドに渡す文書のURIを、属性値としてエスケープして埋め込むこと", () => {
    assert.ok(
      html.includes(
        '<body data-vscode-context="{&#34;documentUri&#34;:&#34;file:///c%3A/a\\&#34;&#38;&#60;b&#62;.md&#34;}">'
      ),
      html
    );
  });
});
