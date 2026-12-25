import { describe, expect, it } from "vitest";
import { commitPendingInput, registerPendingInputCommitter } from "@/utilities/pendingEditsFlusher";

describe("commitPendingInput", () => {
  it("登録された処理を、登録した順にすべて呼び、解除したものは呼ばない", () => {
    const calls: string[] = [];
    const unregisterFirst = registerPendingInputCommitter(() => calls.push("最初"));
    const unregisterSecond = registerPendingInputCommitter(() => calls.push("次"));

    commitPendingInput();
    expect(calls).toEqual(["最初", "次"]);

    unregisterFirst();
    commitPendingInput();
    expect(calls).toEqual(["最初", "次", "次"]);

    unregisterSecond();
    commitPendingInput();
    expect(calls).toHaveLength(3);
  });
});
