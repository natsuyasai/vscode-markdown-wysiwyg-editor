import * as assert from "assert";
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { canReplaceDirtyTab, registerEditorCommands } from "../../editor/editorCommands";
import { EditorPanels, flushBeforeManualSave } from "../../editor/editorPanels";

const VIEW_TYPE = "markdown-wysiwyg-editor.openEditor";

interface PostedMessage {
  type: string;
  payload: unknown;
}

function createPanel(active = false) {
  const posted: PostedMessage[] = [];
  const panel = {
    active,
    webview: {
      postMessage: (message: PostedMessage) => {
        posted.push(message);
        return Promise.resolve(true);
      },
    },
  } as unknown as vscode.WebviewPanel;
  return { panel, posted };
}

function registerCommands(panels: EditorPanels) {
  const commands = new Map<string, (...args: unknown[]) => unknown>();
  registerEditorCommands(
    {
      registerCommand: (id, callback) => {
        commands.set(id, callback);
        return new vscode.Disposable(() => undefined);
      },
    },
    VIEW_TYPE,
    panels
  );
  return commands;
}

suite("editorCommands", () => {
  const clickedUri = vscode.Uri.file("/docs/clicked.md");
  const activeUri = vscode.Uri.file("/docs/active.md");

  function setup() {
    const panels = new EditorPanels();
    const clicked = createPanel();
    const active = createPanel(true);
    panels.add(clickedUri, clicked.panel);
    panels.add(activeUri, active.panel);
    return { clicked, active, commands: registerCommands(panels) };
  }

  for (const format of ["exportHtml", "exportBlogHtml", "exportPdf"]) {
    test(`${format}は、引数なしならアクティブなパネルへエクスポートを依頼すること`, () => {
      const { clicked, active, commands } = setup();
      commands.get(`markdown-wysiwyg-editor.${format}`)?.();
      assert.deepStrictEqual(active.posted, [{ type: "requestExport", payload: format }]);
      assert.deepStrictEqual(clicked.posted, []);
    });
  }

  test("右クリックしたパネルがアクティブでなくても、そのパネルへ依頼すること", () => {
    const { clicked, active, commands } = setup();
    commands.get("markdown-wysiwyg-editor.exportHtml")?.({
      webview: VIEW_TYPE,
      documentUri: clickedUri.toString(),
    });
    assert.strictEqual(clicked.posted.length, 1);
    assert.deepStrictEqual(active.posted, []);
  });

  test("タイトルのメニューから文書のURIを渡されたら、その文書のパネルへ依頼すること", () => {
    const { clicked, active, commands } = setup();
    commands.get("markdown-wysiwyg-editor.exportHtml")?.(clickedUri, { groupId: 1 });
    assert.strictEqual(clicked.posted.length, 1);
    assert.deepStrictEqual(active.posted, []);
  });

  test("未保存のタブの置き換えは、確認が出ないVS Codeだけで行うこと", () => {
    assert.strictEqual(canReplaceDirtyTab("1.99.0"), false);
    assert.strictEqual(canReplaceDirtyTab("1.109.5"), false);
    assert.strictEqual(canReplaceDirtyTab("1.123.0"), true);
    assert.strictEqual(canReplaceDirtyTab("1.147.0-insider"), true);
    assert.strictEqual(canReplaceDirtyTab("2.0.0"), true);
  });
});

