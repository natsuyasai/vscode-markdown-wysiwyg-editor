import * as assert from "assert";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import { handleMessage, type MessageHandlerContext } from "../../editor/MessageHandler";
import { TaskLanes } from "../../editor/taskLanes";

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

suite("TaskLanes", () => {
  test("同じ列の処理は、追加した順に1つずつ実行する", async () => {
    const order: string[] = [];
    const lanes = new TaskLanes(() => undefined);
    lanes.run("a", async () => {
      order.push("1開始");
      await tick();
      order.push("1終了");
    });
    lanes.run("a", () => {
      order.push("2開始");
      return Promise.resolve();
    });
    await tick();
    await tick();
    assert.deepStrictEqual(order, ["1開始", "1終了", "2開始"]);
  });

  test("別の列の処理が終わらなくても実行する", async () => {
    const order: string[] = [];
    const lanes = new TaskLanes(() => undefined);
    lanes.run("slow", () => new Promise(() => undefined));
    lanes.run("document", () => {
      order.push("実行");
      return Promise.resolve();
    });
    await tick();
    assert.deepStrictEqual(order, ["実行"]);
  });

  test("処理が失敗しても、後の処理を続ける", async () => {
    const errors: unknown[] = [];
    let ran = false;
    const lanes = new TaskLanes((error) => errors.push(error));
    lanes.run("a", () => Promise.reject(new Error("失敗")));
    lanes.run("a", () => {
      ran = true;
      return Promise.resolve();
    });
    await tick();
    assert.strictEqual(errors.length, 1);
    assert.strictEqual(ran, true);
  });
});

suite("時間のかかるメッセージと保存", () => {
  test("エクスポートの保存先を選んでいる間も保存でき、エクスポートは要求した時点の内容になる", async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "md-wysiwyg-lanes-"));
    try {
      const output = path.join(directory, "result.html");
      let text = "# 要求した時点\n";
      const saved: string[] = [];
      let choose: (uri: vscode.Uri) => void = () => undefined;
      const lanes = new TaskLanes((error) => {
        throw error;
      });
      const context = {
        document: {
          uri: vscode.Uri.file(path.join(directory, "doc.md")),
          getText: () => text,
        },
        webviewPanel: { webview: { postMessage: () => Promise.resolve(true) } },
        saveWebviewText: (next: string) => {
          text = next;
          saved.push(next);
          return Promise.resolve(true);
        },
        runInBackground: (lane: string, task: () => Promise<void>) => {
          lanes.run(lane, task);
        },
        getThemeKind: () => "light",
        exportOperations: {
          showSaveDialog: () =>
            new Promise<vscode.Uri>((resolve) => {
              choose = resolve;
            }),
          openExternal: () => Promise.resolve(true),
        },
      } as unknown as MessageHandlerContext;

      for (const message of [{ type: "exportHtml" }, { type: "save", payload: "# 後から保存\n" }]) {
        lanes.run("document", () => handleMessage(message, context));
      }
      await tick();
      assert.deepStrictEqual(saved, ["# 後から保存\n"]);

      choose(vscode.Uri.file(output));
      await tick();
      await tick();
      const html = fs.readFileSync(output, "utf-8");
      assert.ok(html.includes("要求した時点</h1>"), html.slice(-200));
      assert.ok(!html.includes("後から保存"));
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});
