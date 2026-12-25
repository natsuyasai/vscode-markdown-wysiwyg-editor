import type { Crepe } from "@milkdown/crepe";
import { act } from "@testing-library/react";
import { After, Then, When } from "quickpickle";
import type { DocString, QuickPickleWorldInterface } from "quickpickle";
import { expect, vi } from "vitest";
import { configureHtml } from "@/components/MilkdownEditor/configureHtml";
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

async function open(world: QuickPickleWorldInterface, html: DocString): Promise<void> {
  const crepe = await createCrepeForTest((editor) => configureHtml(editor, () => ""));
  data(world).htmlBlockCrepe = crepe;
  data(world).htmlBlockSource = html.toString();
  await act(async () => {
    load(crepe, html.toString());
    await Promise.resolve();
  });
}

function editorDom(world: QuickPickleWorldInterface): HTMLElement {
  const crepe = data(world).htmlBlockCrepe;
  if (!crepe) {
    throw new Error("先に編集画面で開いてください");
  }
  return viewOf(crepe).dom;
}

When("編集画面で次のHTMLブロックを開く:", open);
When("編集画面で次の文中のHTMLを開く:", open);

Then(
  "編集画面の文書にスクリプトとして実行される要素や属性が含まれない",
  (world: QuickPickleWorldInterface) => {
    expect(findExecutableMarkup(editorDom(world))).toEqual([]);
    expect(editorDom(world).querySelector("svg")).toBeNull();
  }
);

Then(
  "編集画面の文書に{string}の要素がある",
  (world: QuickPickleWorldInterface, selector: string) => {
    expect(
      editorDom(world).querySelector(`${selector}:not(.ProseMirror-separator)`)
    ).not.toBeNull();
  }
);

Then(
  "編集画面の文書に{string}という文字が表示される",
  (world: QuickPickleWorldInterface, text: string) => {
    expect(editorDom(world).textContent).toContain(text);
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