suite("EditorPanels", () => {
  const uri = vscode.Uri.file("/docs/a.md");

  test("flushは、同じrequestIdの応答があるまで待つこと", async () => {
    const { panel, posted } = createPanel();
    const editorPanel = new EditorPanels().add(uri, panel);
    let completed = false;
    const flushed = editorPanel.flush().then(() => {
      completed = true;
    });
    const { requestId } = posted[0].payload as { requestId: string };

    editorPanel.completeFlush("別の要求");
    await Promise.resolve();
    assert.strictEqual(completed, false);

    editorPanel.completeFlush(requestId);
    await flushed;
    assert.strictEqual(completed, true);
  });

  test("応答がなくても、上限の時間で待つのをやめること", async () => {
    await new EditorPanels().add(uri, createPanel().panel).flush();
  });

  test("閉じたパネルは対象にせず、待っているflushも終えること", async () => {
    const panels = new EditorPanels();
    const editorPanel = panels.add(uri, createPanel(true).panel);
    const flushed = editorPanel.flush();
    editorPanel.dispose();
    await flushed;
    assert.strictEqual(panels.findActive(), undefined);
    assert.strictEqual(panels.findByUri(uri.toString()), undefined);
  });

  test("保存前のflushは、WebViewの準備ができるまでは待たず、何も送らないこと", async () => {
    const { panel, posted } = createPanel();
    await new EditorPanels().add(uri, panel).flushBeforeSave();
    assert.deepStrictEqual(posted, []);
  });

  test("準備ができた後の保存前のflushは、WebViewの応答を待つこと", async () => {
    const { panel, posted } = createPanel();
    const editorPanel = new EditorPanels().add(uri, panel);
    editorPanel.markReady();
    let completed = false;
    const flushed = editorPanel.flushBeforeSave().then(() => {
      completed = true;
    });
    assert.strictEqual(posted[0].type, "requestFlush");
    await Promise.resolve();
    assert.strictEqual(completed, false);

    editorPanel.completeFlush((posted[0].payload as { requestId: string }).requestId);
    await flushed;
    assert.strictEqual(completed, true);
  });
});

suite("package.jsonのコマンド", () => {
  interface Manifest {
    contributes: {
      commands: { command: string; title: string; category?: string }[];
      menus: Record<string, { command: string }[]>;
    };
  }
  const manifest = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "../../../package.json"), "utf8")
  ) as Manifest;
  const declared = manifest.contributes.commands.map(({ command }) => command).sort();

  test("宣言したコマンドと、登録するコマンドが一致すること", () => {
    assert.deepStrictEqual(declared, [...registerCommands(new EditorPanels()).keys()].sort());
  });

  test("コマンドのタイトルは日本語で、分類を持つこと", () => {
    for (const { title, category } of manifest.contributes.commands) {
      assert.match(title, /[ぁ-んァ-ヶ]/);
      assert.strictEqual(category, "Markdown WYSIWYG");
    }
  });

  test("メニューは、宣言したコマンドだけを使うこと", () => {
    for (const { command } of Object.values(manifest.contributes.menus).flat()) {
      assert.ok(declared.includes(command), command);
    }
  });
});

suite("flushBeforeManualSave", () => {
  const MANUAL = 1;
  const AFTER_DELAY = 2;
  const FOCUS_OUT = 3;

  function willSave(reason: number) {
    const waited: PromiseLike<unknown>[] = [];
    const event = {
      reason,
      waitUntil: (thenable: PromiseLike<unknown>) => {
        waited.push(thenable);
      },
    } as unknown as vscode.TextDocumentWillSaveEvent;
    return { event, waited };
  }

  function createEditorPanel() {
    const flushing = Promise.resolve();
    let flushCount = 0;
    const panel = {
      flushBeforeSave: () => {
        flushCount++;
        return flushing;
      },
    };
    return { panel, flushing, flushCount: () => flushCount };
  }

  test("メニューなどからの保存では、WebViewの未反映の編集を待ってから保存すること", () => {
    const { event, waited } = willSave(MANUAL);
    const { panel, flushing } = createEditorPanel();
    flushBeforeManualSave(event, panel, false);
    assert.deepStrictEqual(waited, [flushing]);
  });

  for (const [name, reason] of [
    ["時間による自動保存", AFTER_DELAY],
    ["フォーカスが外れたときの自動保存", FOCUS_OUT],
  ] as const) {
    test(`${name}では、入力の途中の内容を確定させないよう、待たないこと`, () => {
      const { event, waited } = willSave(reason);
      const { panel, flushCount } = createEditorPanel();
      flushBeforeManualSave(event, panel, false);
      assert.deepStrictEqual(waited, []);
      assert.strictEqual(flushCount(), 0);
    });
  }

  test("WebViewの保存操作（Ctrl+S）による保存では、待たないこと（送られた内容をすでに反映している）", () => {
    const { event, waited } = willSave(MANUAL);
    const { panel, flushCount } = createEditorPanel();
    flushBeforeManualSave(event, panel, true);
    assert.deepStrictEqual(waited, []);
    assert.strictEqual(flushCount(), 0);
  });
});
