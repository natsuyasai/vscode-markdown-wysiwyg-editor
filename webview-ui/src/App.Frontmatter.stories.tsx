import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import App from "@/App";
import { sendInit, sendUpdateSettings, waitForEditorReady } from "@/App.testUtils";

/** 編集モードの本文の上に出る、フロントマターの領域の統合テスト */
const meta: Meta<typeof App> = {
  title: "Integration/App/Frontmatter",
  component: App,
  parameters: { layout: "fullscreen" },
};

export default meta;
type Story = StoryObj<typeof App>;

const DOCUMENT = `---
title: 設計メモ
tags: [設計, メモ]
author:
  name: 山田
---

# 見出し

本文の段落です。

- 項目
`;

async function showFrontmatter(canvasElement: HTMLElement, theme: "light" | "dark") {
  const canvas = within(canvasElement);
  sendUpdateSettings(theme, "");
  await waitForEditorReady(canvasElement);
  sendInit(DOCUMENT);
  const heading = await canvas.findByRole("heading", { name: "見出し" });
  const toggle = await canvas.findByRole("button", { name: "フロントマター（3項目）" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");

  await userEvent.click(toggle);
  // 本文の文字の左端に揃え、本文と重ならない
  const region = canvas.getByRole("region", { name: "フロントマター" }).getBoundingClientRect();
  const body = heading.getBoundingClientRect();
  await expect(region.left).toBe(body.left);
  await expect(region.right).toBe(body.right);
  await expect(region.bottom).toBeLessThan(body.top);
  // 領域の分だけ余分にスクロールしない
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
}

export const Light: Story = {
  name: "フロントマターの領域 - Light",
  play: async ({ canvasElement }) => showFrontmatter(canvasElement, "light"),
};

export const Dark: Story = {
  name: "フロントマターの領域 - Dark",
  play: async ({ canvasElement }) => showFrontmatter(canvasElement, "dark"),
};

export const EscapeInField: Story = {
  name: "入力欄のEscは入力を取り消すだけで、アウトラインを閉じない",
  play: async ({ canvasElement }) => {
    await showFrontmatter(canvasElement, "light");
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /アウトラインを(開く|表示)/ }));
    await expect(canvas.getByRole("navigation", { name: "アウトライン" })).toBeVisible();
    const title = canvas.getByRole("textbox", { name: "title の値" });
    await userEvent.type(title, "x{Escape}");
    await expect(title).toHaveValue("設計メモ");
    await expect(canvas.getByRole("navigation", { name: "アウトライン" })).toBeVisible();
  },
};
