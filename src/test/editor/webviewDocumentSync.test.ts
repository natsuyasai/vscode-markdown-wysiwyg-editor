import * as assert from "assert";
import * as vscode from "vscode";
import { type DocumentSyncOperations, WebviewDocumentSync } from "../../editor/webviewDocumentSync";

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

/** 位置を文字オフセットのまま扱う、編集できる文書の代替 */
class FakeDocument {
  readonly uri = vscode.Uri.file("/doc.md");
  readonly eol: vscode.EndOfLine;
  version = 1;
  isDirty = false;

  constructor(private text: string) {
    this.eol = text.includes("\r\n") ? vscode.EndOfLine.CRLF : vscode.EndOfLine.LF;
  }

  getText(): string {
    return this.text;
  }

  positionAt(offset: number): vscode.Position {
    return new vscode.Position(0, offset);
  }

  change(text: string): void {
    this.text = text;
    this.version++;
    this.isDirty = true;
  }

  /** applyEdit の代わりに、1つの置き換えを反映する */
  apply(edit: vscode.WorkspaceEdit): void {
    const [replacement] = edit.get(this.uri);
    assert.ok(replacement, "編集がありません");
    const { range, newText } = replacement;
    this.change(
      this.text.slice(0, range.start.character) + newText + this.text.slice(range.end.character)
    );
  }

  asDocument(): vscode.TextDocument {
    return this as unknown as vscode.TextDocument;
  }
}

/** エディタと同じように、外部の変更と行き違いの取り込み結果に番号を付けて送る */
function createSync(initialText: string, applyEdit?: DocumentSyncOperations["applyEdit"]) {
  const document = new FakeDocument(initialText);
  const sent: { text: string; revision: number; acknowledged: number; conflict: boolean }[] = [];
  const errors: string[] = [];
  const saved: string[] = [];
  const send = (conflict: boolean): void => {
    sent.push({ text: document.getText(), ...sync.nextState(), conflict });
  };
  const sync: WebviewDocumentSync = new WebviewDocumentSync(
    document.asDocument(),
    (text) => text.replaceAll("display:", ""),
    {
      applyEdit:
        applyEdit ??
        ((edit) => {
          document.apply(edit);
          return Promise.resolve(true);
        }),
      save: () => {
        saved.push(document.getText());
        return Promise.resolve(true);
      },
      showError: (message) => errors.push(message),
      sendDocument: send,
    }
  );
  const changeExternally = (text: string): void => {
    document.change(text);
    send(false);
  };
  send(false);
  return { document, sync, sent, errors, saved, changeExternally };
}

suite("WebviewDocumentSync: 編集と外部の変更の行き違い", () => {
  const BASE = "a\n\nb\n\nc\n";

  test("WebViewが知らない外部の変更があれば、編集した部分だけを取り込んで送り返す", async () => {
    const { document, sync, sent, changeExternally } = createSync(BASE);
    changeExternally("a\n\nb\n\nc外部\n");
    await sync.apply("a編集\n\nb\n\nc\n", { revision: 1, sequence: 1, base: BASE });
    assert.strictEqual(document.getText(), "a編集\n\nb\n\nc外部\n");
    assert.deepStrictEqual(sent.at(-1), {
      text: "a編集\n\nb\n\nc外部\n",
      revision: 3,
      acknowledged: 1,
      conflict: false,
    });
  });

  test("保存するときは、両方の変更を取り込んだ内容を保存する", async () => {
    const { sync, saved, changeExternally } = createSync(BASE);
    changeExternally("a\n\nb\n\nc外部\n");
    await sync.save("a編集\n\nb\n\nc\n", { revision: 1, sequence: 1, base: BASE });
    assert.deepStrictEqual(saved, ["a編集\n\nb\n\nc外部\n"]);
  });

  test("行き違いがなければ、送り返さない", async () => {
    const { document, sync, sent } = createSync(BASE);
    await sync.apply("a編集\n\nb\n\nc\n", { revision: 1, sequence: 1, base: BASE });
    assert.strictEqual(document.getText(), "a編集\n\nb\n\nc\n");
    assert.strictEqual(sent.length, 1);
  });

  test("同じ箇所が競合したら、編集を優先して、競合したことを知らせる", async () => {
    const { document, sync, sent, changeExternally } = createSync(BASE);
    changeExternally("a外部\n\nb\n\nc\n");
    await sync.apply("a編集\n\nb\n\nc\n", { revision: 1, sequence: 1, base: BASE });
    assert.strictEqual(document.getText(), "a編集\n\nb\n\nc\n");
    assert.strictEqual(sent.at(-1)?.conflict, true);
  });

  test("元の内容の表示用の表記を戻してから比べ、文書の改行コードを保つ", async () => {
    const { document, sync, changeExternally } = createSync("a\r\n\r\nimg\r\n\r\nc\r\n");
    changeExternally("a\r\n\r\nimg\r\n\r\nc外部\r\n");
    await sync.apply("a編集\n\ndisplay:img\n\nc\n", {
      revision: 1,
      sequence: 1,
      base: "a\n\ndisplay:img\n\nc\n",
    });
    assert.strictEqual(document.getText(), "a編集\r\n\r\nimg\r\n\r\nc外部\r\n");
  });

  test("反映の途中で文書が変わって拒否されたら、変わった後の文書に反映し直す", async () => {
    let rejected = false;
    const context = createSync(BASE, (edit) => {
      if (!rejected) {
        rejected = true;
        context.changeExternally("a\n\nb\n\nc外部\n");
        return Promise.resolve(false);
      }
      context.document.apply(edit);
      return Promise.resolve(true);
    });
    const applied = await context.sync.apply("a編集\n\nb\n\nc\n", {
      revision: 1,
      sequence: 1,
      base: BASE,
    });
    assert.strictEqual(applied, true);
    assert.strictEqual(context.document.getText(), "a編集\n\nb\n\nc外部\n");
    assert.deepStrictEqual(context.errors, []);
    assert.strictEqual(context.sent.at(-1)?.acknowledged, 1);
  });

  test("文書が変わっていないのに拒否されたら、繰り返さずにエラーを知らせる", async () => {
    let attempts = 0;
    const { sync, errors } = createSync(BASE, () => {
      attempts++;
      return Promise.resolve(false);
    });
    const applied = await sync.apply("a編集\n", { revision: 1, sequence: 1, base: BASE });
    assert.strictEqual(applied, false);
    assert.strictEqual(attempts, 1);
    assert.strictEqual(errors.length, 1);
  });

  test("WebViewが読み込み直されたら、編集の番号を最初から数える", async () => {
    const { sync, sent, changeExternally } = createSync(BASE);
    await sync.apply("a1\n\nb\n\nc\n", { revision: 1, sequence: 1, base: BASE });
    sync.restart();
    changeExternally(BASE);
    assert.strictEqual(sent.at(-1)?.acknowledged, 0);
  });
});
