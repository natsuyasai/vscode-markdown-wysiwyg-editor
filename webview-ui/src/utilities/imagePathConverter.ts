import type { Nodes, RootContent } from "mdast";
import { isBlockContainer, parseMarkdown, sourceRange } from "./markdownAst";
import { collectBlockRemovals, removeRanges, type TextRange } from "./removeMarkdownBlocks";

// ローカルファイルリンク用のカスタムスキーム（Extension側と同じ値）
// 表示用URIから元のパス表記への復元は拡張機能側（src/util/imagePathConverter.ts）が行う
export const LOCAL_FILE_SCHEME = "vscode-local-file";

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

/**
 * カスタムスキームURIからファイルパスとアンカーを抽出する
 * @param uri カスタムスキームURI
 * @returns ファイルパスとアンカー、またはnull（無効なURIの場合）
 */
export function parseLocalFileUri(uri: string): { filePath: string; anchor?: string } | null {
  const schemePrefix = `${LOCAL_FILE_SCHEME}:`;
  if (!uri.startsWith(schemePrefix)) {
    return null;
  }

  const pathPart = uri.slice(schemePrefix.length);
  const [encodedPathWithQuery, anchor] = pathPart.split("#");
  // 同じファイルの別表記を区別するためのクエリ（拡張機能側で付与）は取り除く
  const encodedPath = encodedPathWithQuery.split("?")[0];

  return {
    filePath: decodeURIComponent(encodedPath),
    anchor: anchor ? `#${anchor}` : undefined,
  };
}
