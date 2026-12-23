import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, spyOn, userEvent, waitFor, within } from "storybook/test";
import App from "@/App";
import {
  appendTextToParagraph,
  selectTheme,
  sendHistoryUpdate,
  sendInit,
  toggleMode,
  waitForEditorReady,
} from "@/App.testUtils";
import { EXTENSION_UPDATE_DEBOUNCE_MS } from "@/hooks/useExtensionMessages";

/** 表の挿入の統合テスト。拡張機能へのメッセージは console.log をスパイして確認する */
const meta: Meta<typeof App> = {
  title: "Integration/App/InsertTable",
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

const ORIGINAL = "# タイトル\n\n本文\n\n続き\n";
const TYPED = "# タイトル\n\n本文追記\n\n続き\n";
const TABLE_2X2 = "|    |    |\n| :- | :- |\n|    |    |\n";

function editMessages(calls: unknown[][]): unknown[] {
  return calls
    .map((call) => call[0] as { type?: string } | undefined)
    .filter((message) => ["update", "undo", "redo"].includes(message?.type ?? ""));
}

function getInsertButton(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole("button", { name: "表を挿入" });
}

export const InsertFromToolbar: Story = {
  name: "ツールバーから挿入すると、最後のカーソル位置に入り、1回で元に戻せる",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const logSpy = spyOn(console, "log");

    try {
      await waitForEditorReady(canvasElement);
      sendInit(ORIGINAL);
      const paragraph = await canvas.findByText("本文");
      appendTextToParagraph(paragraph, "追記");
      await new Promise((resolve) => setTimeout(resolve, 0));

      await userEvent.click(getInsertButton(canvasElement));
      await userEvent.keyboard("{ArrowUp}{ArrowLeft}{Enter}");
      await expect(canvas.queryByRole("dialog")).toBeNull();
      await expect(canvasElement.querySelector(".ProseMirror")).toHaveFocus();
      await expect(
        canvasElement.querySelector("th")?.contains(getSelection()?.anchorNode ?? null)
      ).toBe(true);

      // 直前の入力と表の挿入は、別々の編集として送る（元に戻すと表だけが消える）
      await fireEvent.keyDown(canvasElement.querySelector(".ProseMirror") ?? canvasElement, {
        key: "z",
        code: "KeyZ",
        ctrlKey: true,
      });
      await expect(editMessages(logSpy.mock.calls)).toEqual([
        { type: "update", payload: TYPED },
        { type: "update", payload: `# タイトル\n\n本文追記\n\n${TABLE_2X2}\n続き\n` },
        { type: "undo" },
      ]);
      sendHistoryUpdate(TYPED, "undo");
      await waitFor(() => expect(canvasElement.querySelector("table")).toBeNull());
      await expect(canvas.getByText("本文追記")).toBeInTheDocument();
    } finally {
      logSpy.mockRestore();
    }
  },
};

export const InsertIntoEmptyDocument: Story = {
  name: "何もない文書でも、本文に触れずに挿入できる",
  play: async ({ canvasElement }) => {
    const logSpy = spyOn(console, "log");
    try {
      await waitForEditorReady(canvasElement);
      sendInit("");
      // 空の文書は表示に変化がないため、内容を取り込むまでの時間だけ待つ
      await new Promise((resolve) => setTimeout(resolve, EXTENSION_UPDATE_DEBOUNCE_MS + 50));
      await userEvent.click(getInsertButton(canvasElement));
      await userEvent.keyboard("{ArrowUp}{ArrowLeft}{Enter}");
      await waitFor(
        async () => {
          await expect(editMessages(logSpy.mock.calls)).toEqual([
            { type: "update", payload: TABLE_2X2 },
          ]);
        },
        { timeout: 5000 }
      );
    } finally {
      logSpy.mockRestore();
    }
  },
};

