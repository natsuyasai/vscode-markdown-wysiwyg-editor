import type { Nodes, Root, RootContent } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

const parser = unified().use(remarkParse).use(remarkGfm);

/** 子としてブロックを持つノード */
export type BlockContainer = Nodes & { children: RootContent[] };

const BLOCK_CONTAINER_TYPES: ReadonlySet<string> = new Set([
  "root",
  "blockquote",
  "list",
  "listItem",
  "footnoteDefinition",
]);

export function parseMarkdown(markdown: string): Root {
  return parser.parse(markdown);
}

export function isBlockContainer(node: Nodes): node is BlockContainer {
  return BLOCK_CONTAINER_TYPES.has(node.type);
}

/** ノードの、元のテキストでの範囲（文字位置と、1から数える行番号） */
export interface SourceRange {
  start: number;
  end: number;
  startLine: number;
  endLine: number;
}

export function sourceRange(node: Nodes): SourceRange {
  if (node.type === "paragraph" && node.children.length > 0) {
    // タスク項目の段落は範囲に `[ ] ` を含むため、中身の範囲で求める
    const first = sourceRange(node.children[0]);
    const last = sourceRange(node.children[node.children.length - 1]);
    return { ...last, start: first.start, startLine: first.startLine };
  }
  const { position } = node;
  if (position?.start.offset === undefined || position.end.offset === undefined) {
    throw new Error(`${node.type} の位置情報がありません`);
  }
  return {
    start: position.start.offset,
    end: position.end.offset,
    startLine: position.start.line,
    endLine: position.end.line,
  };
}

/** 空段落の目印（単独の `<br>`）だけからなるブロックか */
export function isEmptyLinePlaceholder(node: Nodes): boolean {
  if (node.type === "paragraph") {
    return node.children.length === 1 && isEmptyLinePlaceholder(node.children[0]);
  }
  return node.type === "html" && /^<br\s*\/?\s*>$/i.test(node.value);
}
