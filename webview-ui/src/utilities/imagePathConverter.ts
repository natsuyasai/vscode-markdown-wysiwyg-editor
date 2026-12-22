import type { Nodes, RootContent } from "mdast";
import { isBlockContainer, parseMarkdown, sourceRange } from "./markdownAst";
import { collectBlockRemovals, removeRanges, type TextRange } from "./removeMarkdownBlocks";

/**
 * blob URL形式の画像参照を除去する（セーフティネット）
 * blob:vscode-webview:// のようなURLはローカルファイルとして保存できないため、
 * 保存時に除去して不正なURLがファイルに残らないようにする。コードの中の文字列は画像ではないので変えない
 * @param markdown Markdownテキスト
 * @returns blob URLの画像参照が除去されたMarkdownテキスト
 */
export function removeBlobImageReferences(markdown: string): string {
  if (!markdown.includes("blob:")) {
    return markdown;
  }
  const root = parseMarkdown(markdown);
  const ranges = [
    ...collectBlockRemovals(root, isBlobImageBlock),
    ...collectInlineBlobImages(root, markdown),
  ];
  return removeRanges(
    markdown,
    ranges.sort((a, b) => a.start - b.start)
  );
}

function isBlobImage(node: Nodes): boolean {
  return node.type === "image" && node.url.startsWith("blob:");
}

/** blob URLの画像だけからなる段落か */
function isBlobImageBlock(block: RootContent): boolean {
  return (
    block.type === "paragraph" &&
    block.children.some(isBlobImage) &&
    block.children.every(
      (child) => isBlobImage(child) || (child.type === "text" && child.value.trim() === "")
    )
  );
}

/** ほかの内容と同じ段落などにあるblob URLの画像の範囲。画像だけの行は、改行ごと除去して空行を残さない */
function collectInlineBlobImages(node: Nodes, markdown: string): TextRange[] {
  if (isBlobImage(node)) {
    const { start, end } = sourceRange(node);
    const lineStart = markdown.lastIndexOf("\n", start - 1) + 1;
    const isWholeLine =
      /^[ \t>]*$/.test(markdown.slice(lineStart, start)) && markdown[end] === "\n";
    return [isWholeLine ? { start: lineStart, end: end + 1 } : { start, end }];
  }
  if (!("children" in node)) {
    return [];
  }
  return node.children.flatMap((child) =>
    isBlockContainer(node) && isBlobImageBlock(child)
      ? []
      : collectInlineBlobImages(child, markdown)
  );
}
