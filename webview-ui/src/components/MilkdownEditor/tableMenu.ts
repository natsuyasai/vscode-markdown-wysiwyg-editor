import type { CrepeConfig } from "@milkdown/crepe";
import { commandsCtx, editorViewCtx } from "@milkdown/kit/core";
import { clearTextInCurrentBlockCommand } from "@milkdown/kit/preset/commonmark";
import type { AnchorRect } from "../TableSizePicker";

type BuildMenu = NonNullable<
  NonNullable<NonNullable<CrepeConfig["featureConfigs"]>["block-edit"]>["buildMenu"]
>;

/**
 * 「/」メニューの「表」を、決まった大きさの表を入れる代わりに、大きさの選択画面を開くようにする
 *
 * 入力した「/」と絞り込みの文字を消してから、カーソルの位置を渡して開く。
 */
export function openPickerFromTableMenu(openPicker: (anchor: AnchorRect) => void): BuildMenu {
  return (builder) => {
    const table = builder.getGroup("advanced").group.items.find((item) => item.key === "table");
    if (!table) {
      return;
    }
    table.onRun = (ctx) => {
      ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key);
      const view = ctx.get(editorViewCtx);
      const { left, top, bottom } = view.coordsAtPos(view.state.selection.head);
      openPicker({ left, top, bottom });
    };
  };
}
