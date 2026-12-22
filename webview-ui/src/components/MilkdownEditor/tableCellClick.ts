import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection, Plugin, PluginKey, type Transaction } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/utils";

const CELL_TYPES = ["table_cell", "table_header"];

function selectsWholeCellContent({ selection }: Transaction): boolean {
  if (!(selection instanceof NodeSelection)) {
    return false;
  }
  const node = selection.node as Node;
  return node.isTextblock && CELL_TYPES.includes(selection.$from.parent.type.name);
}

/**
 * セルをクリックしたとき、セルの中身全体ではなく、クリックした位置にカーソルを置く
 *
 * Crepeの表は、カーソルのないセルをクリックすると、少し遅れてセルの段落全体を選択する。
 * そのまま入力すると選択した段落が置き換わり、セルの内容が消えてしまう。
 * この選択をやめれば、ブラウザがクリックした位置に置いたカーソルがそのまま使われる。
 */
export const tableCellClickPlugin = $prose(
  () =>
    new Plugin({
      key: new PluginKey("TABLE_CELL_CLICK"),
      filterTransaction: (transaction) =>
        transaction.docChanged ||
        !transaction.selectionSet ||
        !selectsWholeCellContent(transaction),
    })
);
