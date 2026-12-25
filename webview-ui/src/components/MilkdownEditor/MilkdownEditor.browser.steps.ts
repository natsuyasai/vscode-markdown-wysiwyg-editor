import { render } from "@testing-library/react";
import { type DataTable, type DocString, Given, Then, When } from "quickpickle";
import type { QuickPickleWorldInterface } from "quickpickle";
import { createElement, useCallback, useEffect, useState } from "react";
import { expect, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { MilkdownEditor } from "@/components/MilkdownEditor";
import { scrolledElements } from "../../test/gherkin/scrollSpy";

// quickpickleのstepタイムアウト（既定3秒）より短くし、失敗時にアサーションの内容が出るようにする
const WAIT_TIMEOUT_MS = 2_500;
const HEADING_SELECTOR = "h1, h2, h3, h4, h5, h6";

interface EditorWorld {
  /** onChange の通知（useMarkdownSync.setMarkdown に渡るもの） */
  changes: string[];
  /** onContentLoaded の通知（useMarkdownSync.handleBaselineLoaded に渡るもの） */
  loaded: string[];
  /** 開いたときのMarkdown */
  opened: string;
  /** 文書のディレクトリ */
  baseUri?: string;
  /** 外部（拡張機能）からの更新を与える */
  setExternal?: (markdown: string) => void;
  /** 配色テーマを切り替える（エディタが作り直される） */
  setTheme?: (theme: "light" | "dark") => void;
  /** 外部更新の間に編集領域のDOMに起きた変更の数（本文を置き換えると変わる。置き換えなければ0） */
  domMutationsDuringUpdate?: number;
  /** 外部更新の前に表示されていた画像 */
  rememberedImage?: Element;
  /** 外部更新の前のスクロール位置 */
  scrollBefore?: number;
}

function worldData(world: QuickPickleWorldInterface): EditorWorld {
  return world.data as EditorWorld;
}

/** useMarkdownSync と同じ使い方（onChange で値を更新し、外部更新も同じ値として渡す）をするテスト用の親 */
function EditorHost({ state, initial }: { state: EditorWorld; initial: string }) {
  const [value, setValue] = useState(initial);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    state.setExternal = setValue;
    state.setTheme = setTheme;
  }, [state]);
  // MilkdownEditor は onChange が変わるとエディタを作り直すため、useMarkdownSync.setMarkdown と同じく安定した関数を渡す
  const handleChange = useCallback(
    (markdown: string) => {
      state.changes.push(markdown);
      setValue(markdown);
    },
    [state]
  );
  const handleContentLoaded = useCallback(
    (serialized: string) => {
      state.loaded.push(serialized);
    },
    [state]
  );
  return createElement(MilkdownEditor, {
    value,
    theme,
    onChange: handleChange,
    onContentLoaded: handleContentLoaded,
    baseUri: state.baseUri,
  });
}

function editorRoot(): Element {
  const root = document.querySelector(".ProseMirror");
  if (!root) {
    throw new Error("編集領域が描画されていません");
  }
  return root;
}

/** HTMLブロックの描画結果の中の見出しは、アウトラインに載らないため含めない */
function editorHeadings(): HTMLElement[] {
  return [...editorRoot().querySelectorAll<HTMLElement>(HEADING_SELECTOR)].filter(
    (heading) =>
      (heading.textContent ?? "").trim() !== "" && heading.closest("[data-html-preview]") === null
  );
}

async function openEditor(world: QuickPickleWorldInterface, markdown: string): Promise<void> {
  const state = worldData(world);
  state.changes = [];
  state.loaded = [];
  state.opened = markdown;
  render(createElement(EditorHost, { state, initial: markdown }));
  await vi.waitFor(() => expect(state.loaded.length).toBeGreaterThan(0), {
    timeout: WAIT_TIMEOUT_MS,
  });
}

/** 見出しのレベルは、アウトラインの字下げ（(レベル-1)*12+8 px）から求める */
function outlineItems(): { level: number; text: string }[] {
  const links = document.querySelectorAll<HTMLButtonElement>(
    'nav[aria-label="アウトライン"] li button'
  );
  return [...links].map((link) => ({
    level: (Number.parseInt(link.style.paddingLeft, 10) - 8) / 12 + 1,
    text: link.textContent ?? "",
  }));
}

