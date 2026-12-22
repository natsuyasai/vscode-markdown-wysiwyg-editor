import type { Nodes } from "mdast";
import {
  isBlockContainer,
  isEmptyLinePlaceholder,
  parseMarkdown,
  sourceRange,
} from "./markdownAst";

/** 段落・見出し・コードなど、ほかのブロックを含まないブロックの行範囲（0から数え、endは含まない） */
interface LeafBlock {
  type: Nodes["type"];
  start: number;
  end: number;
  /** エディタが出力しないブロック（リンク定義と、取り除かれる空段落の目印）か */
  isOmittedByEditor: boolean;
}

/** 対応するブロックの行範囲。baseline側が空なら、originalにだけあるブロック */
export interface BlockPair {
  baseline: { start: number; end: number };
  original: { start: number; end: number };
  isCode: boolean;
}

function collectLeafBlocks(node: Nodes): LeafBlock[] {
  if (isBlockContainer(node) && node.children.length > 0) {
    return node.children.flatMap(collectLeafBlocks);
  }
  if (node.type === "root") {
    return [];
  }
  const { startLine, endLine } = sourceRange(node);
  return [
    {
      type: node.type,
      start: startLine - 1,
      end: endLine,
      isOmittedByEditor: node.type === "definition" || isEmptyLinePlaceholder(node),
    },
  ];
}

let lastAlignment: { original: string; baseline: string; pairs: BlockPair[] | null } | null = null;

/**
 * originalと、それをエディタが出力し直したbaselineのブロックを、並び順で対応付ける
 *
 * エディタの正規化は記法や行数を変えるが、ブロックの種類と並びは変えない。
 * 種類の並びが一致しない場合は、対応付けられないため null を返す。
 *
 * 編集のたびに同じ組で呼ばれるため、大きな文書を何度も構文解析しないように直前の結果を使い回す。
 */
export function alignMarkdownBlocks(original: string, baseline: string): BlockPair[] | null {
  if (lastAlignment?.original !== original || lastAlignment.baseline !== baseline) {
    lastAlignment = { original, baseline, pairs: pairBlocks(original, baseline) };
  }
  return lastAlignment.pairs;
}

function pairBlocks(original: string, baseline: string): BlockPair[] | null {
  const originalBlocks = collectLeafBlocks(parseMarkdown(original));
  const baselineBlocks = collectLeafBlocks(parseMarkdown(baseline)).filter(
    (block) => !block.isOmittedByEditor
  );
  const pairs: BlockPair[] = [];
  let paired = 0;
  for (const block of originalBlocks) {
    if (block.isOmittedByEditor) {
      const position = paired > 0 ? baselineBlocks[paired - 1].end : 0;
      pairs.push({ baseline: { start: position, end: position }, original: block, isCode: false });
      continue;
    }
    if (baselineBlocks.at(paired)?.type !== block.type) {
      return null;
    }
    pairs.push({
      baseline: baselineBlocks[paired],
      original: block,
      isCode: block.type === "code",
    });
    paired++;
  }
  return paired === baselineBlocks.length ? pairs : null;
}
