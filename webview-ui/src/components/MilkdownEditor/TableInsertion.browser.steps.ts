import type { UpdateMessage } from "@message/messageTypeToWebview";
import { render } from "@testing-library/react";
import { After, type DocString, Given, Then, When } from "quickpickle";
import type { QuickPickleWorldInterface } from "quickpickle";
import { createElement } from "react";
import { expect, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import App from "@/App";

const TIMEOUT_MS = 2_500;

interface TableInsertionWorld {
  /** VS Codeの文書の履歴。最後が現在の内容 */
  history: string[];
  opened: string;
}

function dataOf(world: QuickPickleWorldInterface): TableInsertionWorld {
  return world.data as TableInsertionWorld;
}

function sendDocument(payload: string, reason?: UpdateMessage["reason"]): void {
  window.dispatchEvent(new MessageEvent("message", { data: { type: "update", payload, reason } }));
}

function editor(): HTMLElement {
  const element = document.querySelector<HTMLElement>(".ProseMirror");
  if (!element) {
    throw new Error("編集領域が描画されていません");
  }
  return element;
}

function dialog() {
  return page.getByRole("dialog", { name: "挿入する表の大きさ" });
}

/** 文書を開く。拡張機能の代わりに、送られた編集を文書の履歴に積み、元に戻す要求で1つ前の内容を返す */
async function openDocument(world: QuickPickleWorldInterface, markdown: string): Promise<void> {
  const state = dataOf(world);
  state.opened = markdown;
  state.history = [markdown];
  // acquireVsCodeApi がない環境では、拡張機能へのメッセージは console.log に出力される
  vi.spyOn(console, "log").mockImplementation((message: { type?: string; payload?: string }) => {
    if (message.type === "update" && message.payload !== undefined) {
      state.history.push(message.payload);
    } else if (message.type === "undo" && state.history.length > 1) {
      state.history.pop();
      const previous = state.history.at(-1) ?? "";
      // 実際の拡張機能と同じく、要求とは別のタイミングで結果を返す
      setTimeout(() => sendDocument(previous, "undo"));
    }
  });
  render(createElement(App));
  await vi.waitFor(() => editor(), { timeout: TIMEOUT_MS });
  sendDocument(markdown);
  await vi.waitFor(() => expect(editor().textContent).not.toBe(""), { timeout: TIMEOUT_MS });
}

async function expectDocument(world: QuickPickleWorldInterface, expected: string): Promise<void> {
  await expect
    .poll(() => dataOf(world).history.at(-1), { timeout: TIMEOUT_MS })
    .toBe(`${expected}\n`);
}

After("@table-insertion", () => {
  vi.restoreAllMocks();
  return Promise.resolve();
});

const DOCUMENTS: Record<string, string> = {
  表: "| 甲 | 乙 |\n| -- | -- |\n| 丙 | 丁 |",
  コードブロック: "```js\nlet a;\nlet b;\n```",
  リスト: "- 項目\n  - 子項目\n- 次の項目",
};

Given(
  "表を挿入するため次の文書を開く:",
  async (world: QuickPickleWorldInterface, markdown: DocString) => {
    await openDocument(world, `${markdown.toString()}\n`);
  }
);

Given(
  "表の挿入の確認用に{string}の文書を開く",
  async (world: QuickPickleWorldInterface, kind: string) => {
    await openDocument(world, `${DOCUMENTS[kind]}\n`);
  }
);

When("文書の文字{string}の末尾をクリックする", async (_world: unknown, text: string) => {
  const find = () =>
    [...editor().querySelectorAll<HTMLElement>("p, .cm-line")].find(
      (element) => element.textContent === text
    );
  await vi.waitFor(() => expect(find()).toBeDefined(), { timeout: TIMEOUT_MS });
  await userEvent.click(find() ?? editor());
  // 表の部品は、クリックの後の描画のタイミングで選択を変える。それが済むまで待つ
  await new Promise((resolve) => setTimeout(resolve, 100));
  await userEvent.keyboard("{End}");
});

When("ツールバーの「表を挿入」を押す", async () => {
  await userEvent.click(page.getByRole("button", { name: "表を挿入" }));
  await expect.element(dialog(), { timeout: TIMEOUT_MS }).toBeVisible();
});

When("大きさのマス目で{string}をクリックする", async (_world: unknown, name: string) => {
  await userEvent.click(page.getByRole("gridcell", { name, exact: true }));
});

When(
  "表の行数に{string}、列数に{string}を入力して「挿入」を押す",
  async (_world: unknown, rows: string, columns: string) => {
    await userEvent.fill(page.getByRole("spinbutton", { name: "行" }), rows);
    await userEvent.fill(page.getByRole("spinbutton", { name: "列" }), columns);
    await userEvent.click(page.getByRole("button", { name: "挿入", exact: true }));
  }
);

When("表の挿入画面かエディタで{string}とキー入力する", async (_world: unknown, keys: string) => {
  await userEvent.keyboard(keys);
});

function slashMenu(): HTMLElement | null {
  return document.querySelector('.milkdown-slash-menu[data-show="true"]');
}

function menuLabels(root: Element | null | undefined): (string | undefined)[] {
  return [...(root?.querySelectorAll(".menu-group li") ?? [])].map((item) =>
    item.textContent?.trim()
  );
}

When(
  "スラッシュメニューに{string}だけが表示されるのを待つ",
  async (_world: unknown, label: string) => {
    await expect.poll(() => menuLabels(slashMenu()), { timeout: TIMEOUT_MS }).toEqual([label]);
  }
);

When(
  "段落{string}の左の「＋」を押して、メニューの「表」をクリックする",
  async (_world: unknown, text: string) => {
    const handle = () =>
      document.querySelector('.milkdown-block-handle[data-show="true"] .operation-item');
    await userEvent.hover(page.getByText(text, { exact: true }));
    await vi.waitFor(() => expect(handle()).not.toBeNull(), { timeout: TIMEOUT_MS });
    // 段落の左の余白に収まっていないと、画面の外に出たり本文に重なったりする
    await vi.waitFor(
      () => {
        const rect = document.querySelector(".milkdown-block-handle")?.getBoundingClientRect();
        const textLeft = page
          .getByText(text, { exact: true })
          .element()
          .getBoundingClientRect().left;
        expect(rect?.left).toBeGreaterThanOrEqual(0);
        expect(rect?.right).toBeLessThanOrEqual(textLeft);
      },
      { timeout: TIMEOUT_MS }
    );
    await userEvent.click(handle() ?? editor());
    const table = () =>
      [...(slashMenu()?.querySelectorAll(".menu-group li") ?? [])].find(
        (item) => item.textContent?.trim() === "表"
      );
    await vi.waitFor(() => expect(table()).toBeDefined(), { timeout: TIMEOUT_MS });
    await userEvent.click(table() ?? editor());
  }
);

When("編集領域の何もない場所をクリックする", async () => {
  const target = document.querySelector("main") ?? editor();
  const { width, height } = target.getBoundingClientRect();
  await userEvent.click(target, { position: { x: width - 5, y: height - 5 } });
});

Then("表の大きさの選択画面は閉じている", async () => {
  await expect.element(dialog(), { timeout: TIMEOUT_MS }).not.toBeInTheDocument();
});

Then("表の大きさの選択画面がカーソルの近くに開いている", async () => {
  await expect.element(dialog(), { timeout: TIMEOUT_MS }).toBeVisible();
  // 入力した「/」が消えて、カーソルのある段落は空になっている
  const paragraph = [...editor().querySelectorAll("p")].find((p) => p.textContent === "");
  expect(editor().textContent).not.toContain("/");
  expect(paragraph).toBeDefined();
  const line = paragraph?.getBoundingClientRect();
  const picker = dialog().element().getBoundingClientRect();
  expect(Math.abs(picker.left - (line?.left ?? 0))).toBeLessThan(20);
  const gap = Math.max(picker.top - (line?.bottom ?? 0), (line?.top ?? 0) - picker.bottom);
  expect(gap).toBeLessThan(20);
});

Then("カーソルは表の先頭のセルにある", async () => {
  await vi.waitFor(
    () => {
      expect(document.activeElement).toBe(editor());
      const cell = editor().querySelector("th");
      expect(cell?.contains(getSelection()?.anchorNode ?? null)).toBe(true);
    },
    { timeout: TIMEOUT_MS }
  );
});

Then(
  "表の挿入後の文書は次のとおりになる:",
  async (world: QuickPickleWorldInterface, expected: DocString) => {
    await expectDocument(world, expected.toString());
  }
);

Then(
  "表の挿入後の文書には{string}が含まれる",
  async (world: QuickPickleWorldInterface, text: string) => {
    await expect.poll(() => dataOf(world).history.at(-1), { timeout: TIMEOUT_MS }).toContain(text);
  }
);

Then(
  "表の挿入後の文書は、元の文書の後ろに3行2列の空の表を加えたものになる",
  async (world: QuickPickleWorldInterface) => {
    const table = "|    |    |\n| :- | :- |\n|    |    |\n|    |    |";
    await expectDocument(world, `${dataOf(world).opened}\n${table}`);
  }
);

Then("編集領域の表は{int}行{int}列である", (_world: unknown, rows: number, columns: number) => {
  const lines = [...editor().querySelectorAll("table tr")].filter(
    (row) => row.querySelector("th, td") !== null
  );
  expect(lines).toHaveLength(rows);
  expect(lines.map((row) => row.querySelectorAll("th, td").length)).toEqual(
    lines.map(() => columns)
  );
});

Then(
  "スラッシュメニューの最後のグループには、アイコン付きで{string}が並んでいる",
  async (_world: unknown, labels: string) => {
    const lastGroup = () => [...(slashMenu()?.querySelectorAll(".menu-group") ?? [])].at(-1);
    await expect
      .poll(
        () => [...(lastGroup()?.querySelectorAll("li") ?? [])].map((li) => li.textContent?.trim()),
        {
          timeout: TIMEOUT_MS,
        }
      )
      .toEqual(labels.split(","));
    expect(lastGroup()?.querySelectorAll("li svg")).toHaveLength(labels.split(",").length);
  }
);

Then("編集領域にフォーカスがある", async () => {
  await vi.waitFor(() => expect(document.activeElement).toBe(editor()), { timeout: TIMEOUT_MS });
});

Then("編集領域に表はない", async () => {
  await vi.waitFor(() => expect(editor().querySelector("table")).toBeNull(), {
    timeout: TIMEOUT_MS,
  });
});
