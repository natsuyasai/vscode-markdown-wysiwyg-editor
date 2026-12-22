import * as assert from "assert";
import * as vscode from "vscode";
import { WebviewDocumentSync } from "../../editor/webviewDocumentSync";

/** 「本文」を反映したが、その変更イベントがまだ届いていない状態を作る */
async function createAwaitingEcho() {
  const document = { getText: () => "反映前\n", eol: vscode.EndOfLine.LF } as vscode.TextDocument;
  const positioned = { ...document, positionAt: () => new vscode.Position(0, 0) };
  const sync = new WebviewDocumentSync(
    { ...positioned, uri: vscode.Uri.file("/doc.md") },
    (text) => text,
    {
      applyEdit: () => Promise.resolve(true),
      save: () => Promise.resolve(true),
      showError: () => undefined,
    }
  );
  await sync.apply("本文\n");
  return sync;
}

function changedTo(
  text: string,
  reason: vscode.TextDocumentChangeReason | undefined
): vscode.TextDocumentChangeEvent {
  return {
    document: { getText: () => text } as vscode.TextDocument,
    reason,
    contentChanges: [{ range: new vscode.Range(0, 0, 0, 0), rangeOffset: 0, rangeLength: 0, text }],
  };
}

suite("WebviewDocumentSync.isOwnChange", () => {
  test("自分が反映した内容への変更は、自分の変更とみなす", async () => {
    const sync = await createAwaitingEcho();
    assert.strictEqual(sync.isOwnChange(changedTo("本文\n", undefined)), true);
  });

  for (const [label, reason] of [
    ["元に戻す", vscode.TextDocumentChangeReason.Undo],
    ["やり直し", vscode.TextDocumentChangeReason.Redo],
  ] as const) {
    test(`${label}による変更は、自分が反映した内容と同じでもWebViewへ送る`, async () => {
      const sync = await createAwaitingEcho();
      assert.strictEqual(sync.isOwnChange(changedTo("本文\n", reason)), false);
    });
  }
});
