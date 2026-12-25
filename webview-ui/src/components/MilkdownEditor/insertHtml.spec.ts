import type { Crepe } from "@milkdown/crepe";
import { TextSelection } from "@milkdown/kit/prose/state";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createInsertHtmlTransaction } from "@/components/MilkdownEditor/insertHtml";
import { createCrepeForTest, load, positionAfter, viewOf } from "@/test/crepeForTest";
import { cleanupMarkdown } from "@/utilities/markdownCleanup";

describe("HTMLブロックの挿入", () => {
  let crepe: Crepe;

  beforeAll(async () => {
    crepe = await createCrepeForTest();
  });

  afterAll(async () => {
    await crepe.destroy();
    vi.unstubAllGlobals();
  });

  /** `after` の直後にカーソルを置いて挿入し、空のHTMLを `<hr>` に書き換えた後のMarkdown */
  function insertAfter(markdown: string, after: string): { empty: string; filled: string } {
    load(crepe, markdown);
    const view = viewOf(crepe);
    const caret = positionAfter(view.state.doc, after);
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, caret)));
    const { tr, position } = createInsertHtmlTransaction(view.state);
    view.dispatch(tr);
    view.state.doc.check();
    const empty = cleanupMarkdown(crepe.getMarkdown());
    view.dispatch(view.state.tr.setNodeAttribute(position, "value", "<hr>"));
    return { empty, filled: crepe.getMarkdown() };
  }

  it.each([
    ["文字のある段落の直後", "前\n\n後\n", "前", "前\n\n<hr>\n\n後\n"],
    ["リスト全体の直後", "- 前\n- 後\n", "前", "- 前\n- 後\n\n<hr>\n"],
    ["引用の中", "> 前\n>\n> 後\n", "前", "> 前\n>\n> <hr>\n>\n> 後\n"],
  ])("%sに入れ、空の間は書き出しに現れない", (_name, markdown, after, expected) => {
    const { empty, filled } = insertAfter(markdown, after);

    expect(filled).toBe(expected);
    expect(empty).toBe(markdown);
  });

  it("空の段落は置き換える", () => {
    load(crepe, "");
    const view = viewOf(crepe);

    view.dispatch(createInsertHtmlTransaction(view.state).tr);

    expect(view.state.doc.childCount).toBe(1);
    expect(view.state.doc.firstChild?.firstChild?.type.name).toBe("html");
  });
});
