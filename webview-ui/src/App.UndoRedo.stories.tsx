import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, spyOn, waitFor, within } from "storybook/test";
import App from "@/App";
import {
  appendTextToParagraph,
  sendHistoryUpdate,
  sendInit,
  waitForEditorReady,
} from "@/App.testUtils";

/**
 * 元に戻す・やり直しの統合テスト。
 * 拡張機能へのメッセージは、acquireVsCodeApi がない環境では console.log に出力される
 * （`webview-ui/src/utilities/vscode.ts` 参照）ため、それをスパイして確認する。
 */
const meta: Meta<typeof App> = {
  title: "Integration/App/UndoRedo",
  component: App,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div style={{ height: "100vh", width: "100vw" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof App>;

const ORIGINAL = "# タイトル\n\n本文\n";

function editMessages(calls: unknown[][]): unknown[] {
  return calls
    .map((call) => call[0] as { type?: string } | undefined)
    .filter((message) => ["update", "undo", "redo"].includes(message?.type ?? ""));
}

export const UndoThenKeepTyping: Story = {
  name: "入力直後のCtrl+Zは編集・元に戻す要求の順に送られ、続けて入力した文字も反映される",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const logSpy = spyOn(console, "log");

    try {
      await waitForEditorReady(canvasElement);
      sendInit(ORIGINAL);
      const paragraph = await canvas.findByText("本文");

      appendTextToParagraph(paragraph, "追記");
      // 実際のキー入力と同じく、入力とCtrl+Zを別のイベントにする（エディタは入力を次のタスクまでに取り込む）
      await new Promise((resolve) => setTimeout(resolve, 0));
      await fireEvent.keyDown(paragraph, { key: "z", code: "KeyZ", ctrlKey: true });

      // エディタ内では戻さず、未反映の編集を先に送ってから元に戻す要求を送る
      await expect(paragraph).toHaveTextContent("本文追記");
      await expect(editMessages(logSpy.mock.calls)).toEqual([
        { type: "update", payload: "# タイトル\n\n本文追記\n" },
        { type: "undo" },
      ]);

      // VS Codeが文書を元に戻した結果が届く
      logSpy.mockClear();
      sendHistoryUpdate(ORIGINAL, "undo");
      await expect(canvas.getByText("本文")).toBeInTheDocument();
      await expect(document.activeElement).toBe(canvasElement.querySelector(".ProseMirror"));

      // クリックし直さずに入力を続ける。元に戻した内容を編集として送り返さない
      document.execCommand("insertText", false, "続き");
      await waitFor(
        async () => {
          await expect(editMessages(logSpy.mock.calls)).toEqual([
            { type: "update", payload: "# タイトル\n\n本文続き\n" },
          ]);
        },
        { timeout: 5000 }
      );
    } finally {
      logSpy.mockRestore();
    }
  },
};
