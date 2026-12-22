import type { Message } from "@message/messageTypeToWebview";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, waitFor } from "storybook/test";
import App from "@/App";
import { sendUpdate, sendUpdateTheme, toggleMode, waitForEditorReady } from "@/App.testUtils";

/**
 * 見出しへの移動（拡張機能からの要求・本文のアンカー）と、読んでいた位置の復元の統合テスト。
 */
const meta: Meta<typeof App> = {
  title: "Integration/App/Navigation",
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

const section = (title: string) =>
  `## ${title}\n\n` +
  Array.from({ length: 12 }, (_, line) => `${title}の本文${line + 1}`).join("\n\n");

const LONG_MARKDOWN = Array.from({ length: 8 }, (_, index) => section(`節${index + 1}`)).join(
  "\n\n"
);

/** 同じ見出しが2つある文書。先頭のリンクは2つ目を指す */
const DUPLICATE_MARKDOWN = [
  "[2つ目へ](#見出し1-1)",
  section("見出し1"),
  section("中間"),
  section("見出し1"),
  section("末尾"),
].join("\n\n");

function reveal(anchor: string): void {
  const message: Message = { type: "revealAnchor", payload: { anchor } };
  window.dispatchEvent(new MessageEvent("message", { data: message }));
}

/** 本文の見出しの、固定ツールバーの下端からの高さ */
function headingOffset(canvasElement: HTMLElement, text: string, nth = 0): number {
  const headings = canvasElement.querySelectorAll(".ProseMirror h2, .markdown-viewer h2");
  const heading = [...headings].filter((element) => element.textContent === text)[nth];
  const header = canvasElement.querySelector("header") as HTMLElement;
  return heading
    ? heading.getBoundingClientRect().top - header.getBoundingClientRect().bottom
    : Number.NaN;
}

/** 見出しが画面の上端に来て、そのまま留まることを確認する */
async function expectStaysAtTop(canvasElement: HTMLElement, text: string, nth = 0): Promise<void> {
  const atTop = () => expect(Math.abs(headingOffset(canvasElement, text, nth))).toBeLessThan(5);
  await waitFor(atTop, { timeout: 5000 });
  await new Promise((resolve) => setTimeout(resolve, 1000));
  await atTop();
}

async function open(canvasElement: HTMLElement, markdown: string, heading: string): Promise<void> {
  window.scrollTo(0, 0);
  await waitForEditorReady(canvasElement);
  sendUpdate(markdown);
  await waitFor(() => expect(headingOffset(canvasElement, heading)).not.toBeNaN(), {
    timeout: 5000,
  });
}

export const RevealRightAfterOpen: Story = {
  name: "開いた直後の見出し移動は、テーマの反映や保存した状態で打ち消されない",
  beforeEach: () => {
    localStorage.setItem("vscodeState", JSON.stringify({ readonly: false, outlineOpen: true }));
  },
  play: async ({ canvasElement }) => {
    window.scrollTo(0, 0);
    // 拡張機能が開いた直後に送る順（テーマ、本文、移動先）
    sendUpdateTheme("dark");
    sendUpdate(LONG_MARKDOWN);
    reveal("#節5");

    await expectStaysAtTop(canvasElement, "節5");
    window.scrollTo(0, 0);
  },
};

export const RevealRightAfterModeToggle: Story = {
  name: "切り替えの直後の見出し移動は、位置の復元より優先する",
  play: async ({ canvasElement }) => {
    await open(canvasElement, LONG_MARKDOWN, "節3");
    window.scrollBy(0, headingOffset(canvasElement, "節3"));

    await toggleMode(canvasElement);
    reveal("#節6");

    await expectStaysAtTop(canvasElement, "節6");
    window.scrollTo(0, 0);
  },
};

export const RevealDuringThemeChange: Story = {
  name: "テーマの変更中の見出し移動は、エディタの作り直し後も保たれる",
  play: async ({ canvasElement }) => {
    await open(canvasElement, LONG_MARKDOWN, "節3");
    window.scrollBy(0, headingOffset(canvasElement, "節3"));

    sendUpdateTheme("dark");
    await waitFor(() => expect(canvasElement.querySelector('[data-theme="dark"]')).not.toBeNull());
    reveal("#節6");

    await expectStaysAtTop(canvasElement, "節6");
    window.scrollTo(0, 0);
  },
};

export const AnchorToDuplicatedHeading: Story = {
  name: "本文のアンカーは、同じ見出しの2つ目へ移動する（編集モード）",
  play: async ({ canvasElement }) => {
    await open(canvasElement, DUPLICATE_MARKDOWN, "末尾");
    const link = await waitFor(async () => {
      const anchor = canvasElement.querySelector<HTMLElement>(".ProseMirror a");
      await expect(anchor).not.toBeNull();
      return anchor as HTMLElement;
    });

    await fireEvent.click(link, { ctrlKey: true, metaKey: true });

    await expectStaysAtTop(canvasElement, "見出し1", 1);
    window.scrollTo(0, 0);
  },
};

export const NoInnerScroll: Story = {
  name: "見出しへ移動しても、本文の開始位置はずれない",
  play: async ({ canvasElement }) => {
    await open(canvasElement, `# 先頭\n\n${LONG_MARKDOWN}`, "節8");
    const main = canvasElement.querySelector("main") as HTMLElement;
    const headings = canvasElement.querySelectorAll(".ProseMirror h2");

    headings[headings.length - 1].scrollIntoView();

    await expect(main.scrollTop).toBe(0);
    window.scrollTo(0, 0);
  },
};
