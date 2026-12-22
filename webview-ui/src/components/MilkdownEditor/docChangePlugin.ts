import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { Plugin } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";

/**
 * 文書が変わるたびに、すぐに知らせるプラグイン。
 *
 * Milkdownのlistener（markdownUpdated）は、前回の通知時の文書と同じなら通知しない。
 * 外部更新の前と同じ内容を入力し直すと変更が失われるため、使わない。
 */
export function createDocChangePlugin(onDocChange: () => void): MilkdownPlugin {
  return $prose(
    () =>
      new Plugin({
        view: () => ({
          update: (view, previousState) => {
            if (view.state.doc !== previousState.doc) {
              onDocChange();
            }
          },
        }),
      })
  );
}
