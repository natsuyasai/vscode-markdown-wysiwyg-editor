import { Schema } from "@milkdown/kit/prose/model";
import { EditorState } from "@milkdown/kit/prose/state";
import { describe, expect, it } from "vitest";
import { findChangedBlocks } from "@/components/MilkdownEditor/changedBlocks";

const schema = new Schema({
  nodes: {
    doc: { content: "paragraph*" },
    paragraph: { content: "text*", attrs: { a: { default: 0 } } },
    text: {},
  },
});
const paragraph = (text: string) => schema.node("paragraph", null, [schema.text(text)]);
// 段落の開始位置は 0, 4, 8（1つの大きさが4）
const state = EditorState.create({
  doc: schema.node("doc", null, [paragraph("aa"), paragraph("bb"), paragraph("cc")]),
});

describe("findChangedBlocks", () => {
  const rangeOf = (tr = state.tr) => findChangedBlocks(state.doc, tr.doc, tr.mapping);

  it("文字を入れた段落だけを返す", () => {
    expect(rangeOf(state.tr.insertText("x", 6))).toEqual({
      old: { from: 4, to: 8 },
      new: { from: 4, to: 9 },
    });
  });

  it("属性だけが変わった段落を返す", () => {
    expect(rangeOf(state.tr.setNodeAttribute(8, "a", 1)).new).toEqual({ from: 8, to: 12 });
  });

  it("段落を消した場所は、空の範囲になる", () => {
    expect(rangeOf(state.tr.delete(4, 8))).toEqual({
      old: { from: 4, to: 8 },
      new: { from: 4, to: 4 },
    });
  });

  it("同じ内容で置き換えた段落も、変わったものとして返す", () => {
    const tr = state.tr.replaceWith(4, 8, state.doc.child(1));

    expect(rangeOf(tr).new).toEqual({ from: 4, to: 8 });
  });

  it("離れた2か所の変更は、その間もまとめて返す", () => {
    const tr = state.tr.insertText("x", 10).insertText("y", 2);

    expect(rangeOf(tr).new).toEqual({ from: 0, to: 14 });
  });
});
