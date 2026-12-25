import { type DataTable, Then, When } from "quickpickle";
import type { QuickPickleWorldInterface } from "quickpickle";
import { expect } from "vitest";
import { userEvent } from "vitest/browser";

// quickpickleのstepタイムアウトより短くし、失敗時にアサーションの内容が出るようにする
const WAIT = { timeout: 2_500 };

function find<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(`.ProseMirror ${selector}`);
  if (!element) {
    throw new Error(`編集領域に ${selector} がありません`);
  }
  return element;
}

const previewText = () =>
  document.querySelector(".ProseMirror [data-html-preview]")?.textContent ?? "";

Then("HTMLブロックの描画結果に{string}が表示される", async (_world: unknown, text: string) => {
  await expect.poll(previewText, WAIT).toContain(text);
});

Then("HTMLブロックの画像の参照先は{string}になる", async (_world: unknown, expected: string) => {
  await expect
    .poll(() => document.querySelector("[data-html-preview] img")?.getAttribute("src"), WAIT)
    .toBe(expected);
});

Then("HTMLの名札は次の順に並んでいる:", async (_world: unknown, table: DataTable) => {
  await expect
    .poll(
      () =>
        [...document.querySelectorAll<HTMLElement>(".ProseMirror [data-html-fragment]")].map(
          (label) => label.innerText
        ),
      WAIT
    )
    .toEqual(table.hashes().map((row) => row.text));
});

When(
  "HTMLブロックの折りたたみの見出し{string}をクリックする",
  async (_world: unknown, text: string) => {
    await expect.poll(previewText, WAIT).toContain(text);
    await userEvent.click(find("summary"));
  }
);

When(
  "HTMLブロックの折りたたみの見出しで{string}を入力する",
  async (_world: unknown, keys: string) => {
    find<HTMLElement>("summary").focus();
    await userEvent.keyboard(keys);
  }
);

Then("HTMLブロックの折りたたみは開いている", async () => {
  await expect.poll(() => find<HTMLDetailsElement>("details").open, WAIT).toBe(true);
});

Then("HTMLブロックの折りたたみは閉じている", async () => {
  await expect.poll(() => find<HTMLDetailsElement>("details").open, WAIT).toBe(false);
});

Then("HTMLブロックの操作による変更通知は届かない", async (world: QuickPickleWorldInterface) => {
  // 変更の通知は、編集が止まってから200ms後に届く
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect((world.data as { changes: string[] }).changes).toEqual([]);
});

Then(
  "HTMLブロックの{string}は、段落{string}より下に表示される",
  async (_world: unknown, text: string, paragraph: string) => {
    await expect.poll(previewText, WAIT).toContain(text);
    const above = [...document.querySelectorAll(".ProseMirror p")].find(
      (element) => element.textContent === paragraph
    );
    const content = find("[data-html-preview] > *").getBoundingClientRect();
    expect(content.top).toBeGreaterThanOrEqual(above?.getBoundingClientRect().bottom ?? Infinity);
  }
);