/** 元のフロントマター（区切り行を含む先頭ブロック）。実装に依らず、文書の文字列から直接取り出す */
function originalFrontmatter(world: QuickPickleWorldInterface): string {
  const match = /^---\n[\s\S]*?\n---\n/.exec(worldData(world).opened);
  if (!match) {
    throw new Error("開いた文書にフロントマターがありません");
  }
  return match[0];
}

const SAMPLES: Record<string, string> = {
  "setext形式の見出しを含む": "大見出し\n========\n\n本文\n\n中見出し\n--------\n\n## ATX見出し\n",
  "チルダのフェンス内に#行を含む": "# 最初\n\n~~~bash\n# コメント\n~~~\n\n## 次の見出し\n",
  "4つ以上のバッククォートのフェンスを含む":
    "# 最初\n\n````md\n```\n# コード内\n```\n````\n\n## 次の見出し\n",
  "引用とリストの中に見出しを含む": "# 最初\n\n> ## 引用内の見出し\n\n- 項目\n\n## 最後の見出し\n",
  "字下げされた見出しを含む": "# 最初\n\n   ## 字下げ見出し\n\n## 最後の見出し\n",
  "HTMLの見出しタグを含む": "# 最初\n\n<h2>HTML見出し</h2>\n\n## Markdown見出し\n",
  "YAMLコメントを含むフロントマターで始まる":
    "---\n# YAMLのコメント\ntitle: サンプル\n---\n\n# 最初\n\n## 次の見出し\n",
  "空の見出しを含む": "# 最初\n\n#\n\n## 次の見出し\n",
};

Given(
  "編集モードで次のMarkdownを開く:",
  async (world: QuickPickleWorldInterface, markdown: DocString) => {
    await openEditor(world, markdown.toString());
  }
);

Given(
  "編集モードの文書のディレクトリが{string}である",
  (world: QuickPickleWorldInterface, baseUri: string) => {
    worldData(world).baseUri = baseUri;
  }
);

Given(
  "編集モードで{string}のサンプルを開く",
  async (world: QuickPickleWorldInterface, name: string) => {
    const sample = Object.hasOwn(SAMPLES, name) ? SAMPLES[name] : undefined;
    if (sample === undefined) {
      throw new Error(`サンプル "${name}" はありません`);
    }
    await openEditor(world, sample);
  }
);

When(
  "編集領域の段落{string}の末尾に{string}と入力する",
  async (world: QuickPickleWorldInterface, paragraph: string, typed: string) => {
    const target = [...editorRoot().querySelectorAll("p")].find((p) => p.textContent === paragraph);
    if (!(target instanceof HTMLElement)) {
      throw new Error(`段落 "${paragraph}" がありません`);
    }
    const changesBefore = worldData(world).changes.length;
    // クリックする要素は文字で特定される。遅れて表示される「/」メニューの項目名（「段落」など）と同じ本文は使わないこと
    await userEvent.click(target);
    await userEvent.keyboard(`{End}${typed}`);
    await vi.waitFor(() => expect(worldData(world).changes.length).toBeGreaterThan(changesBefore), {
      timeout: WAIT_TIMEOUT_MS,
    });
  }
);

async function updateFromExtension(
  world: QuickPickleWorldInterface,
  markdown: string,
  reason?: "undo"
): Promise<void> {
  const state = worldData(world);
  const loadedBefore = state.loaded.length;
  // 実際の拡張機能と同じく、更新メッセージが届いてから値が変わる
  window.dispatchEvent(
    new MessageEvent("message", { data: { type: "update", payload: markdown, reason } })
  );
  state.setExternal?.(markdown);
  await vi.waitFor(() => expect(state.loaded.length).toBeGreaterThan(loadedBefore), {
    timeout: WAIT_TIMEOUT_MS,
  });
}

When(
  "元に戻す操作で次のMarkdownに更新される:",
  async (world: QuickPickleWorldInterface, markdown: DocString) => {
    await updateFromExtension(world, markdown.toString(), "undo");
  }
);

