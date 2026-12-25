import type {} from "@vitest/browser-playwright";
import { type DataTable, Then, When } from "quickpickle";
import { expect, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

const WAIT = { timeout: 2_500 };

const selectAll = <T extends Element>(selector: string) => [
  ...document.querySelectorAll<T>(`.ProseMirror ${selector}`),
];

/** 見えているタグ。隠れているものは含めない */
const visibleTags = () =>
  selectAll<HTMLElement>("[data-html-inline]")
    .filter((tag) => tag.offsetWidth > 0)
    .map((tag) => tag.innerText);

function paragraph(text: string): HTMLElement {
  const found = selectAll<HTMLElement>("p").find(
    (element) => element.innerText.replaceAll(/<[^>]*>/g, "").trim() === text
  );
  if (!found) {
    throw new Error(`段落 "${text}" がありません`);
  }
  return found;
}

/** 文字だけを囲む範囲の位置 */
function rectOf(text: string): DOMRect {
  const walker = document.createTreeWalker(
    document.querySelector(".ProseMirror") ?? document.body,
    NodeFilter.SHOW_TEXT
  );
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const start = node.textContent?.indexOf(text) ?? -1;
    if (start >= 0) {
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + text.length);
      return range.getBoundingClientRect();
    }
  }
  throw new Error(`"${text}" が編集領域にありません`);
}

When("文中のHTMLの文字{string}をクリックする", async (_world: unknown, text: string) => {
  await userEvent.click(page.getByText(text, { exact: true }));
});

When("HTMLの編集中に段落{string}の先頭にカーソルを置く", async (_world: unknown, text: string) => {
  await vi.waitFor(() => paragraph(text), WAIT);
  await userEvent.click(paragraph(text));
  await userEvent.keyboard("{Home}");
});

When(
  "HTMLの編集中に{string}と、間を空けて1つずつ入力する",
  async (_world: unknown, keys: string) => {
    for (const key of keys.match(/\{[^}]*>\}.*?\{\/[^}]*\}|\{[^}]*\}|[^{]/g) ?? []) {
      await userEvent.keyboard(key);
      // カーソルの移動は、キー入力とは別のタイミングでエディタに伝わる
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  }
);

When("見えているHTMLのタグ{string}をクリックする", async (_world: unknown, text: string) => {
  await expect.poll(visibleTags, WAIT).toContain(text);
  const tag = selectAll<HTMLElement>("[data-html-inline]").find(
    (element) => element.offsetWidth > 0 && element.innerText === text
  );
  await userEvent.click(tag ?? document.body);
});

When(
  "編集領域のコードブロックにフォーカスして{string}と入力する",
  async (_world: unknown, text: string) => {
    await vi.waitFor(() => expect(selectAll(".cm-line")).not.toHaveLength(0), WAIT);
    await userEvent.click(selectAll(".cm-line")[0]);
    await userEvent.keyboard(text);
    expect(selectAll(".cm-line")[0].textContent).toContain(text);
  }
);

Then("文中のHTMLとして次の要素が描画されている:", async (_world: unknown, table: DataTable) => {
  const expected = table.hashes().map((row) => ({ tag: row["要素"], text: row["文字"] }));
  await expect
    .poll(
      () =>
        expected.map(({ tag }) => ({
          tag,
          text: selectAll(`${tag}:not([data-type] *, [data-type], .ProseMirror-widget)`)
            .map((element) => element.textContent)
            .find((text) => text !== ""),
        })),
      WAIT
    )
    .toEqual(expected);
});

Then("見えているHTMLのタグはない", async () => {
  await expect.poll(visibleTags, WAIT).toEqual([]);
});

Then("見えているHTMLのタグは{string}である", async (_world: unknown, tags: string) => {
  await expect.poll(visibleTags, WAIT).toEqual(tags.split(","));
});

Then(
  "表のセルの{string}は{string}より上に表示される",
  (_world: unknown, upper: string, lower: string) => {
    expect(rectOf(upper).bottom).toBeLessThanOrEqual(rectOf(lower).top + 1);
  }
);

Then("編集領域で選択されている文字は{string}である", async (_world: unknown, text: string) => {
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(getSelection()?.toString()).toBe(text);
});

Then("文中のHTMLの画像は{string}である", async (_world: unknown, sources: string) => {
  await expect
    .poll(() => selectAll("[data-type=html] img").map((image) => image.getAttribute("src")), WAIT)
    .toEqual(sources.split(","));
});

Then("編集領域にHTMLのノードはない", () => {
  expect(selectAll("[data-type=html]")).toHaveLength(0);
});

When("IMEで{string}を変換中にする", async (_world: unknown, text: string) => {
  await cdp().send("Input.imeSetComposition", {
    text,
    selectionStart: text.length,
    selectionEnd: text.length,
  });
});

When("IMEの変換を{string}で確定する", async (_world: unknown, text: string) => {
  await cdp().send("Input.insertText", { text });
  await new Promise((resolve) => setTimeout(resolve, 100));
});
