import { type Node, Schema } from "@milkdown/kit/prose/model";
import { EditorState, TextSelection } from "@milkdown/kit/prose/state";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createExternalUpdateTransaction } from "./externalUpdate";

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { content: "inline*", group: "block" },
    heading: {
      content: "inline*",
      group: "block",
      attrs: { id: { default: "" }, level: { default: 1 } },
    },
    code_block: { content: "text*", group: "block", code: true, marks: "" },
    image: { group: "block", atom: true, selectable: true, attrs: { src: { default: "" } } },
    list: { content: "item+", group: "block" },
    item: { content: "paragraph block*" },
    text: { group: "inline" },
  },
  marks: { strong: {} },
});

const text = (value: string) => (value === "" ? [] : [schema.text(value)]);
const p = (value: string) => schema.node("paragraph", null, text(value));
const h = (value: string, id = "") => schema.node("heading", { id }, text(value));
const code = (value: string) => schema.node("code_block", null, text(value));
const image = (src: string) => schema.node("image", { src });
const doc = (...blocks: Node[]) => schema.node("doc", null, blocks);

/** 文字列`needle`の直後の位置 */
function positionAfter(target: Node, needle: string): number {
  let found = -1;
  target.descendants((node, pos) => {
    const index = node.isText ? (node.text ?? "").indexOf(needle) : -1;
    if (index >= 0 && found < 0) found = pos + index + needle.length;
  });
  if (found < 0) throw new Error(`"${needle}" がありません`);
  return found;
}

function stateWithCaretAfter(current: Node, needle: string): EditorState {
  const state = EditorState.create({ doc: current });
  const caret = TextSelection.create(current, positionAfter(current, needle));
  return state.apply(state.tr.setSelection(caret));
}

/** カーソルより前にある、同じブロック内の文字列 */
function textBeforeCaret(state: EditorState): string {
  const { $head } = state.selection;
  return $head.parent.textBetween(0, $head.parentOffset);
}

