import type { Nodes } from "mdast";
import { parseMarkdown } from "./markdownAst";

function collectCodeBlocks(node: Nodes, language: string, blocks: string[]): void {
  if (node.type === "code") {
    // 言語は info string の最初の語（拡張機能のエクスポートと同じ解釈）
    if (node.lang?.toLowerCase() === language) {
      blocks.push(node.value);
    }
    return;
  }
  if ("children" in node) {
    for (const child of node.children) {
      collectCodeBlocks(child, language, blocks);
    }
  }
}

/**
 * Markdown文字列から、指定した言語のコードブロックの中身を出現順に抽出する
 * - Markdownとして解釈するため、リストや引用の中のブロック、チルダのフェンスも対象になり、
 *   字下げや引用の記号は中身に含まれない（拡張機能がエクスポートで照合する中身と一致する）
 * - 言語は小文字で渡す（大文字小文字を区別せず、info string の最初の語と比べる）
 * - 返す各要素はフェンス行を含まないブロックの中身（trimすると図のソースそのものになる）
 */
export function extractFencedBlocks(markdown: string, language: string): string[] {
  const blocks: string[] = [];
  collectCodeBlocks(parseMarkdown(markdown), language, blocks);
  return blocks;
}

/** Markdown文字列からMermaidブロックの中身を出現順に抽出する */
export function extractMermaidBlocks(markdown: string): string[] {
  return extractFencedBlocks(markdown, "mermaid");
}
