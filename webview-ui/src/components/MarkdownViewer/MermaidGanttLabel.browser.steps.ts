import { render } from "@testing-library/react";
import { After, Given, Then } from "quickpickle";
import type { DocString, QuickPickleWorldInterface } from "quickpickle";
import { createElement } from "react";
import { expect } from "vitest";
import { MarkdownViewer } from "@/components/MarkdownViewer";
import { MilkdownEditor } from "@/components/MilkdownEditor";
import type { ThemeKind } from "@/constants/themeColors";

const ASSERTION_TIMEOUT_MS = 5_000;
const TEXT_CONTRAST = 4.5;
const OUTSIDE_LABELS = ".taskTextOutsideLeft, .taskTextOutsideRight";

interface GanttLabelData {
  ganttLabelHost?: HTMLElement;
}

function data(world: QuickPickleWorldInterface): GanttLabelData {
  return world.data as GanttLabelData;
}

function hostOf(world: QuickPickleWorldInterface): HTMLElement {
  const host = data(world).ganttLabelHost;
  if (!host) {
    throw new Error("先にガントチャートを表示してください");
  }
  return host;
}

/** `rgb()`・`rgba()`形式の色を、赤・緑・青・不透明度に分ける */
function parseColor(color: string): number[] {
  const [r, g, b, alpha = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
  return [r, g, b, alpha];
}

function luminance(color: string): number {
  const [r, g, b] = parseColor(color).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

/** 図の後ろに見える、最も手前の不透明な背景色 */
function backgroundBehind(element: Element): string {
  for (let outer: Element | null = element; outer; outer = outer.parentElement) {
    const { backgroundColor } = getComputedStyle(outer);
    if (parseColor(backgroundColor)[3] === 1) return backgroundColor;
  }
  throw new Error("背景色が見つかりません");
}

After((world: QuickPickleWorldInterface) => {
  // アンマウントは共通のAfterが行う
  data(world).ganttLabelHost?.remove();
  return Promise.resolve();
});

Given(
  "{word}テーマの{word}にガントチャートを表示している:",
  async (world: QuickPickleWorldInterface, theme: string, screen: string, code: DocString) => {
    const component = { 閲覧画面: MarkdownViewer, 編集画面: MilkdownEditor }[screen];
    if (!component) {
      throw new Error(`画面「${screen}」はありません`);
    }
    const host = document.createElement("div");
    host.style.width = "900px";
    document.body.appendChild(host);
    data(world).ganttLabelHost = host;
    render(
      createElement(component, {
        value: `\`\`\`mermaid\n${code.toString()}\n\`\`\``,
        theme: theme as ThemeKind,
        onChange: () => {},
      }),
      { container: host }
    );
    await expect
      .poll(() => host.querySelector('svg[id^="mermaid"] .task'), { timeout: ASSERTION_TIMEOUT_MS })
      .not.toBeNull();
  }
);

Then(
  "ガントチャートの{int}件の作業名が枠の外に描かれる",
  (world: QuickPickleWorldInterface, count: number) => {
    expect(hostOf(world).querySelectorAll(OUTSIDE_LABELS)).toHaveLength(count);
  }
);

Then("枠の外の作業名はすべて枠に重ならない", (world: QuickPickleWorldInterface) => {
  const host = hostOf(world);
  const overlapped = [...host.querySelectorAll(OUTSIDE_LABELS)].filter((label) => {
    const bar = host.querySelector(`[id="${label.id.replace(/-text$/, "")}"]`);
    if (!bar) {
      throw new Error(`作業名「${label.textContent}」の枠がありません`);
    }
    const [text, frame] = [label.getBoundingClientRect(), bar.getBoundingClientRect()];
    return text.left < frame.right && text.right > frame.left;
  });
  expect(overlapped.map((label) => label.id)).toEqual([]);
});

Then("枠の外の作業名はすべて背景の上で読める", (world: QuickPickleWorldInterface) => {
  const unreadable = [...hostOf(world).querySelectorAll(OUTSIDE_LABELS)]
    .map((label) => ({
      name: label.textContent,
      contrast: contrast(getComputedStyle(label).fill, backgroundBehind(label)),
    }))
    .filter((label) => label.contrast < TEXT_CONTRAST);
  expect(unreadable).toEqual([]);
});

Then(
  "枠の中の作業名{string}は枠の色の上で読める",
  (world: QuickPickleWorldInterface, name: string) => {
    const label = [...hostOf(world).querySelectorAll(".taskText")].find(
      (text) => text.textContent?.trim() === name
    );
    const bar = hostOf(world).querySelector(".task");
    if (!label || !bar) {
      throw new Error(`枠の中に作業名「${name}」がありません`);
    }
    expect(
      contrast(getComputedStyle(label).fill, getComputedStyle(bar).fill)
    ).toBeGreaterThanOrEqual(TEXT_CONTRAST);
  }
);
