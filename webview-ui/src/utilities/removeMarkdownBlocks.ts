import type { RootContent } from "mdast";
import {
  type BlockContainer,
  isBlockContainer,
  type SourceRange,
  sourceRange,
} from "./markdownAst";

/** テキストから取り除く範囲（文字位置） */
export interface TextRange {
  start: number;
  end: number;
}

type BlockPredicate = (block: RootContent, ancestors: BlockContainer[]) => boolean;

/** `shouldRemove`に当てはまるブロックと、それを区切っていた空行の範囲を集める */
export function collectBlockRemovals(
  container: BlockContainer,
  shouldRemove: BlockPredicate,
  ancestors: BlockContainer[] = []
): TextRange[] {
  const path = [...ancestors, container];
  const ranges: TextRange[] = [];
  let runStart: number | null = null;
  container.children.forEach((block, i) => {
    if (!shouldRemove(block, path)) {
      if (isBlockContainer(block)) {
        ranges.push(...collectBlockRemovals(block, shouldRemove, path));
      }
      return;
    }
    runStart ??= i;
    const next = container.children.at(i + 1);
    if (next === undefined || !shouldRemove(next, path)) {
      ranges.push(removalRange(container, runStart, i));
      runStart = null;
    }
  });
  return ranges;
}

/** 連続して取り除くブロック（`first`〜`last`番目）の範囲。前後に残るブロックの間隔が保たれるように決める */
function removalRange(container: BlockContainer, first: number, last: number): TextRange {
  const { children } = container;
  const run: SourceRange = {
    ...sourceRange(children[last]),
    start: sourceRange(children[first]).start,
  };
  const previous = first > 0 ? sourceRange(children[first - 1]) : null;
  const next = last + 1 < children.length ? sourceRange(children[last + 1]) : null;

  if (next) {
    // リスト項目の1行目で、次の行から続きがある場合は、記号の行を残す（`- ` に続きの行をつなげない）
    const keepsMarkerLine =
      container.type === "listItem" && !previous && next.startLine === run.endLine + 1;
    return { start: run.start, end: keepsMarkerLine ? run.end : next.start };
  }
  if (previous) {
    return { start: previous.end, end: run.end };
  }
  if (container.type === "root") {
    return { start: 0, end: Number.POSITIVE_INFINITY };
  }
  return { start: run.start, end: run.end };
}

/** 重なりのない昇順の範囲を取り除く。範囲の直前に残る行末の空白（リストの記号の後ろなど）も取り除く */
export function removeRanges(text: string, ranges: TextRange[]): string {
  let result = "";
  let position = 0;
  for (const { start, end } of ranges) {
    const kept = text.slice(position, start);
    const endsLine = end >= text.length || text[end] === "\n";
    result += endsLine ? kept.replace(/[ \t]+$/, "") : kept;
    position = end;
  }
  return result + text.slice(position);
}