When("クリックせずに続けて{string}と入力する", async (_world: unknown, typed: string) => {
  await userEvent.keyboard(typed);
});

When(
  "変更通知の記録を空にして、クリックせずに続けて{string}と入力する",
  async (world: QuickPickleWorldInterface, typed: string) => {
    worldData(world).changes = [];
    await userEvent.keyboard(typed);
  }
);

When(
  "編集領域のコードブロックの行{string}の末尾に{string}と入力する",
  async (world: QuickPickleWorldInterface, line: string, typed: string) => {
    const findLine = () =>
      [...editorRoot().querySelectorAll<HTMLElement>(".cm-line")].find(
        (element) => element.textContent === line
      );
    await vi.waitFor(() => expect(findLine()).toBeDefined(), { timeout: WAIT_TIMEOUT_MS });
    const target = findLine();
    if (!target) {
      throw new Error(`コードブロックの行 "${line}" がありません`);
    }
    const changesBefore = worldData(world).changes.length;
    await userEvent.click(target);
    await userEvent.keyboard(`{End}${typed}`);
    await vi.waitFor(() => expect(worldData(world).changes.length).toBeGreaterThan(changesBefore), {
      timeout: WAIT_TIMEOUT_MS,
    });
  }
);

Given("編集領域の画像を覚えておく", async (world: QuickPickleWorldInterface) => {
  await vi.waitFor(() => expect(editorRoot().querySelector("img")).not.toBeNull(), {
    timeout: WAIT_TIMEOUT_MS,
  });
  worldData(world).rememberedImage = editorRoot().querySelector("img") ?? undefined;
});

Then("編集領域の画像は作り直されていない", (world: QuickPickleWorldInterface) => {
  expect(editorRoot().querySelector("img")).toBe(worldData(world).rememberedImage);
});

Then("編集領域の段落は次の順に並んでいる:", (_world: unknown, table: DataTable) => {
  const paragraphs = [...editorRoot().querySelectorAll("p")].map((p) => p.textContent);
  expect(paragraphs).toEqual(table.hashes().map((row) => row.text));
});

/**
 * 本文の変更だけを数える。カーソルの飾りは、本文の外（フロントマターの領域）の表示が変わって
 * selectionchange が起きただけでも、同じ位置に描き直される
 */
function countContentMutations(records: MutationRecord[]): number {
  return records.filter(
    ({ target }) =>
      !(target instanceof Element && target.classList.contains("prosemirror-virtual-cursor"))
  ).length;
}

