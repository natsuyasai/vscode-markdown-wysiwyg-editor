import { describe, it, expect } from "vitest";
import { extractMermaidBlocks } from "@/utilities/extractMermaidBlocks";

describe("extractMermaidBlocks", () => {
  it("mermaidブロックが1個の場合はその中身を1要素で返す", () => {
    const markdown = "```mermaid\ngraph TD\nA-->B\n```";
    const result = extractMermaidBlocks(markdown);
    expect(result).toEqual(["graph TD\nA-->B"]);
  });

  it("mermaidブロックが複数ある場合は出現順にすべて返す", () => {
    const markdown = [
      "```mermaid",
      "graph TD",
      "A-->B",
      "```",
      "",
      "Some text between blocks",
      "",
      "```mermaid",
      "sequenceDiagram",
      "Alice->>Bob: Hello",
      "```",
    ].join("\n");
    const result = extractMermaidBlocks(markdown);
    expect(result).toEqual(["graph TD\nA-->B", "sequenceDiagram\nAlice->>Bob: Hello"]);
  });

  it("mermaid以外の言語のコードブロックは抽出しない", () => {
    const markdown = "```js\nconsole.log('mermaid');\n```";
    expect(extractMermaidBlocks(markdown)).toEqual([]);
  });

  it("mermaidブロックが無い場合は空配列を返す", () => {
    expect(extractMermaidBlocks("普通のテキストです")).toEqual([]);
  });

  it("本文テキストにmermaidという語があっても誤抽出しない", () => {
    const markdown = "mermaidという図式化ツールについて説明します。\n\n```js\nmermaid.init();\n```";
    expect(extractMermaidBlocks(markdown)).toEqual([]);
  });

  it("インラインコードにmermaidの語があっても誤抽出しない", () => {
    const markdown = "`mermaid`というキーワードを含む文章です。";
    expect(extractMermaidBlocks(markdown)).toEqual([]);
  });

  it("フェンス行に軽微な先頭インデント（0〜3スペース）があっても抽出できる", () => {
    const markdown = "   ```mermaid\n   graph TD\n   A-->B\n   ```";
    const result = extractMermaidBlocks(markdown);
    expect(result).toEqual(["graph TD\nA-->B"]);
  });

  // エクスポートは、拡張機能がMarkdownとして解釈したコードの中身と照合して図を画像に置き換える。
  // 字下げや引用の記号が残ると照合できず、図がコードのまま出力される
  it.each([
    [
      "リストの項目の中",
      "- item\n\n  ```mermaid\n  graph TD\n    A-->B\n  ```\n",
      "graph TD\n  A-->B",
    ],
    [
      "入れ子のリストの中",
      "- a\n  - b\n\n    ```mermaid\n    graph TD\n    A-->B\n    ```\n",
      "graph TD\nA-->B",
    ],
    ["引用の中", "> ```mermaid\n> graph TD\n> A-->B\n> ```\n", "graph TD\nA-->B"],
    ["チルダのフェンス", "~~~mermaid\ngraph TD\nA-->B\n~~~\n", "graph TD\nA-->B"],
    [
      "4個以上のバッククォートのフェンス",
      "````mermaid\ngraph TD\nA-->B\n````\n",
      "graph TD\nA-->B",
    ],
    ["言語の後ろに付加情報がある", "```mermaid {x}\ngraph TD\nA-->B\n```\n", "graph TD\nA-->B"],
  ])("%sの図を、Markdownとして解釈した中身で抽出する", (_name, markdown, expected) => {
    expect(extractMermaidBlocks(markdown)).toEqual([expected]);
  });

  it("書き方の例として長いフェンスで囲んだ図は抽出せず、その後ろの図を抽出する", () => {
    const markdown = [
      "````md",
      "```mermaid",
      "graph TD",
      "```",
      "````",
      "",
      "```mermaid",
      "graph LR",
      "```",
    ].join("\n");
    expect(extractMermaidBlocks(markdown)).toEqual(["graph LR"]);
  });

  it("info stringが大文字小文字混在でも抽出できる（大文字小文字を区別しない）", () => {
    const markdown = "```Mermaid\ngraph TD\nA-->B\n```";
    const result = extractMermaidBlocks(markdown);
    expect(result).toEqual(["graph TD\nA-->B"]);
  });

  it("info stringが末尾空白付き（mermaid ）でも抽出できる", () => {
    const markdown = "```mermaid   \ngraph TD\nA-->B\n```";
    const result = extractMermaidBlocks(markdown);
    expect(result).toEqual(["graph TD\nA-->B"]);
  });

  it("返す中身をtrimするとMermaidソースそのものになる", () => {
    const markdown = "```mermaid\n\n  graph TD\n  A-->B\n\n```";
    const result = extractMermaidBlocks(markdown);
    expect(result[0]?.trim()).toBe("graph TD\n  A-->B");
  });
});
