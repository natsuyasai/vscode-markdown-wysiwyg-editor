import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { resolveExistingPath } from "../util/imagePathConverter";
import { anchorReveal } from "./anchorReveal";
import { findHeadingLine } from "./headingLine";

/** WYSIWYGエディタの viewType（package.json と一致させる） */
export const EDITOR_VIEW_TYPE = "markdown-wysiwyg-editor.openEditor";

/**
 * WebView から開く要求を受けたリンクの宛先を、開いてよいファイルの絶対パスにする。
 * 相対パスは文書のディレクトリを基準にし、実在する通常のファイルだけを許可する。
 */
async function resolveLinkedFile(
  target: string,
  documentDir: string
): Promise<string | undefined> {
  // ネットワーク上の場所は開かない
  if (target === "" || /^[\\/]{2}/.test(target)) {
    return undefined;
  }
  const filePath = resolveExistingPath(target, { documentDir, exists: fs.existsSync });
  if (filePath === undefined) {
    return undefined;
  }
  try {
    return (await fs.promises.stat(filePath)).isFile() ? filePath : undefined;
  } catch {
    return undefined;
  }
}

/** 開いたエディタで、アンカーが指す見出しを表示する */
async function revealAnchorInActiveEditor(uri: vscode.Uri, anchor: string): Promise<void> {
  const group = vscode.window.tabGroups.activeTabGroup;
  const input = group.activeTab?.input;
  if (input instanceof vscode.TabInputCustom) {
    if (input.viewType === EDITOR_VIEW_TYPE && input.uri.toString() === uri.toString()) {
      anchorReveal.request(uri.toString(), anchor);
    }
    return;
  }
  if (!(input instanceof vscode.TabInputText) || input.uri.toString() !== uri.toString()) {
    return;
  }
  const document = await vscode.workspace.openTextDocument(uri);
  const line = findHeadingLine(document.getText(), anchor);
  if (line === undefined) {
    return;
  }
  const range = document.lineAt(line).range;
  const editor = await vscode.window.showTextDocument(document, {
    viewColumn: group.viewColumn,
    preview: group.activeTab?.isPreview,
    selection: range,
  });
  editor.revealRange(range, vscode.TextEditorRevealType.AtTop);
}

/** 文書内のリンクが指すローカルファイルを開く */
export async function openLocalFile(
  target: string,
  anchor: string | undefined,
  documentDir: string
): Promise<void> {
  const filePath = await resolveLinkedFile(target, documentDir);
  if (filePath === undefined) {
    void vscode.window.showWarningMessage(
      `Markdown WYSIWYG Editor: ファイルを開けません: ${target}`
    );
    return;
  }
  const uri = vscode.Uri.file(filePath);
  await vscode.commands.executeCommand("vscode.open", uri);
  if (anchor !== undefined) {
    await revealAnchorInActiveEditor(uri, anchor);
  }
}
