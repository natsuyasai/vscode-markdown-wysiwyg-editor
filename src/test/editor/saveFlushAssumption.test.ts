import * as assert from "assert";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";

/**
 * 保存の前にWebViewの未反映の編集を反映する処理（flushBeforeManualSave）が前提にしている、VS Codeの動作の確認。
 * 保存の前処理（onWillSaveTextDocument の waitUntil）を待たせている間に workspace.applyEdit で反映した編集が、
 * その保存でファイルに書かれること。
 */
suite("保存の前処理の中での編集", () => {
  test("保存の前処理を待たせている間に反映した編集は、その保存に含まれること", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mwe-will-save-"));
    const filePath = path.join(dir, "doc.md");
    fs.writeFileSync(filePath, "本文\n");
    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(filePath));
    await vscode.window.showTextDocument(document);

    // 未保存の状態にする（変更がないと保存の前処理が呼ばれない）
    const first = new vscode.WorkspaceEdit();
    first.insert(document.uri, new vscode.Position(0, 0), "編集1 ");
    assert.ok(await vscode.workspace.applyEdit(first));

    const subscription = vscode.workspace.onWillSaveTextDocument((event) => {
      if (event.document !== document) {
        return;
      }
      // WebViewの応答を待ってから反映するのと同じく、時間をおいて反映する
      event.waitUntil(
        new Promise<void>((resolve) => setTimeout(resolve, 50)).then(async () => {
          const late = new vscode.WorkspaceEdit();
          late.insert(document.uri, new vscode.Position(0, 0), "編集2 ");
          assert.ok(await vscode.workspace.applyEdit(late));
        })
      );
    });
    try {
      assert.ok(await document.save());
      assert.strictEqual(fs.readFileSync(filePath, "utf8"), "編集2 編集1 本文\n");
      assert.strictEqual(document.isDirty, false);
    } finally {
      subscription.dispose();
      await vscode.commands.executeCommand("workbench.action.closeAllEditors");
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
