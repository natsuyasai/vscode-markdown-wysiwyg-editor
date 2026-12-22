import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import App from "@/App";
import {
  SAMPLE_HEADING_TEXT,
  SAMPLE_MARKDOWN,
  selectTheme,
  sendUpdate,
  toggleMode,
  waitForEditorReady,
} from "@/App.testUtils";

/**
 * 編集モード(MilkdownEditor)と読み取りモード(MarkdownViewer)の
 * 切り替えに関する統合テスト。
 */
const meta: Meta<typeof App> = {
  title: "Integration/App/ModeToggle",
  component: App,
  parameters: {
    layout: "fullscreen",
  },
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

export const ToggleEditAndReadonly: Story = {
  name: "編集 ⇄ 読み取りモードの切替",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // 編集モードのエディタが初期化されるのを待つ
    await waitForEditorReady(canvasElement);

    // 拡張機能からMarkdownを受信（debounceされるため後続のwaitForで反映を待つ）
    sendUpdate(SAMPLE_MARKDOWN);

    // 読み取りモードへ切替
    await toggleMode(canvasElement);

    // MarkdownViewer に見出しが描画される（本文中とアウトラインの両方に出現しうる）
    await waitFor(
      async () => {
        await expect(canvas.getAllByText(SAMPLE_HEADING_TEXT).length).toBeGreaterThan(0);
      },
      { timeout: 5000 }
    );

    // 編集用エディタ(contenteditable)は存在しない
    await expect(canvasElement.querySelector("[contenteditable]")).toBeNull();

    // 編集モードへ戻すとエディタが再表示される
    await toggleMode(canvasElement);
    await waitForEditorReady(canvasElement);
  },
};

const LONG_MARKDOWN = Array.from(
  { length: 8 },
  (_, section) =>
    `## 節${section + 1}\n\n` +
    Array.from({ length: 12 }, (_, line) => `節${section + 1}の本文${line + 1}`).join("\n\n")
).join("\n\n");

/** 画面に描画されている本文の見出しの、固定ツールバーの下端からの高さ */
function headingOffset(canvasElement: HTMLElement, text: string): number {
  const headings = canvasElement.querySelectorAll(".ProseMirror h2, .markdown-viewer h2");
  const heading = [...headings].find((element) => element.textContent === text);
  const header = canvasElement.querySelector("header") as HTMLElement;
  return heading
    ? heading.getBoundingClientRect().top - header.getBoundingClientRect().bottom
    : Number.NaN;
}

function scrollHeadingToTop(canvasElement: HTMLElement, text: string): void {
  window.scrollBy(0, headingOffset(canvasElement, text) - 10);
}

export const KeepsReadingPosition: Story = {
  name: "切り替えとテーマ変更で読んでいた位置を保つ",
  play: async ({ canvasElement }) => {
    await waitForEditorReady(canvasElement);
    sendUpdate(LONG_MARKDOWN);
    await waitFor(() => expect(headingOffset(canvasElement, "節5")).not.toBeNaN(), {
      timeout: 5000,
    });
    scrollHeadingToTop(canvasElement, "節5");

    const expectSamePosition = () =>
      waitFor(() => expect(Math.abs(headingOffset(canvasElement, "節5") - 10)).toBeLessThan(5), {
        timeout: 5000,
      });

    await toggleMode(canvasElement);
    await waitFor(() => expect(canvasElement.querySelector(".markdown-viewer")).not.toBeNull());
    await expectSamePosition();

    await toggleMode(canvasElement);
    await waitForEditorReady(canvasElement);
    await expectSamePosition();

    await selectTheme(canvasElement, "dark");
    await expectSamePosition();
    await selectTheme(canvasElement, "light");
    await expectSamePosition();
    window.scrollTo(0, 0);
  },
};

export const RestoresViewState: Story = {
  name: "閲覧モードとアウトラインの開閉を復元する",
  beforeEach: () => {
    localStorage.setItem("vscodeState", JSON.stringify({ readonly: true, outlineOpen: true }));
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    sendUpdate(SAMPLE_MARKDOWN);

    await waitFor(() => expect(canvasElement.querySelector(".markdown-viewer")).not.toBeNull());
    await expect(canvasElement.querySelector("[contenteditable]")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "アウトラインを閉じる" }));
    await expect(JSON.parse(localStorage.getItem("vscodeState") ?? "{}")).toEqual({
      readonly: true,
      outlineOpen: false,
    });
  },
};
