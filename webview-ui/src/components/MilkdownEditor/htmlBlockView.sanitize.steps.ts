import type { Crepe } from "@milkdown/crepe";
import { act } from "@testing-library/react";
import { After, Then, When } from "quickpickle";
import type { DocString, QuickPickleWorldInterface } from "quickpickle";
import { expect, vi } from "vitest";
import { createHtmlBlockPlugin } from "@/components/MilkdownEditor/htmlBlockView";
import { createCrepeForTest, load, viewOf } from "@/test/crepeForTest";
import { findExecutableMarkup } from "@/test/gherkin/findExecutableMarkup";

interface HtmlBlockData {
  htmlBlockCrepe?: Crepe;
  htmlBlockSource?: string;
}

function data(world: QuickPickleWorldInterface): HtmlBlockData {
  return world.data as HtmlBlockData;
}

function htmlBlock(world: QuickPickleWorldInterface): Element {
  const crepe = data(world).htmlBlockCrepe;
  const block = crepe && viewOf(crepe).dom.querySelector("[data-type='html'] > :first-child");
  if (!block) {
    throw new Error("HTMLブロックが表示されていません");
  }
  return block;
}

After(async (world: QuickPickleWorldInterface) => {
  const crepe = data(world).htmlBlockCrepe;
  if (crepe) {
    await act(() => crepe.destroy());
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  }
});

When(
  "編集画面で次のHTMLブロックを開く:",
  async (world: QuickPickleWorldInterface, html: DocString) => {
    const crepe = await createCrepeForTest((editor) => editor.use(createHtmlBlockPlugin(() => "")));
    data(world).htmlBlockCrepe = crepe;
    data(world).htmlBlockSource = html.toString();
    await act(async () => {
      load(crepe, html.toString());
      await Promise.resolve();
    });
  }
);

Then(
  "編集画面のHTMLブロックにスクリプトとして実行される要素や属性が含まれない",
  (world: QuickPickleWorldInterface) => {
    expect(findExecutableMarkup(htmlBlock(world))).toEqual([]);
    expect(htmlBlock(world).querySelector("form, button, svg")).toBeNull();
  }
);

Then(
  "編集画面のHTMLブロックの描画結果に{string}が表示される",
  (world: QuickPickleWorldInterface, text: string) => {
    expect(htmlBlock(world)).toHaveAttribute("data-html-preview");
    expect(htmlBlock(world).textContent).toContain(text);
  }
);

Then(
  "編集画面のHTMLブロックは描画されず、書かれたままの文字列で表示される",
  (world: QuickPickleWorldInterface) => {
    expect(htmlBlock(world).children).toHaveLength(0);
    expect(htmlBlock(world).textContent).toBe(data(world).htmlBlockSource);
  }
);
