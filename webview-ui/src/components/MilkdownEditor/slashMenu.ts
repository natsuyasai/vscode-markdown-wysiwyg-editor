import type { CrepeConfig } from "@milkdown/crepe";
import { commandsCtx, editorViewCtx } from "@milkdown/kit/core";
import { clearTextInCurrentBlockCommand } from "@milkdown/kit/preset/commonmark";
import { flushPendingEdits } from "../../utilities/pendingEditsFlusher";
import type { AnchorRect } from "../TableSizePicker";
import { htmlMenuLabel } from "./editorLocale";
import { insertHtml } from "./insertHtml";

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

const HTML_ICON = `
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
    <path d="M7 16.6 2.8 12 7 7.4 5.6 6 0 12l5.6 6L7 16.6ZM17 16.6l4.2-4.6L17 7.4 18.4 6 24 12l-5.6 6-1.4-1.4ZM13.2 4h2l-4.4 16h-2l4.4-16Z"/>
  </svg>
`;

/** 「/」メニューに「HTML」を加える。入力した「/」と絞り込みの文字を消してから、HTMLブロックを入れる */
export const addHtmlMenuItem: BuildMenu = (builder) => {
  builder.getGroup("advanced").addItem("html", {
    label: htmlMenuLabel,
    icon: HTML_ICON,
    onRun: (ctx) => {
      ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key);
      // 直前の入力とHTMLの挿入を、別々に元に戻せるようにする
      flushPendingEdits();
      insertHtml(ctx);
    },
  });
};

/** メニューの変更を、順に適用する */
export function combineMenus(...changes: BuildMenu[]): BuildMenu {
  return (builder) => {
    for (const change of changes) {
      change(builder);
    }
  };
}