describe("createExternalUpdateTransaction", () => {
  it("カーソルのある段落より前と後ろが両方変わっても、カーソルは同じ文字の位置に残ること", () => {
    const state = stateWithCaretAfter(doc(p("first"), p("caret here"), p("last")), "caret");
    const next = doc(p("first changed"), p("added"), p("caret here"), p("changed last"));

    const updated = state.apply(createExternalUpdateTransaction(state, next, { caret: "keep" }));

    expect(updated.doc.eq(next)).toBe(true);
    expect(textBeforeCaret(updated)).toBe("caret");
  });

  it("カーソルのある段落の別の文字が変わっても、カーソルは同じ文字の位置に残ること", () => {
    const state = stateWithCaretAfter(doc(p("one two three")), "one");
    const updated = state.apply(
      createExternalUpdateTransaction(state, doc(p("one two 3")), { caret: "keep" })
    );
    expect(textBeforeCaret(updated)).toBe("one");
  });

  it("カーソルの位置に外部で文字が挿入されても、カーソルは挿入された文字の前に残ること", () => {
    const state = stateWithCaretAfter(doc(p("hello")), "hello");
    const updated = state.apply(
      createExternalUpdateTransaction(state, doc(p("hello world")), { caret: "keep" })
    );
    expect(textBeforeCaret(updated)).toBe("hello");
  });

  it("最初の読み込みでは、カーソルは文書の先頭に残ること", () => {
    const state = EditorState.create({ doc: doc(p("")) });
    const updated = state.apply(
      createExternalUpdateTransaction(state, doc(h("title"), p("body")), { caret: "keep" })
    );
    expect(updated.selection.from).toBe(1);
  });

  it("変更箇所へ移す指定では、カーソルが変更された文字の直後に移ること", () => {
    const state = stateWithCaretAfter(doc(p("far away"), p("hello world")), "far");
    const updated = state.apply(
      createExternalUpdateTransaction(state, doc(p("far away"), p("hello AAA world")), {
        caret: "follow-change",
      })
    );
    expect(textBeforeCaret(updated).trimEnd()).toBe("hello AAA");
  });

  it("画像の直後の段落が消えても、画像を選択せず文字の位置にカーソルを移すこと", () => {
    const state = stateWithCaretAfter(doc(p("before"), image("a.png"), p("typed")), "typed");
    const updated = state.apply(
      createExternalUpdateTransaction(state, doc(p("before"), image("a.png")), {
        caret: "follow-change",
      })
    );
    expect(updated.selection).toBeInstanceOf(TextSelection);
  });

  it("エディタが付けた見出しのidの違いだけでは、文書を変更しないこと", () => {
    const state = EditorState.create({ doc: doc(h("title", "title"), p("body")) });
    const tr = createExternalUpdateTransaction(state, doc(h("title"), p("body")), {
      caret: "keep",
    });
    expect(tr.docChanged).toBe(false);
  });

  it("見出しの文字が変わっても、見出しの中のカーソルは同じ文字の位置に残ること", () => {
    const state = stateWithCaretAfter(doc(h("big title", "big-title")), "big");
    const updated = state.apply(
      createExternalUpdateTransaction(state, doc(h("big name")), { caret: "keep" })
    );
    expect(textBeforeCaret(updated)).toBe("big");
  });

  it("Markdownに現れない空の段落は残し、その中のカーソルも残すこと", () => {
    const current = doc(p("first"), p("last"), p(""));
    const base = EditorState.create({ doc: current });
    const state = base.apply(
      base.tr.setSelection(TextSelection.create(current, current.content.size - 1))
    );
    const updated = state.apply(
      createExternalUpdateTransaction(state, doc(p("first!"), p("last!")), { caret: "keep" })
    );
    expect(updated.doc.eq(doc(p("first!"), p("last!"), p("")))).toBe(true);
    expect(updated.selection.$head.parent.content.size).toBe(0);
    expect(updated.selection.from).toBe(updated.doc.content.size - 1);
  });

  it("編集の履歴に残さない指定が付くこと", () => {
    const state = EditorState.create({ doc: doc(p("a")) });
    const tr = createExternalUpdateTransaction(state, doc(p("b")), { caret: "keep" });
    expect(tr.getMeta("addToHistory")).toBe(false);
  });
});

describe("createExternalUpdateTransaction（プロパティ）", () => {
  const word = fc.string({ unit: fc.constantFrom("a", "b", " "), maxLength: 5 });
  const paragraph = fc
    .tuple(word, word)
    .map(([plain, bold]) =>
      schema.node("paragraph", null, [
        ...text(plain),
        ...(bold === "" ? [] : [schema.text(bold, [schema.mark("strong")])]),
      ])
    )
    // 空の段落は残す仕様のため、文書の一致を確認するときは含めない
    .filter((node) => node.content.size > 0);
  const item = fc
    .tuple(paragraph, fc.array(paragraph, { maxLength: 2 }))
    .map(([first, rest]) => schema.node("item", null, [first, ...rest]));
  const block = fc.oneof(
    paragraph,
    word.map((value) => h(value)),
    word.map(code),
    fc.constantFrom("x.png", "y.png").map(image),
    fc.array(item, { minLength: 1, maxLength: 3 }).map((items) => schema.node("list", null, items))
  );
  const document = fc.array(block, { minLength: 1, maxLength: 6 }).map((blocks) => doc(...blocks));

  it("どの文書からどの文書への更新でも、結果が更新後の文書と一致すること", () => {
    fc.assert(
      fc.property(
        document,
        document,
        fc.constantFrom("keep" as const, "follow-change" as const),
        (current, next, caret) => {
          const state = EditorState.create({ doc: current });
          const updated = state.apply(createExternalUpdateTransaction(state, next, { caret }));
          updated.doc.check();
          expect(updated.doc.toJSON()).toEqual(next.toJSON());
        }
      ),
      { numRuns: 500 }
    );
  });
});
