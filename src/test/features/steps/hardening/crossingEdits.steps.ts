import * as assert from "assert";
import * as fs from "fs";
import { Given, Then, When } from "@cucumber/cucumber";
import type { UpdateMessage } from "../../../../message/messageTypeToWebview";
import {
  getState,
  resolveInRoot,
  waitFor,
  type HardeningState,
  type HardeningWorld,
} from "./hardeningSupport";

function currentPanel(state: HardeningState) {
  const panel = state.panels.at(-1);
  assert.ok(panel, "WebViewパネルを開いていません");
  return panel;
}

function updates(state: HardeningState): UpdateMessage[] {
  return currentPanel(state).postedOfType("update") as UpdateMessage[];
}

Given(
  "強化検証用のWebViewパネルが最初の内容を受け取っている",
  async function (this: HardeningWorld) {
    const state = getState(this);
    currentPanel(state).receive({ type: "init" });
    await waitFor(() => updates(state).length > 0, 5_000, "最初の内容が送られませんでした");
    state.values.firstUpdate = updates(state)[0];
  }
);

When(
  "強化検証用のWebViewが、最初の内容の{string}を{string}に変えて保存する",
  function (this: HardeningWorld, from: string, to: string) {
    const state = getState(this);
    const first = state.values.firstUpdate as UpdateMessage;
    assert.ok(first.state, "更新に番号が付いていません");
    currentPanel(state).receive({
      type: "save",
      payload: first.payload.replace(from, to),
      origin: { revision: first.state.revision, sequence: 1, base: first.payload },
    });
  }
);

Then(
  "強化検証で文書{string}のファイルの内容は次のとおりになる:",
  async function (this: HardeningWorld, relativePath: string, expected: string) {
    const state = getState(this);
    const read = () => fs.readFileSync(resolveInRoot(state, relativePath), "utf-8");
    await waitFor(() => read() === expected, 5_000, "保存した内容が期待と異なります").catch(() => {
      assert.strictEqual(read(), expected);
    });
    state.values.savedContent = expected;
  }
);

Then(
  "強化検証用のWebViewパネルへの最後の更新は、編集{int}番を反映した同じ内容である",
  function (this: HardeningWorld, sequence: number) {
    const state = getState(this);
    const last = updates(state).at(-1);
    assert.strictEqual(last?.state?.acknowledged, sequence);
    assert.strictEqual(last.payload, state.values.savedContent);
  }
);
