import * as assert from "assert";
import * as path from "path";
import { After, Given, Then, When } from "@cucumber/cucumber";
import * as vscode from "vscode";
import { fixturePath, type SaveWorld } from "../markdownSave/saveFixture";

const OPEN_WYSIWYG = "markdown-wysiwyg-editor.openEditor";
const OPEN_TEXT = "markdown-wysiwyg-editor.openTextEditor";
const SETTLE_TIMEOUT_MS = 3000;

function uriOf(world: SaveWorld, name: string): vscode.Uri {
  return vscode.Uri.file(fixturePath(world, `docs/${name}`));
}

/** タブを「ファイル名:種類」で表す。アクティブなら *、固定なら ! を付ける */
function describeTab(tab: vscode.Tab): string {
  const input: unknown = tab.input;
  const flags = `${tab.isActive ? "*" : ""}${tab.isPinned ? "!" : ""}`;
  if (input instanceof vscode.TabInputText) {
    return `${path.basename(input.uri.fsPath)}:text${flags}`;
  }
  if (input instanceof vscode.TabInputCustom) {
    return `${path.basename(input.uri.fsPath)}:wysiwyg${flags}`;
  }
  if (input instanceof vscode.TabInputTextDiff) {
    return `${path.basename(input.modified.fsPath)}:diff${flags}`;
  }
  return `?${flags}`;
}

function describeGroup(viewColumn: vscode.ViewColumn): string {
  const group = vscode.window.tabGroups.all.find((item) => item.viewColumn === viewColumn);
  return group?.tabs.map(describeTab).join(", ") ?? "";
}

/** タブの状態は非同期で届くため、期待する状態になるまで待つ */
async function eventuallyEqual(actual: () => unknown, expected: unknown): Promise<void> {
  const start = Date.now();
  while (actual() !== expected && Date.now() - start < SETTLE_TIMEOUT_MS) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.strictEqual(actual(), expected);
}

async function openAsText(
  world: SaveWorld,
  name: string,
  viewColumn: vscode.ViewColumn
): Promise<void> {
  await vscode.window.showTextDocument(uriOf(world, name), { viewColumn, preview: false });
}

// 固定したタブは「すべて閉じる」で残るため、次のシナリオに影響しないよう固定を解除する
After({ tags: "@editor-switch" }, async function () {
  if (vscode.window.tabGroups.activeTabGroup.activeTab?.isPinned) {
    await vscode.commands.executeCommand("workbench.action.unpinEditor");
  }
});

Given(
  "切替検証で{string}をグループ{int}のテキストのタブで開いている",
  async function (this: SaveWorld, names: string, viewColumn: vscode.ViewColumn) {
    for (const name of names.split(", ")) {
      await openAsText(this, name, viewColumn);
    }
  }
);

Given(
  "切替検証でグループ{int}の{string}のテキストのタブをアクティブにする",
  async function (this: SaveWorld, viewColumn: vscode.ViewColumn, name: string) {
    await openAsText(this, name, viewColumn);
  }
);

Given(
  "切替検証で{string}と{string}の差分をグループ1で開いている",
  async function (this: SaveWorld, original: string, modified: string) {
    await vscode.commands.executeCommand(
      "vscode.diff",
      uriOf(this, original),
      uriOf(this, modified),
      "差分",
      { viewColumn: 1, preview: false }
    );
  }
);

Given("切替検証でアクティブなタブを固定する", async function () {
  await vscode.commands.executeCommand("workbench.action.pinEditor");
});

Given(
  "切替検証で{string}の末尾に{string}を加える",
  async function (this: SaveWorld, name: string, text: string) {
    const document = await vscode.workspace.openTextDocument(uriOf(this, name));
    const edit = new vscode.WorkspaceEdit();
    edit.insert(document.uri, document.lineAt(document.lineCount - 1).range.end, text);
    assert.ok(await vscode.workspace.applyEdit(edit));
  }
);

When("切替検証で「WYSIWYGエディタで開く」を引数なしで実行する", async function () {
  await vscode.commands.executeCommand(OPEN_WYSIWYG);
});

When(
  "切替検証で{string}を指定して「WYSIWYGエディタで開く」を実行する",
  async function (this: SaveWorld, name: string) {
    await vscode.commands.executeCommand(OPEN_WYSIWYG, uriOf(this, name));
  }
);

When("切替検証で「テキストエディタで開く」を引数なしで実行する", async function () {
  await vscode.commands.executeCommand(OPEN_TEXT);
});

Then(
  "切替検証でグループ{int}のタブは{string}である",
  async function (viewColumn: vscode.ViewColumn, expected: string) {
    await eventuallyEqual(() => describeGroup(viewColumn), expected);
  }
);

Then("切替検証でアクティブなグループは{int}である", async function (viewColumn: vscode.ViewColumn) {
  await eventuallyEqual(() => vscode.window.tabGroups.activeTabGroup.viewColumn, viewColumn);
});

Then(
  "切替検証で{string}は未保存で、末尾が{string}である",
  async function (this: SaveWorld, name: string, suffix: string) {
    const document = await vscode.workspace.openTextDocument(uriOf(this, name));
    assert.strictEqual(document.isDirty, true);
    assert.ok(document.getText().endsWith(suffix), document.getText());
  }
);
