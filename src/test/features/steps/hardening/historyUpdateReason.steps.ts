import * as assert from "assert";
import { Then, When } from "@cucumber/cucumber";
import * as vscode from "vscode";
import {
  getState,
  openDocumentInRoot,
  waitFor,
  type HardeningState,
  type HardeningWorld,
} from "./hardeningSupport";

function updateMessages(state: HardeningState): { reason?: string }[] {
  return (state.panels.at(-1)?.postedOfType("update") ?? []) as { reason?: string }[];
}

function lastUpdate(state: HardeningState): { reason?: string } {
  const message = updateMessages(state).at(-1);
  assert.ok(message, "更新メッセージが送られていません");
  return message;
}

When(
  "強化検証で文書{string}をテキストエディタで表示して{string}コマンドを実行する",
  async function (this: HardeningWorld, relativePath: string, command: string) {
    const state = getState(this);
    const document = await openDocumentInRoot(state, relativePath);
    await vscode.window.showTextDocument(document);
    const countBefore = updateMessages(state).length;
    await vscode.commands.executeCommand(command);
    await waitFor(
      () => updateMessages(state).length > countBefore,
      5_000,
      "更新メッセージが送られませんでした"
    );
    // 未保存の変更を残さない
    await document.save();
  }
);

Then(
  "強化検証用のWebViewパネルへの最後の更新メッセージの理由は{string}である",
  function (this: HardeningWorld, reason: string) {
    assert.strictEqual(lastUpdate(getState(this)).reason, reason);
  }
);

Then(
  "強化検証用のWebViewパネルへの最後の更新メッセージに理由は付いていない",
  function (this: HardeningWorld) {
    assert.strictEqual(lastUpdate(getState(this)).reason, undefined);
  }
);
