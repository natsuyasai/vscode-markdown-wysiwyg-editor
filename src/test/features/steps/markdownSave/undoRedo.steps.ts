import * as assert from "assert";
import { When } from "@cucumber/cucumber";
import type * as vscode from "vscode";
import { handleMessage } from "../../../../editor/MessageHandler";
import { createWebviewMessageContext } from "../shared/webviewMessageContext";
import { type DocumentSaveWorld, openedDocument } from "./documentSave.steps";

async function receiveHistoryMessage(
  world: DocumentSaveWorld,
  name: string,
  type: string,
  active: boolean
): Promise<void> {
  assert.ok(type === "undo" || type === "redo", `履歴操作ではありません: ${type}`);
  const context = createWebviewMessageContext(openedDocument(world, name));
  // 検証用パネルは表示中のMarkdownエディタとは別のパネルなので、アクティブかどうかだけを差し替える
  const webviewPanel = { active } as vscode.WebviewPanel;
  await handleMessage({ type }, { ...context, webviewPanel });
}

When(
  "アクティブなMarkdownエディタが文書{string}の履歴操作メッセージ{string}を受け取る",
  async function (this: DocumentSaveWorld, name: string, type: string) {
    await receiveHistoryMessage(this, name, type, true);
  }
);

When(
  "アクティブでないMarkdownエディタが文書{string}の履歴操作メッセージ{string}を受け取る",
  async function (this: DocumentSaveWorld, name: string, type: string) {
    await receiveHistoryMessage(this, name, type, false);
  }
);
