import type { Crepe } from "@milkdown/crepe";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createCrepeForTest, load, viewOf } from "../../test/crepeForTest";

/** `target` の範囲に装飾を付ける（選択してツールバーの太字などを押したのと同じ結果） */
function addMark(crepe: Crepe, target: string, markName: string): void {
  const view = viewOf(crepe);
  let from = -1;
  view.state.doc.descendants((node, position) => {
    const index = node.text?.indexOf(target) ?? -1;
    if (from < 0 && index >= 0) {
      from = position + index;
    }
  });
  if (from < 0) {
    throw new Error(`"${target}" が編集領域にありません`);
  }
  const mark = view.state.schema.marks[markName].create();
  view.dispatch(view.state.tr.addMark(from, from + target.length, mark));
}

/** 文書のうち、装飾 `markName` の付いた文字 */
function markedText(crepe: Crepe, markName: string): string {
  let text = "";
  viewOf(crepe).state.doc.descendants((node) => {
    if (node.isText && node.marks.some((mark) => mark.type.name === markName)) {
      text += node.text ?? "";
    }
  });
  return text;
}

describe("記号に隣り合う装飾の書き出し", () => {
  let crepe: Crepe;

  beforeAll(async () => {
    crepe = await createCrepeForTest();
  });

  afterAll(async () => {
    await crepe.destroy();
    vi.unstubAllGlobals();
  });

  it.each([
    ["これは「強調」です。", "「強調」", "strong"],
    ["重要：これは本文です", "重要：", "strong"],
    ["これは強調。次の文", "強調。", "strong"],
    ["関数（引数）を呼ぶ", "（引数）", "emphasis"],
    ["これは「取消」です。", "「取消」", "strike_through"],
    ["call foo(bar)now", "(bar)", "strong"],
    ["前 太字 後", " 太字 ", "strong"],
    ["これは強調です。", "強調", "strong"],
  ])("%j の %j に付けた %s は、保存して開き直しても残る", (text, target, markName) => {
    load(crepe, text);
    addMark(crepe, target, markName);
    const saved = crepe.getMarkdown();

    load(crepe, saved);

    expect(markedText(crepe, markName).trim()).toBe(target.trim());
    expect(viewOf(crepe).state.doc.textContent.replace(/\s+/g, " ")).toBe(text);
  });

  it("文字だけに隣り合う装飾は、文字参照を使わずに書き出す", () => {
    load(crepe, "これは強調です。");
    addMark(crepe, "強調", "strong");

    expect(crepe.getMarkdown()).toBe("これは**強調**です。\n");
  });
});