When(
  "外部から次のMarkdownに更新される:",
  async (world: QuickPickleWorldInterface, markdown: DocString) => {
    const state = worldData(world);
    let mutations = 0;
    const observer = new MutationObserver((records) => {
      mutations += countContentMutations(records);
    });
    observer.observe(editorRoot(), {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    const loadedBefore = state.loaded.length;
    state.setExternal?.(markdown.toString());
    await vi.waitFor(() => expect(state.loaded.length).toBeGreaterThan(loadedBefore), {
      timeout: WAIT_TIMEOUT_MS,
    });
    // 通知後にDOMへ反映される分も拾うため、1フレーム待つ
    await new Promise((resolve) => requestAnimationFrame(resolve));
    state.domMutationsDuringUpdate = mutations + countContentMutations(observer.takeRecords());
    observer.disconnect();
  }
);

Then("編集領域に{string}という文字は表示されない", (_world: unknown, text: string) => {
  expect(editorRoot().textContent).not.toContain(text);
});

Then("編集領域の先頭に水平線は表示されない", () => {
  expect(editorRoot().querySelector("hr")).toBeNull();
  expect(editorRoot().firstElementChild?.tagName).not.toBe("HR");
});

Then("編集領域の最初の見出しは{string}である", (_world: unknown, text: string) => {
  expect(editorHeadings()[0]?.textContent).toBe(text);
});

Then("アウトラインには次の項目だけが並んでいる:", (_world: unknown, table: DataTable) => {
  expect(outlineItems().map((item) => item.text)).toEqual(table.hashes().map((row) => row.text));
});

Then("アウトラインの項目が編集領域の見出しと同じ順序・同じ数・同じレベルで並んでいる", () => {
  const expected = editorHeadings().map((heading) => ({
    level: Number(heading.tagName.slice(1)),
    text: (heading.textContent ?? "").trim(),
  }));
  expect(expected.length).toBeGreaterThan(0);
  expect(outlineItems()).toEqual(expected);
});

Then(
  "読み込み完了の通知は、元のフロントマターと同じ文字列で始まる",
  (world: QuickPickleWorldInterface) => {
    expect(worldData(world).loaded[0].startsWith(originalFrontmatter(world))).toBe(true);
  }
);

// 変更通知は入力から遅れて届くため、最後の通知が期待どおりになるまで待って判定する
const CHANGE_NOTIFICATION_TIMEOUT_MS = 2_000;

Then(
  "最後の変更通知は、元のフロントマターと同じ文字列で始まる",
  async (world: QuickPickleWorldInterface) => {
    await expect
      .poll(() => worldData(world).changes.at(-1)?.startsWith(originalFrontmatter(world)), {
        timeout: CHANGE_NOTIFICATION_TIMEOUT_MS,
      })
      .toBe(true);
  }
);

Then(
  "最後の変更通知は、次の文字列で始まる:",
  async (world: QuickPickleWorldInterface, prefix: DocString) => {
    await expect
      .poll(() => worldData(world).changes.at(-1)?.startsWith(prefix.toString()), {
        timeout: CHANGE_NOTIFICATION_TIMEOUT_MS,
      })
      .toBe(true);
  }
);

Then(
  "最後の変更通知には{string}が含まれる",
  async (world: QuickPickleWorldInterface, text: string) => {
    await expect
      .poll(() => worldData(world).changes.at(-1), { timeout: CHANGE_NOTIFICATION_TIMEOUT_MS })
      .toContain(text);
  }
);

Then("編集領域の内容は置き換えられていない", (world: QuickPickleWorldInterface) => {
  expect(worldData(world).domMutationsDuringUpdate).toBe(0);
});

Then("編集領域の内容は置き換えられた", (world: QuickPickleWorldInterface) => {
  expect(worldData(world).domMutationsDuringUpdate).toBeGreaterThan(0);
});

Then("編集領域の見出し{string}だけがスクロール先になる", (_world: unknown, text: string) => {
  const targets = scrolledElements();
  expect(targets).toHaveLength(1);
  expect(targets[0]).toBe(editorHeadings().find((heading) => heading.textContent === text));
});

Then(
  "編集領域の{int}番目の見出し{string}だけがスクロール先になる",
  (_world: unknown, nth: number, text: string) => {
    const targets = scrolledElements();
    expect(targets).toHaveLength(1);
    const sameText = editorHeadings().filter((heading) => heading.textContent === text);
    expect(targets[0]).toBe(sameText[nth - 1]);
  }
);

Then("編集領域に{string}という文字は表示されている", (_world: unknown, text: string) => {
  expect(editorRoot().textContent).toContain(text);
});

Then(
  "読み込み完了の通知は、フロントマターの直後の空行と本文を含む",
  (world: QuickPickleWorldInterface) => {
    const expected = originalFrontmatter(world) + "\n# 本文の見出し\n";
    expect(worldData(world).loaded[0].startsWith(expected)).toBe(true);
  }
);

When("配色テーマが暗色に切り替わる", async (world: QuickPickleWorldInterface) => {
  const state = worldData(world);
  const loadedBefore = state.loaded.length;
  state.setTheme?.("dark");
  await vi.waitFor(() => expect(state.loaded.length).toBeGreaterThan(loadedBefore), {
    timeout: WAIT_TIMEOUT_MS,
  });
});

Then(
  "最後の読み込み完了の通知は、元のフロントマターで始まり、追記した本文を含む",
  (world: QuickPickleWorldInterface) => {
    const last = worldData(world).loaded.at(-1);
    expect(last?.startsWith(originalFrontmatter(world) + "\n# 本文の見出し")).toBe(true);
    expect(last).toContain("本文の段落を追記");
  }
);

// --- 往復（Markdown → エディタ → シリアライズ）の特性テスト用 ---
// DocStringは末尾の改行を表せないため、末尾の改行は「末尾に改行を1つ付けた」ことをstep名で明示して付け足す

Given(
  "往復の確認のため、編集モードで次のMarkdownを末尾に改行を1つ付けて開く:",
  async (world: QuickPickleWorldInterface, markdown: DocString) => {
    await openEditor(world, markdown.toString() + "\n");
  }
);

Then(
  "往復した読み込み完了の通知は、開いたMarkdownと完全に一致する",
  (world: QuickPickleWorldInterface) => {
    const state = worldData(world);
    expect(state.loaded[0]).toBe(state.opened);
  }
);

Then(
  "往復した読み込み完了の通知は、次のMarkdownの末尾に改行を1つ付けたものと完全に一致する:",
  (world: QuickPickleWorldInterface, expected: DocString) => {
    expect(worldData(world).loaded[0]).toBe(expected.toString() + "\n");
  }
);

// --- 表のセル ---

/**
 * セルの最後の行の高さでクリックする
 *
 * 隣のセルが2行になるとセルの中央は文字の下になる。文字の下のクリックで、Linuxは行末に、
 * Windowsは横の位置に近い文字にカーソルを置くため、OSによって結果が変わる。
 */
async function clickTableCell(nth: number, place: string): Promise<void> {
  const cell = [...editorRoot().querySelectorAll<HTMLElement>("th, td")].at(nth - 1);
  if (!cell) {
    throw new Error(`${String(nth)}番目のセルがありません`);
  }
  const { width, top } = cell.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(cell);
  const lastLine = [...range.getClientRects()].filter((rect) => rect.width > 0).at(-1);
  if (!lastLine) {
    throw new Error(`${String(nth)}番目のセルに文字がありません`);
  }
  const places: Record<string, number> = { 左端: 4, 中央: width / 2, 右端: width - 4 };
  const y = (lastLine.top + lastLine.bottom) / 2 - top;
  await userEvent.click(cell, { position: { x: places[place], y } });
}

When(
  "表の{int}番目のセルの{string}をクリックする",
  async (_world: unknown, nth: number, place: string) => {
    await clickTableCell(nth, place);
    // 表の部品は、クリックの後の描画のタイミングで選択を変える。それが済むまで待つ
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
);

When(
  "表の{int}番目のセルの{string}をクリックした直後に{string}を入力する",
  async (_world: unknown, nth: number, place: string, keys: string) => {
    await clickTableCell(nth, place);
    await userEvent.keyboard(keys);
  }
);

When("表のセルで{string}を入力する", async (_world: unknown, keys: string) => {
  await userEvent.keyboard(keys);
});

// --- 画面外の更新とスクロール位置 ---

function longDocument(code: string, paragraphs: number): string {
  const body = Array.from({ length: paragraphs }, (_, index) => `段落${String(index + 1)}`);
  return ["```js", code, "```", "", body.join("\n\n"), ""].join("\n");
}

Given(
  "編集モードで、コードブロック{string}の後に段落が80個続く文書を開く",
  async (world: QuickPickleWorldInterface, code: string) => {
    await openEditor(world, longDocument(code, 80));
    await vi.waitFor(() => expect(editorRoot().querySelector(".cm-line")).not.toBeNull(), {
      timeout: WAIT_TIMEOUT_MS,
    });
  }
);

Given("編集領域の最後の段落までスクロールする", async (world: QuickPickleWorldInterface) => {
  document.documentElement.scrollTop = document.documentElement.scrollHeight;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  worldData(world).scrollBefore = document.documentElement.scrollTop;
  expect(document.documentElement.scrollTop).toBeGreaterThan(0);
});

When(
  "外部でコードブロックが{string}に変わる",
  async (world: QuickPickleWorldInterface, code: string) => {
    await updateFromExtension(world, longDocument(code, 80));
    // CodeMirrorは次の描画でスクロールするため、描画を待つ
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
);

Then("スクロール位置は変わっていない", (world: QuickPickleWorldInterface) => {
  expect(document.documentElement.scrollTop).toBe(worldData(world).scrollBefore);
});
