import type { Node } from "@milkdown/kit/prose/model";
import type { EditorState, Transaction } from "@milkdown/kit/prose/state";

const REPLACEABLE_TYPES = ["paragraph", "heading"];

/**
 * カーソルのある場所にブロックを入れる。戻り値の `position` は、入れたブロックの開始位置
 *
 * 空の段落はブロックに置き換える。それ以外は、カーソルのあるブロックの直後に入れる。
 * 表・リスト・コードブロックなどの中では、構造を壊さないよう、その全体の直後に入れる
 * （引用はほかのブロックを含められるため、引用の中に入れる）。
 */
export function insertBlock(
  state: EditorState,
  inserted: Node
): { tr: Transaction; position: number } {
  const { $head } = state.selection;
  let depth = 0;
  while (depth < $head.depth && $head.node(depth + 1).type.name === "blockquote") {
    depth++;
  }

  const { tr } = state;
  if ($head.depth === depth) {
    // 画像や区切り線などを、ブロックごと選択している
    return { tr: tr.insert($head.pos, inserted), position: $head.pos };
  }
  const block = $head.node(depth + 1);
  if (REPLACEABLE_TYPES.includes(block.type.name) && block.content.size === 0) {
    const position = $head.before(depth + 1);
    return { tr: tr.replaceWith(position, position + block.nodeSize, inserted), position };
  }
  const position = $head.after(depth + 1);
  return { tr: tr.insert(position, inserted), position };
}
