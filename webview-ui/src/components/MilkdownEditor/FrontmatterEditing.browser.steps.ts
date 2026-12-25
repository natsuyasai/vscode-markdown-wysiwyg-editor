import type { Message, UpdateMessage } from "@message/messageTypeToWebview";
import { render } from "@testing-library/react";
import { After, type DocString, Given, Then, When } from "quickpickle";
import type { QuickPickleWorldInterface } from "quickpickle";
import { createElement } from "react";
import { expect, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import App from "@/App";

const TIMEOUT_MS = 2_500;

interface SentMessage {
  type: string;
  payload?: unknown;
}

interface FrontmatterEditingWorld {
  /** VS Codeの文書の履歴。最後が現在の内容 */
  history: string[];
  sent: SentMessage[];
  editorElement: HTMLElement;
}

function dataOf(world: QuickPickleWorldInterface): FrontmatterEditingWorld {
  return world.data as FrontmatterEditingWorld;
}

/** 表の中では改行を書けないため、\n で表す */
function unescape(text: string): string {
  return text.replaceAll("\\n", "\n");
}

function sendToWebview(message: Message | UpdateMessage): void {
  window.dispatchEvent(new MessageEvent("message", { data: message }));
}

function editor(): HTMLElement {
  const element = document.querySelector<HTMLElement>(".ProseMirror");
  if (!element) {
    throw new Error("編集領域が描画されていません");
  }
  return element;
}

/** 文書を開く。拡張機能の代わりに、送られた編集を履歴に積み、元に戻す要求で最初の内容を返す */
async function openDocument(world: QuickPickleWorldInterface, markdown: string): Promise<void> {
  const state = dataOf(world);
  state.history = [markdown];
  state.sent = [];
  // acquireVsCodeApi がない環境では、拡張機能へのメッセージは console.log に出力される
  vi.spyOn(console, "log").mockImplementation((message: SentMessage) => {
    state.sent.push(message);
    if (typeof message.payload === "string" && ["update", "save"].includes(message.type)) {
      state.history.push(message.payload);
    } else if (message.type === "undo") {
      state.history.push(markdown);
      setTimeout(() => sendToWebview({ type: "update", payload: markdown, reason: "undo" }));
    }
  });
  render(createElement(App));
  await vi.waitFor(() => editor(), { timeout: TIMEOUT_MS });
  sendToWebview({ type: "update", payload: markdown });
  const body = markdown.replace(/^---\n[\s\S]*?\n---(?:\n|$)/, "").replace(/[-\s*=_#]/g, "");
  await vi.waitFor(
    () => {
      expect(editor().textContent.replace(/\s/g, "")).toContain(body.slice(0, 3));
      expect(document.querySelector("[inert]:not(nav)")).toBeNull();
    },
    { timeout: TIMEOUT_MS }
  );
  // 更新をまとめる待ち時間が過ぎるまで待つ
  await new Promise((resolve) => setTimeout(resolve, 100));
  state.editorElement = editor();
}

async function expectDocument(world: QuickPickleWorldInterface, expected: string): Promise<void> {
  await expect.poll(() => dataOf(world).history.at(-1), { timeout: TIMEOUT_MS }).toBe(expected);
}

function savedDocument(world: QuickPickleWorldInterface): unknown {
  return dataOf(world)
    .sent.filter(({ type }) => type === "save")
    .at(-1)?.payload;
}

After("@frontmatter-editing", () => {
  vi.restoreAllMocks();
  return Promise.resolve();
});

Given(
  "フロントマター編集の確認用に次の文書を開く:",
  async (world: QuickPickleWorldInterface, markdown: DocString) => {
    await openDocument(world, `${markdown.toString()}\n`);
  }
);

Given(
  "フロントマター編集の確認用に{string}という文書を開く",
  async (world: QuickPickleWorldInterface, markdown: string) => {
    await openDocument(world, unescape(markdown));
  }
);

When("フロントマターの領域を開く", async () => {
  await userEvent.click(page.getByRole("button", { name: /^フロントマター（/ }));
});

When("Ctrl+Sで文書を保存する", async () => {
  await userEvent.keyboard("{Control>}s{/Control}");
});

When("文書を元に戻すキーを押す", async () => {
  await userEvent.keyboard("{Control>}z{/Control}");
});

When(
  "本文{string}の末尾に{string}と入力する",
  async (_world: unknown, paragraph: string, text: string) => {
    await userEvent.click(page.getByText(paragraph, { exact: true }));
    await userEvent.keyboard(`{End}${text}`);
  }
);

When("本文の領域にフォーカスを戻して{string}と入力する", async (_world: unknown, text: string) => {
  editor().focus();
  await userEvent.keyboard(text);
});

When(
  "フロントマターの{string}にキー入力で{string}と書き足す",
  async (_world: unknown, name: string, text: string) => {
    await userEvent.click(page.getByRole("textbox", { name, exact: true }));
    await userEvent.keyboard(`{End}${text}`);
  }
);

When("編集と閲覧のモードを切り替える", async () => {
  await userEvent.click(page.getByRole("button", { name: /に切り替え/ }));
  await vi.waitFor(
    () => expect(document.querySelector(".ProseMirror, .markdown-viewer")).not.toBeNull(),
    { timeout: TIMEOUT_MS }
  );
});

When("拡張機能から配色テーマが切り替えられる", async (world: QuickPickleWorldInterface) => {
  const before = dataOf(world).editorElement;
  sendToWebview({ type: "updateSettings", payload: { themeSetting: "dark", customCss: "" } });
  await vi.waitFor(() => expect(before.isConnected).toBe(false), { timeout: TIMEOUT_MS });
  await vi.waitFor(() => editor(), { timeout: TIMEOUT_MS });
});

When("タブが隠れる", () => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
});

When("拡張機能が未反映の編集を求める", () => {
  sendToWebview({ type: "requestFlush", payload: { requestId: 1 } });
});

When("外部で文書が{string}に変わる", async (world: QuickPickleWorldInterface, markdown: string) => {
  const text = unescape(markdown);
  dataOf(world).history.push(text);
  sendToWebview({ type: "update", payload: text });
  await new Promise((resolve) => setTimeout(resolve, 200));
});

Then(
  "保存された文書は次のとおりである:",
  (world: QuickPickleWorldInterface, expected: DocString) => {
    expect(savedDocument(world)).toBe(`${expected.toString()}\n`);
  }
);

Then("保存された文書は{string}である", (world: QuickPickleWorldInterface, expected: string) => {
  expect(savedDocument(world)).toBe(unescape(expected));
});

Then(
  "保存された文書は、{string}の後に{string}が続く",
  (world: QuickPickleWorldInterface, frontmatter: string, body: string) => {
    const saved = savedDocument(world);
    const prefix = unescape(frontmatter);
    expect(saved).toEqual(expect.stringMatching(/^---\n/));
    expect(String(saved).slice(0, prefix.length)).toBe(prefix);
    expect(String(saved).slice(prefix.length).trim()).toBe(body);
  }
);

Then("文書は次のとおりになる:", async (world: QuickPickleWorldInterface, expected: DocString) => {
  await expectDocument(world, `${expected.toString()}\n`);
});

Then("文書は{string}になる", async (world: QuickPickleWorldInterface, expected: string) => {
  await expectDocument(world, unescape(expected));
});

Then("本文は作り直されていない", (world: QuickPickleWorldInterface) => {
  expect(editor()).toBe(dataOf(world).editorElement);
});

Then("閲覧モードの表に{string}が表示されている", async (_world: unknown, text: string) => {
  await expect
    .element(page.getByRole("cell", { name: text, exact: true }), { timeout: TIMEOUT_MS })
    .toBeVisible();
});

Then("元に戻す要求は送られていない", (world: QuickPickleWorldInterface) => {
  expect(dataOf(world).sent.map(({ type }) => type)).not.toContain("undo");
});

Then("フロントマターの追加ボタンは表示されていない", async () => {
  await expect
    .element(page.getByRole("button", { name: "フロントマターを追加" }), { timeout: TIMEOUT_MS })
    .not.toBeInTheDocument();
});

Then(
  "編集の反映・応答の順に送られ、文書は{string}になっている",
  (world: QuickPickleWorldInterface, expected: string) => {
    const { sent, history } = dataOf(world);
    expect(sent.slice(-2).map(({ type }) => type)).toEqual(["update", "flushed"]);
    expect(history.at(-1)).toBe(unescape(expected));
  }
);