export const CancelAndThemeChange: Story = {
  name: "取り消すと編集に戻り、テーマの変更後も最後のカーソル位置に挿入できる",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitForEditorReady(canvasElement);
    sendInit(ORIGINAL);
    appendTextToParagraph(await canvas.findByText("本文"), "追記");
    await canvas.findByText("本文追記");

    await userEvent.click(getInsertButton(canvasElement));
    await userEvent.keyboard("{Escape}");
    await expect(canvas.queryByRole("dialog")).toBeNull();
    const editor = canvasElement.querySelector(".ProseMirror");
    await expect(editor).toHaveFocus();
    await expect(canvasElement.querySelector("table")).toBeNull();

    await selectTheme(canvasElement, "dark");
    await waitFor(async () => {
      const recreated = canvasElement.querySelector(".ProseMirror");
      await expect(recreated).not.toBeNull();
      await expect(recreated).not.toBe(editor);
      await expect(recreated).toHaveTextContent("本文追記");
    });
    await userEvent.click(getInsertButton(canvasElement));
    await userEvent.click(canvas.getByRole("gridcell", { name: "3行 × 4列" }));
    await waitFor(() => expect(canvasElement.querySelectorAll("th")).toHaveLength(4));
    const table = canvasElement.querySelector("table");
    const position = table?.compareDocumentPosition(canvas.getByText("本文追記"));
    await expect(position).toBe(Node.DOCUMENT_POSITION_PRECEDING);
    await expect(table?.compareDocumentPosition(canvas.getByText("続き"))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
  },
};

export const KeepsCaretAcrossReadonly: Story = {
  name: "閲覧モードから戻った直後も、最後のカーソル位置に挿入できる",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitForEditorReady(canvasElement);
    sendInit(ORIGINAL);
    appendTextToParagraph(await canvas.findByText("本文"), "追記");
    await canvas.findByText("本文追記");

    await toggleMode(canvasElement);
    await waitFor(() => expect(canvasElement.querySelector(".ProseMirror")).toBeNull());
    await toggleMode(canvasElement);
    await waitForEditorReady(canvasElement);
    await canvas.findByText("本文追記");

    await userEvent.click(getInsertButton(canvasElement));
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(canvasElement.querySelector("table")).not.toBeNull());
    const table = canvasElement.querySelector("table");
    await expect(table?.compareDocumentPosition(canvas.getByText("本文追記"))).toBe(
      Node.DOCUMENT_POSITION_PRECEDING
    );
    await expect(table?.compareDocumentPosition(canvas.getByText("続き"))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
  },
};

export const ScrollsToInsertedTable: Story = {
  name: "画面の外のカーソル位置に挿入すると、挿入した表がツールバーに隠れずに見える",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitForEditorReady(canvasElement);
    const paragraphs = Array.from({ length: 80 }, (_, index) => `段落${String(index + 1)}`);
    sendInit(`${paragraphs.join("\n\n")}\n`);
    appendTextToParagraph(await canvas.findByText("段落20"), "追記");
    window.scrollTo(0, document.documentElement.scrollHeight);

    await userEvent.click(getInsertButton(canvasElement));
    await userEvent.keyboard("{Enter}");
    await waitFor(async () => {
      const header = canvasElement.querySelector("header")?.getBoundingClientRect();
      const cell = canvasElement.querySelector("th")?.getBoundingClientRect();
      // 表の罫線の幅の半分（0.5px）だけ、セルの枠は行の外に出る
      await expect(cell?.top).toBeGreaterThan((header?.bottom ?? Infinity) - 1);
      await expect(cell?.bottom).toBeLessThanOrEqual(window.innerHeight);
    });
  },
};

export const DisabledInReadonly: Story = {
  name: "閲覧モードではボタンが無効になる",
  play: async ({ canvasElement }) => {
    await waitForEditorReady(canvasElement);
    await expect(getInsertButton(canvasElement)).toBeEnabled();
    await toggleMode(canvasElement);
    await expect(getInsertButton(canvasElement)).toBeDisabled();
    await toggleMode(canvasElement);
    await expect(getInsertButton(canvasElement)).toBeEnabled();
  },
};
