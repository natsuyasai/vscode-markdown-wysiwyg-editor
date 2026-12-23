import type { Crepe } from "@milkdown/crepe";
import { serializerCtx } from "@milkdown/kit/core";
import { createTable } from "@milkdown/kit/preset/gfm";
import {
  type EditorState,
  NodeSelection,
  type Selection,
  TextSelection,
} from "@milkdown/kit/prose/state";
import { beforeAll, describe, expect, it } from "vitest";
import { createCrepeForTest, load, positionAfter, viewOf } from "@/test/crepeForTest";
import { createInsertTableTransaction } from "./insertTable";

const TABLE = "|    |    |\n| :- | :- |\n|    |    |\n";

let crepe: Crepe;
// jsdomは文字の位置を測れず、表示中のエディタではカーソルを動かせないため、状態だけで確かめる
let state: EditorState;

beforeAll(async () => {
  crepe = await createCrepeForTest();
});

function open(markdown: string): void {
  load(crepe, markdown);
  state = viewOf(crepe).state;
}

function select(selection: Selection): void {
  state = state.apply(state.tr.setSelection(selection));
}

function placeCaretAfter(text: string): void {
  select(TextSelection.create(state.doc, positionAfter(state.doc, text)));
}

/** 表を入れて、書き出したMarkdownを返す */
function insert(rows = 2, columns = 2): string {
  return crepe.editor.action((ctx) => {
    state = state.apply(createInsertTableTransaction(state, createTable(ctx, rows, columns)));
    state.doc.check();
    // 先頭のセルにカーソルがある
    const { $head, empty } = state.selection;
    expect(empty).toBe(true);
    expect($head.node(-1).type.name).toBe("table_header");
    expect($head.index(-2)).toBe(0);
    return ctx.get(serializerCtx)(state.doc);
  });
}

describe("createInsertTableTransaction", () => {
  it.each([
    [2, 1],
    [3, 4],
    [100, 20],
  ])("見出し行を含めて%i行、%i列の表を入れる", (rows, columns) => {
    open("");
    const lines = insert(rows, columns).trimEnd().split("\n");
    // 区切りの行の分だけ多い
    expect(lines).toHaveLength(rows + 1);
    expect(lines.every((line) => line.split("|").length === columns + 2)).toBe(true);
  });

  it("文字のある段落の途中では、段落を分けずに直後へ入れる", () => {
    open("前の段落\n\n後の段落\n");
    placeCaretAfter("前の");
    expect(insert()).toBe(`前の段落\n\n${TABLE}\n後の段落\n`);
  });

  it("文字を選択していても、選択した文字を消さない", () => {
    open("前の段落\n");
    select(TextSelection.create(state.doc, 1, positionAfter(state.doc, "前の")));
    expect(insert()).toBe(`前の段落\n\n${TABLE}`);
  });

  it.each([
    ["表のセル", "| 甲 | 乙 |\n| -- | -- |\n| 丙 | 丁 |\n", "丙"],
    ["コードブロック", "```js\nconst a = 1;\nconst b = 2;\n```\n", "a = 1;"],
    ["リスト", "- 一\n  - 二\n- 三\n", "二"],
    ["リストの中の引用", "- 一\n\n  > 引用\n", "引用"],
  ])("%sの中では、その全体の直後へ入れる", (_name, markdown, caret) => {
    open(markdown);
    const before = crepe.getMarkdown();
    placeCaretAfter(caret);
    expect(insert()).toBe(`${before}\n${TABLE}`);
  });

  it("空のコードブロックは、表に置き換えずに残す", () => {
    open("```js\n```\n");
    const before = crepe.getMarkdown();
    select(TextSelection.create(state.doc, 1));
    expect(insert()).toBe(`${before}\n${TABLE}`);
  });

  it("引用の中では、引用の中の段落の直後へ入れる", () => {
    open("> 引用\n>\n> 続き\n");
    placeCaretAfter("引用");
    const quoted = TABLE.trimEnd().replaceAll(/^/gm, "> ");
    expect(insert()).toBe(`> 引用\n>\n${quoted}\n>\n> 続き\n`);
  });

  it("ブロックごと選択しているときは、そのブロックの直後へ入れる", () => {
    open("前\n\n---\n\n後\n");
    select(NodeSelection.create(state.doc, state.doc.child(0).nodeSize));
    expect(insert()).toBe(`前\n\n---\n\n${TABLE}\n後\n`);
  });
});
