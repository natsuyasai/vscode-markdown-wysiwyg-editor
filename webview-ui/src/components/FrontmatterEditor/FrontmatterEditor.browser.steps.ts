import type {} from "@vitest/browser-playwright";
import { render } from "@testing-library/react";
import { type DocString, Given, Then, When } from "quickpickle";
import type { QuickPickleWorldInterface } from "quickpickle";
import { createElement, type FC, useState } from "react";
import { expect } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { FrontmatterEditor } from "./FrontmatterEditor";

const TIMEOUT_MS = 1_000;

interface FrontmatterEditorWorld {
  changes: string[];
}

/** 親（エディタ）の代わり。「領域を取り除く」は、編集モードを離れる操作を再現する */
const Host: FC<{ initialPrefix: string; changes: string[] }> = ({ initialPrefix, changes }) => {
  const [prefix, setPrefix] = useState(initialPrefix);
  const [isShown, setIsShown] = useState(true);
  return createElement(
    "div",
    null,
    createElement("button", { type: "button", onClick: () => setIsShown(false) }, "領域を取り除く"),
    isShown &&
      createElement(FrontmatterEditor, {
        prefix,
        theme: "light",
        onChange: (next) => {
          changes.push(next);
          setPrefix(next);
        },
      })
  );
};

function changesOf(world: QuickPickleWorldInterface): string[] {
  return (world.data as FrontmatterEditorWorld).changes;
}

function field(name: string) {
  return page.getByRole("textbox", { name, exact: true });
}

function yamlArea(): HTMLTextAreaElement {
  const element = field("フロントマターのYAML").element();
  if (!(element instanceof HTMLTextAreaElement)) {
    throw new Error("YAMLの欄が表示されていません");
  }
  return element;
}

/** ブラウザのIMEとして入力する。textを変換中の文字にする */
async function compose(text: string): Promise<void> {
  await cdp().send("Input.imeSetComposition", {
    text,
    selectionStart: text.length,
    selectionEnd: text.length,
  });
}

Given(
  "フロントマター領域に次のYAMLを開いている:",
  async (world: QuickPickleWorldInterface, yaml: DocString) => {
    const changes: string[] = [];
    (world.data as FrontmatterEditorWorld).changes = changes;
    render(createElement(Host, { initialPrefix: `---\n${yaml.toString()}\n---\n\n`, changes }));
    await userEvent.click(page.getByRole("button", { name: /^フロントマター（/ }));
  }
);

When(
  "フロントマターの{string}を{string}に書き換える",
  async (_world: unknown, name: string, text: string) => {
    await userEvent.fill(field(name), text);
  }
);

When("フロントマターの{string}ボタンを押す", async (_world: unknown, name: string) => {
  await userEvent.click(page.getByRole("button", { name, exact: true }));
});

When(
  "フロントマターの{string}の末尾で{string}を変換中にする",
  async (_world: unknown, name: string, text: string) => {
    await userEvent.click(field(name));
    await userEvent.keyboard("{Control>}{End}{/Control}");
    await compose(text);
  }
);

// CDPのキー入力は変換中の状態にならないため、変換中に届くイベントを直接送る
When("フロントマターの欄で変換中のまま{string}を押す", (_world: unknown, key: string) => {
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { key, isComposing: true, bubbles: true, cancelable: true })
  );
});

When("フロントマターの欄の変換を{string}で確定する", async (_world: unknown, text: string) => {
  await cdp().send("Input.insertText", { text });
});

When("フロントマターの欄で{string}を押す", async (_world: unknown, key: string) => {
  await userEvent.keyboard(`{${key}}`);
});

When(
  "フロントマターのYAMLの{int}文字目に{string}と入力する",
  async (_world: unknown, position: number, text: string) => {
    yamlArea().focus();
    yamlArea().setSelectionRange(position - 1, position - 1);
    await userEvent.keyboard(text);
  }
);

Then(
  "フロントマターは次の内容になっている:",
  async (world: QuickPickleWorldInterface, yaml: DocString) => {
    await expect
      .poll(() => changesOf(world).at(-1), { timeout: TIMEOUT_MS })
      .toBe(`---\n${yaml.toString()}\n---\n\n`);
  }
);

Then("フロントマターの変更は通知されていない", (world: QuickPickleWorldInterface) => {
  expect(changesOf(world)).toEqual([]);
});

Then(
  "フロントマターの{string}は{string}になっている",
  async (_world: unknown, name: string, text: string) => {
    await expect.element(field(name), { timeout: TIMEOUT_MS }).toHaveValue(text);
  }
);

Then(
  "フロントマターの{string}は{string}のままエラーになっている",
  async (_world: unknown, name: string, text: string) => {
    await expect.element(field(name), { timeout: TIMEOUT_MS }).toHaveValue(text);
    await expect.element(field(name), { timeout: TIMEOUT_MS }).toBeInvalid();
  }
);

Then(
  "フロントマターのYAMLのカーソルは{int}文字目の後ろにある",
  (_world: unknown, position: number) => {
    expect(yamlArea().selectionStart).toBe(position);
  }
);
