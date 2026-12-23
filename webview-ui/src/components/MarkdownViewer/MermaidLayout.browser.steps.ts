import { render } from "@testing-library/react";
import { After, Given, Then, When } from "quickpickle";
import type { DocString, QuickPickleWorldInterface } from "quickpickle";
import { createElement } from "react";
import { expect } from "vitest";
import { MarkdownViewer } from "@/components/MarkdownViewer";
import { MilkdownEditor } from "@/components/MilkdownEditor";

const ASSERTION_TIMEOUT_MS = 5_000;

interface MermaidLayoutData {
  mermaidLayoutHost?: HTMLElement;
  mermaidLayoutRerender?: (markdown: string) => void;
}

function data(world: QuickPickleWorldInterface): MermaidLayoutData {
  return world.data as MermaidLayoutData;
}

function hostOf(world: QuickPickleWorldInterface): HTMLElement {
  const host = data(world).mermaidLayoutHost;
  if (!host) {
    throw new Error("先に画面を表示してください");
  }
  return host;
}

function mermaidBlock(code: string): string {
  return `\`\`\`mermaid\n${code}\n\`\`\``;
}

const ignoreChange = () => {};

function show(
  world: QuickPickleWorldInterface,
  screen: string,
  width: number,
  markdown: string
): void {
  const component = { 閲覧画面: MarkdownViewer, 編集画面: MilkdownEditor }[screen];
  if (!component) {
    throw new Error(`画面「${screen}」はありません`);
  }
  const host = document.createElement("div");
  host.style.width = `${width}px`;
  document.body.appendChild(host);
  const element = (value: string) =>
    createElement(component, { value, theme: "light", onChange: ignoreChange });
  const { rerender } = render(element(markdown), { container: host });
  data(world).mermaidLayoutHost = host;
  data(world).mermaidLayoutRerender = (value) => rerender(element(value));
}

function measure(world: QuickPickleWorldInterface) {
  const svg = hostOf(world).querySelector<SVGSVGElement>('svg[id^="mermaid"]');
  const frame = svg?.parentElement;
  if (!svg || !frame) {
    throw new Error("Mermaidの図が表示されていません");
  }
  const style = getComputedStyle(frame);
  const innerWidth =
    frame.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  return { svg, frame, innerWidth, width: svg.getBoundingClientRect().width };
}

/** 描画と描き直しは非同期なので、条件を満たすまで待つ */
async function eventually(assertion: () => void): Promise<void> {
  await expect.poll(() => (assertion(), true), { timeout: ASSERTION_TIMEOUT_MS }).toBe(true);
}

After((world: QuickPickleWorldInterface) => {
  // アンマウントは共通のAfterが行う
  data(world).mermaidLayoutHost?.remove();
  return Promise.resolve();
});

Given(
  "幅{int}pxの{word}に次のMermaidの図を表示している:",
  async (world: QuickPickleWorldInterface, width: number, screen: string, code: DocString) => {
    show(world, screen, width, mermaidBlock(code.toString()));
    await eventually(() => measure(world));
  }
);

Given(
  "編集画面のリストの中に、幅{int}pxで次のMermaidの図を表示している:",
  async (world: QuickPickleWorldInterface, width: number, code: DocString) => {
    const block = mermaidBlock(code.toString()).replace(/^/gm, "  ");
    show(world, "編集画面", width, `- 項目\n\n${block}`);
    await eventually(() => measure(world));
  }
);

Given(
  "幅{int}pxの閲覧画面に構文エラーのあるMermaidの図を表示している",
  async (world: QuickPickleWorldInterface, width: number) => {
    show(world, "閲覧画面", width, mermaidBlock("flowchart LR\n  A[["));
    await eventually(() =>
      expect(hostOf(world).querySelector(".markdown-viewer-error")).not.toBeNull()
    );
  }
);

When(
  "Mermaidの図を表示している画面の幅を{int}pxに変える",
  (world: QuickPickleWorldInterface, width: number) => {
    hostOf(world).style.width = `${width}px`;
  }
);

When(
  "閲覧画面のMermaidの図が次の内容に直される:",
  (world: QuickPickleWorldInterface, code: DocString) => {
    data(world).mermaidLayoutRerender?.(mermaidBlock(code.toString()));
  }
);

Then("ガントチャートは表示幅いっぱいに描かれる", async (world: QuickPickleWorldInterface) => {
  await eventually(() => {
    const { svg, frame, innerWidth, width } = measure(world);
    expect(innerWidth).toBeGreaterThan(300);
    expect(Math.abs(width - innerWidth), `図${width}px / 枠${innerWidth}px`).toBeLessThanOrEqual(1);
    // 引き伸ばしではなく、その幅で描かれている
    expect(Math.abs(svg.viewBox.baseVal.width - innerWidth)).toBeLessThanOrEqual(1);
    expect(frame.scrollWidth).toBeLessThanOrEqual(frame.clientWidth);
  });
});

Then("ガントチャートの日付の目盛りは重ならない", async (world: QuickPickleWorldInterface) => {
  await eventually(() => {
    for (const axis of measure(world).svg.querySelectorAll(".grid")) {
      const labels = [...axis.querySelectorAll(".tick text")].map((label) =>
        label.getBoundingClientRect()
      );
      expect(labels.length).toBeGreaterThan(1);
      const overlapped = labels.filter((label, i) => i > 0 && label.left <= labels[i - 1].right);
      expect(overlapped.length, "重なった目盛りの数").toBe(0);
    }
  });
});

Then("Mermaidの図は枠の中だけで横スクロールできる", async (world: QuickPickleWorldInterface) => {
  await eventually(() => {
    const { frame } = measure(world);
    expect(frame.scrollWidth).toBeGreaterThan(frame.clientWidth);
    expect(getComputedStyle(frame).overflowX).toBe("auto");
    for (let outer = frame.parentElement; outer; outer = outer.parentElement) {
      if (outer === hostOf(world)) break;
      expect(outer.scrollWidth, outer.className).toBeLessThanOrEqual(outer.clientWidth);
    }
  });
});

Then("Mermaidの図は原寸で表示される", async (world: QuickPickleWorldInterface) => {
  await eventually(() => {
    const { svg, width } = measure(world);
    expect(width).toBeCloseTo(svg.viewBox.baseVal.width, 0);
  });
});

Then("Mermaidの図は枠に収まる", (world: QuickPickleWorldInterface) => {
  const { frame, width, innerWidth } = measure(world);
  expect(width).toBeLessThan(innerWidth);
  expect(frame.scrollWidth).toBeLessThanOrEqual(frame.clientWidth);
});

Then("Mermaidの図の幅は{int}pxである", async (world: QuickPickleWorldInterface, width: number) => {
  await eventually(() => expect(measure(world).width).toBe(width));
});

Then("Mermaidの描画エラーは表示されていない", (world: QuickPickleWorldInterface) => {
  expect(hostOf(world).querySelector(".markdown-viewer-error")).toBeNull();
});
