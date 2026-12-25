import { render } from "@testing-library/react";
import { After, type DocString, Given, Then, When } from "quickpickle";
import type { QuickPickleWorldInterface } from "quickpickle";
import { createElement } from "react";
import { expect, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import App from "@/App";

const WAIT = { timeout: 2_500 };

interface HtmlEditWorld {
  /** 拡張機能へ送られた文書。先頭は開いたときの内容 */
  documents: string[];
  saved: string[];
}

function dataOf(world: QuickPickleWorldInterface): HtmlEditWorld {
  return world.data as HtmlEditWorld;
}

function send(type: string, payload: unknown): void {
  window.dispatchEvent(new MessageEvent("message", { data: { type, payload } }));
}

function editor(): HTMLElement {
  const element = document.querySelector<HTMLElement>(".ProseMirror");
  if (!element) {
    throw new Error("編集領域が描画されていません");
  }
  return element;
}

const source = () => page.getByRole("textbox", { name: "HTMLのソース" });
const editButton = (nth: number) => page.getByRole("button", { name: "HTMLを編集" }).nth(nth - 1);

After("@html-edit", () => {
  vi.restoreAllMocks();
  return Promise.resolve();
});

Given(
  "HTMLを編集するため次の文書を開く:",
  async (world: QuickPickleWorldInterface, markdown: DocString) => {
    const state = dataOf(world);
    const opened = `${markdown.toString()}\n`;
    state.documents = [opened];
    state.saved = [];
    // acquireVsCodeApi がない環境では、拡張機能へのメッセージは console.log に出力される
    vi.spyOn(console, "log").mockImplementation((message: { type?: string; payload?: string }) => {
      if ((message.type === "update" || message.type === "save") && message.payload !== undefined) {
        state.documents.push(message.payload);
      }
      if (message.type === "save" && message.payload !== undefined) {
        state.saved.push(message.payload);
      }
    });
    render(createElement(App));
    await vi.waitFor(() => editor(), WAIT);
    send("update", opened);
    await vi.waitFor(() => expect(editor().textContent).not.toBe(""), WAIT);
  }
);

When("{int}番目のHTMLブロックの「HTMLを編集」を押す", async (_world: unknown, nth: number) => {
  await userEvent.hover(editButton(nth));
  await userEvent.click(editButton(nth));
  await expect.element(source(), WAIT).toHaveFocus();
});

When("「HTMLを編集」にフォーカスして{string}を押す", async (_world: unknown, keys: string) => {
  await expect.element(editButton(1), WAIT).toBeInTheDocument();
  (editButton(1).element() as HTMLElement).focus();
  await userEvent.keyboard(keys);
});

When("HTMLブロックの文字{string}をクリックする", async (_world: unknown, text: string) => {
  await userEvent.click(page.getByText(text, { exact: true }));
});

When("HTMLの編集中に段落{string}をクリックする", async (_world: unknown, text: string) => {
  await userEvent.click(page.getByText(text, { exact: true }));
});

When("HTMLの編集中に{string}とキー入力する", async (_world: unknown, keys: string) => {
  await userEvent.keyboard(keys);
});

When("HTMLの編集欄の内容を{string}にする", async (_world: unknown, text: string) => {
  await userEvent.fill(source(), text);
});

When("HTMLの編集欄の内容を次のとおりにする:", async (_world: unknown, text: DocString) => {
  await userEvent.fill(source(), text.toString());
});

When("HTMLの編集欄で変換中に{string}が押される", (_world: unknown, keys: string) => {
  const key = keys.split("+").at(-1);
  source()
    .element()
    .dispatchEvent(
      new KeyboardEvent("keydown", {
        key,
        ctrlKey: keys.startsWith("Control+"),
        isComposing: true,
        bubbles: true,
        cancelable: true,
      })
    );
});

When("HTMLの編集中にタブが隠れて", () => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
});

When("HTMLの編集中に閲覧モードに切り替えて", async () => {
  await userEvent.click(page.getByRole("button", { name: "閲覧に切り替え" }));
  await vi.waitFor(() => expect(document.querySelector(".ProseMirror")).toBeNull(), WAIT);
});

When("HTMLの編集中に配色テーマが変わって", async () => {
  const before = editor();
  send("updateTheme", "dark");
  await vi.waitFor(() => expect(editor()).not.toBe(before), WAIT);
});

When("HTMLの編集中にエクスポートを要求して", () => {
  send("requestFlush", { requestId: "html-edit" });
});

When(
  "HTMLの編集中に、文書の{string}が外部で{string}に変わる",
  async (world: QuickPickleWorldInterface, from: string, to: string) => {
    const current = dataOf(world).documents.at(-1) ?? "";
    send("update", current.replace(from, to));
    await vi.waitFor(() => expect(editor().textContent).toContain(to), WAIT);
  }
);

Then("HTMLの編集欄に次の内容が表示される:", async (_world: unknown, text: DocString) => {
  await expect.element(source(), WAIT).toHaveValue(text.toString());
  await expect.element(source(), WAIT).toHaveFocus();
});

Then("HTMLの編集欄は閉じている", async () => {
  await expect.element(source(), WAIT).not.toBeInTheDocument();
});

Then("フォーカスは編集領域にある", async () => {
  await expect.poll(() => document.activeElement === editor(), WAIT).toBe(true);
});

Then(
  "HTMLの編集後の文書は次のとおりになる:",
  async (world: QuickPickleWorldInterface, expected: DocString) => {
    await expect.poll(() => dataOf(world).documents.at(-1), WAIT).toBe(`${expected.toString()}\n`);
  }
);

Then("HTMLの編集による文書の変更は送られない", async (world: QuickPickleWorldInterface) => {
  // 編集が止まってから、エディタが200ms、同期が500ms待って送る
  await new Promise((resolve) => setTimeout(resolve, 900));
  expect(dataOf(world).documents).toHaveLength(1);
});

Then("次の内容が保存される:", async (world: QuickPickleWorldInterface, expected: DocString) => {
  await expect.poll(() => dataOf(world).saved, WAIT).toEqual([`${expected.toString()}\n`]);
});

When(
  "編集の反映を待ってから、HTMLの編集中に{string}とキー入力する",
  async (_world: unknown, keys: string) => {
    // 挿入による変更が、エディタ（200ms）と同期（500ms）の待ち時間を過ぎて反映される
    await new Promise((resolve) => setTimeout(resolve, 900));
    await userEvent.keyboard(keys);
  }
);

Then("HTMLの編集欄は空で、フォーカスがある", async () => {
  await expect.element(source(), WAIT).toHaveValue("");
  await expect.element(source(), WAIT).toHaveFocus();
});

When(
  "HTMLの編集欄を開いたまま、フロントマターの{string}に{string}と入力し、編集欄を{string}にする",
  async (_world: unknown, name: string, text: string, html: string) => {
    // 別のウィンドウへ移っている間は、フォーカスが外れても編集欄を閉じない。その間に両方へ入力した状態にする
    const hasFocus = vi.spyOn(document, "hasFocus").mockReturnValue(false);
    await userEvent.fill(page.getByRole("textbox", { name, exact: true }), text);
    hasFocus.mockRestore();
    (source().element() as HTMLTextAreaElement).value = html;
  }
);
