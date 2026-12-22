import * as assert from "assert";
import { buildWebviewHtml } from "../../editor/webviewHtml";

suite("webviewHtml", () => {
  const html = buildWebviewHtml({
    cspSource: "vscode-resource:",
    stylesUri: "style.css",
    scriptUri: "index.js",
    nonce: "abc",
    lang: "ja",
  });
  const directive = (name: string): string => new RegExp(`${name} ([^;"]*)`).exec(html)?.[1] ?? "";

  test("インライン化されたフォント（data:）を読み込めること", () => {
    assert.strictEqual(directive("font-src"), "vscode-resource: data:");
  });

  test("スクリプトはnonceを持つものだけを許可すること", () => {
    assert.strictEqual(directive("script-src"), "'nonce-abc'");
  });
});
