import type { RootContent } from "mdast";
import {
  type BlockContainer,
  isBlockContainer,
  isEmptyLinePlaceholder,
  parseMarkdown,
  sourceRange,
} from "./markdownAst";
import { collectBlockRemovals, removeRanges, type TextRange } from "./removeMarkdownBlocks";

/**
 * エディタが出力したMarkdownから、空の段落を表す単独の `<br />` を取り除く
 *
 * Milkdownは、空の段落を失わないように単独の `<br />` として出力する（preset-commonmark の paragraphSchema）。
 * これは編集中の状態を表すもので文書の内容ではないため、ファイルには残さない。
 * コード・段落や表の中の `<br>` などは利用者が書いた内容なので、構文木で区別して一切変えない。
 *
 * 入力はLF改行前提。出力もLF。
 */
export function cleanupMarkdown(markdown: string): string {
  // 目印は必ず行末にある。なければ構文解析を省く
  if (!/<br\s*\/?\s*>[ \t]*$/im.test(markdown)) {
    return markdown;
  }
  const root = parseMarkdown(markdown);
  const ranges = [
    ...collectBlockRemovals(root, isRemovable),
    ...collectAbsorbingPlaceholders(root, markdown),
  ].sort((a, b) => a.start - b.start);
  if (ranges.length === 0) {
    return markdown;
  }
  // 続きの行がHTMLとして取り込まれていた場合は、取り除いて初めてその中の目印を区別できる
  return cleanupMarkdown(removeRanges(markdown, ranges));
}

function isRemovable(block: RootContent, ancestors: BlockContainer[]): boolean {
  return isEmptyLinePlaceholder(block) && !wouldTurnIntoPrecedingParagraph(block, ancestors);
}

/**
 * リスト項目の中で、次の行の内容をHTMLとして取り込んでいる目印の範囲を集める
 *
 * 間隔の詰まったリストでは、空の段落のすぐ次の行に入れ子のリストなどが出力される。
 * 読み直すと空行までが1つのHTMLブロックになるため、目印だけを取り除く。
 */
function collectAbsorbingPlaceholders(
  container: BlockContainer,
  markdown: string,
  ancestors: BlockContainer[] = []
): TextRange[] {
  const path = [...ancestors, container];
  return container.children.flatMap((block) => {
    if (isBlockContainer(block)) {
      return collectAbsorbingPlaceholders(block, markdown, path);
    }
    if (
      container.type !== "listItem" ||
      block.type !== "html" ||
      !block.value.startsWith("<br />\n") ||
      wouldTurnIntoPrecedingParagraph(block, path)
    ) {
      return [];
    }
    const { start } = sourceRange(block);
    const end = start + "<br />".length;
    if (container.children[0] === block) {
      return [{ start, end }];
    }
    const nextLineIndent = /^\n[ \t>]*/.exec(markdown.slice(end))?.[0] ?? "";
    return [{ start, end: end + nextLineIndent.length }];
  });
}

/**
 * 段落のすぐ次の行にある空のリスト項目（`- a` の下の `  -`）になるか
 *
 * 空のリスト項目は段落に割り込めないため、読み直すと直前の段落の続きや見出しの下線になってしまう。
 */
function wouldTurnIntoPrecedingParagraph(block: RootContent, ancestors: BlockContainer[]): boolean {
  const [item, list, outer] = ancestors.toReversed();
  if (outer === undefined || item.type !== "listItem") {
    return false;
  }
  if (item.children[0] !== block || list.children[0] !== item) {
    return false;
  }
  const listIndex = outer.children.findIndex((child) => child === list);
  return (
    listIndex > 0 &&
    sourceRange(outer.children[listIndex - 1]).endLine + 1 === sourceRange(block).startLine
  );
}
