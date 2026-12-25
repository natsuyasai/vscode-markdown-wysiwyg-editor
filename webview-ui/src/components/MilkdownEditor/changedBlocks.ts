import type { Node } from "@milkdown/kit/prose/model";
import type { Mapping } from "@milkdown/kit/prose/transform";
import type { Decoration, DecorationSet } from "@milkdown/kit/prose/view";

export interface Range {
  from: number;
  to: number;
}

/**
 * 文書の最上位のブロックのうち、変わったものの範囲を求める
 *
 * 大きい文書でも、入力のたびに全体を調べ直さずに済むようにする。変わっていないブロックは同じノードのまま残る。
 */
export function findChangedBlocks(
  before: Node,
  after: Node,
  mapping: Mapping
): { old: Range; new: Range } {
  let start = 0;
  let same = 0;
  const shared = Math.min(before.childCount, after.childCount);
  while (same < shared && before.child(same) === after.child(same)) {
    start += before.child(same).nodeSize;
    same++;
  }
  let oldEnd = before.content.size;
  let newEnd = after.content.size;
  for (
    let count = 1;
    count <= shared - same &&
    before.child(before.childCount - count) === after.child(after.childCount - count);
    count++
  ) {
    const size = after.child(after.childCount - count).nodeSize;
    oldEnd -= size;
    newEnd -= size;
  }

  // 同じノードで置き換えた場所も含める（付けていたDecorationが消えるため）
  let { from, to } = { from: start, to: newEnd };
  let isEmpty = start === newEnd && start === oldEnd;
  mapping.maps.forEach((map, index) => {
    const rest = mapping.slice(index + 1);
    map.forEach((_oldFrom, _oldTo, newFrom, newTo) => {
      const changed = expandToBlocks(after, rest.map(newFrom, -1), rest.map(newTo, 1));
      from = isEmpty ? changed.from : Math.min(from, changed.from);
      to = isEmpty ? changed.to : Math.max(to, changed.to);
      isEmpty = false;
    });
  });
  return { old: { from: start, to: oldEnd }, new: { from, to } };
}

function expandToBlocks(doc: Node, from: number, to: number): Range {
  const $from = doc.resolve(from);
  const $to = doc.resolve(to);
  return {
    from: $from.depth > 0 ? $from.before(1) : from,
    to: $to.depth > 0 ? $to.after(1) : to,
  };
}

/** `range` の中の最上位のブロックを順に渡す */
export function forEachBlock(
  doc: Node,
  range: Range,
  visit: (block: Node, position: number) => void
): void {
  if (range.from >= range.to) {
    return;
  }
  const { index, offset } = doc.childAfter(range.from);
  let position = offset;
  for (let i = index; i < doc.childCount && position < range.to; i++) {
    const block = doc.child(i);
    visit(block, position);
    position += block.nodeSize;
  }
}

/** `range` にあるDecorationを、`next` に入れ替える */
export function replaceDecorations(
  decorations: DecorationSet,
  doc: Node,
  { from, to }: Range,
  next: Decoration[]
): DecorationSet {
  const old = decorations.find(from, to).filter((item) => item.from >= from && item.to <= to);
  return decorations.remove(old).add(doc, next);
}
