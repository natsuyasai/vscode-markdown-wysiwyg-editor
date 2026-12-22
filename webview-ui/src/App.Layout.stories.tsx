import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import App from "@/App";
import { sendInit, toggleMode, waitForEditorReady } from "@/App.testUtils";

/** 全体に適用するスタイルと、固定ツールバーを含むレイアウトの結合テスト */
const meta: Meta<typeof App> = {
  title: "Integration/App/Layout",
  component: App,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;
type Story = StoryObj<typeof App>;

export const BodyDoesNotPreserveTemplateWhitespace: Story = {
  name: "bodyは空白を保持せず、英単語の途中で折り返さない",
  play: async ({ canvasElement }) => {
    await waitForEditorReady(canvasElement);
    const style = getComputedStyle(canvasElement.ownerDocument.body);

    await expect(style.whiteSpace).toBe("normal");
    await expect(style.wordBreak).toBe("normal");
    await expect(style.overflowWrap).toBe("break-word");
  },
};

export const AnchorTargetIsNotHiddenByToolbar: Story = {
  name: "アンカーの移動先が固定ツールバーに隠れない",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitForEditorReady(canvasElement);
    await toggleMode(canvasElement);

    const filler = "本文の段落です。\n\n".repeat(40);
    sendInit(`[移動](#target)\n\n${filler}## target\n\n${filler}`);

    const link = await canvas.findByRole("link", { name: "移動" });
    await userEvent.click(link);

    const header = canvasElement.querySelector("header");
    const heading = canvasElement.querySelector("#target");
    await waitFor(
      async () => {
        const toolbarBottom = header?.getBoundingClientRect().bottom ?? 0;
        const headingTop = heading?.getBoundingClientRect().top ?? -1;
        await expect(Math.abs(headingTop - toolbarBottom)).toBeLessThan(2);
      },
      { timeout: 5000 }
    );
  },
};
