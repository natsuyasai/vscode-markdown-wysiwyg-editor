import type { Crepe } from "@milkdown/crepe";
import { parserCtx } from "@milkdown/kit/core";
import { TextSelection } from "@milkdown/kit/prose/state";
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureHtml } from "@/components/MilkdownEditor/configureHtml";
import { createExternalUpdateTransaction } from "@/components/MilkdownEditor/externalUpdate";
import { updateKeepingHtmlDraft } from "@/components/MilkdownEditor/htmlBlockView";
import { createCrepeForTest, load, positionAfter, viewOf } from "@/test/crepeForTest";

describe("文中のHTML", () => {
  let crepe: Crepe;

  beforeEach(async () => {
    crepe = await createCrepeForTest((editor) =>
      configureHtml(editor, () => "https://base.example/dir")
    );
  });

  afterEach(async () => {
    await act(() => crepe.destroy());
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  async function open(markdown: string): Promise<HTMLElement> {
    await act(async () => {
      load(crepe, markdown);
      await Promise.resolve();
    });
    return viewOf(crepe).dom;
  }

  function deleteBetween(from: string, to: string): void {
    const view = viewOf(crepe);
    const { doc, tr } = view.state;
    act(() => view.dispatch(tr.delete(positionAfter(doc, from), positionAfter(doc, to))));
  }

  it("相対パスの画像を、文書のディレクトリで解決する", async () => {
    const dom = await open('文中の<img src="a.png" width="20">です\n');

    expect(dom.querySelector("img[width]")).toHaveAttribute(
      "src",
      "https://base.example/dir/a.png"
    );
  });

  it("間の太字も、描画した要素の中に入る", async () => {
    const dom = await open('<span title="t">a **b** c</span>\n');

    const texts = [...dom.querySelectorAll('span[title="t"]')].map((e) => e.textContent);
    expect(texts.join("")).toBe("a b c");
    expect(dom.querySelector("strong")).toHaveTextContent("b");
  });

  it("片方のタグを含む範囲を消すと、残ったタグも消える", async () => {
    await open("前<b>中<i>内</i>側</b>後\n");

    deleteBetween("中", "内");

    expect(crepe.getMarkdown()).toBe("前<b>中側</b>後\n");
  });

  it("タグの直前や直後への挿入では、タグは消えない", async () => {
    await open("前<b>中</b>後\n");
    const view = viewOf(crepe);

    act(() => view.dispatch(view.state.tr.insertText("x", positionAfter(view.state.doc, "中"))));
    act(() => view.dispatch(view.state.tr.insertText("y", positionAfter(view.state.doc, "前"))));

    expect(crepe.getMarkdown()).toBe("前y<b>中x</b>後\n");
  });

  it("段落を分けても、タグは消えずに名札になる", async () => {
    const dom = await open("前<b>中央</b>後\n");
    const view = viewOf(crepe);

    act(() => view.dispatch(view.state.tr.split(positionAfter(view.state.doc, "中"))));

    expect(crepe.getMarkdown()).toBe("前<b>中\n\n央</b>後\n");
    expect(dom.querySelectorAll('[data-html-inline="label"]')).toHaveLength(2);
  });

  it("外部で片方だけが消えたときは、残ったタグをそのままにする", async () => {
    await open("前<b>中</b>後\n");

    act(() =>
      crepe.editor.action((ctx) => {
        const next = ctx.get(parserCtx)("前中</b>後\n");
        viewOf(crepe).dispatch(
          updateKeepingHtmlDraft(ctx, (state) =>
            createExternalUpdateTransaction(state, next, { caret: "keep" })
          )
        );
      })
    );

    expect(crepe.getMarkdown()).toBe("前中</b>後\n");
  });

  it("別の段落を編集しても、表示を作り直さない", async () => {
    const dom = await open("前<b>中</b>後\n\n段落\n");
    const bold = dom.querySelector("b");
    const view = viewOf(crepe);

    act(() => view.dispatch(view.state.tr.insertText("x", view.state.doc.content.size - 1)));

    expect(bold).not.toBeNull();
    expect(dom.querySelector("b")).toBe(bold);
  });

  it("フォーカスがない間は、カーソルが触れていてもタグを見せない", async () => {
    const dom = await open("<b>中</b>後\n");
    const view = viewOf(crepe);

    act(() => view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1))));

    expect(dom.querySelector("[data-html-revealed]")).toBeNull();
  });

  it.each(["前後\n", "前後\n\n別の段落の<b>中</b>\n"])(
    "タグの表示が変わらなければ、クリックやフォーカスの移動でトランザクションを出さない: %j",
    async (markdown) => {
      const dom = await open(markdown);
      const dispatch = vi.spyOn(viewOf(crepe), "dispatch");
      const activeElement = vi.spyOn(document, "activeElement", "get").mockReturnValue(dom);
      const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

      dom.dispatchEvent(new Event("focusin", { bubbles: true }));
      await settle();
      dom.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      dom.dispatchEvent(new Event("pointerup", { bubbles: true }));
      await settle();
      activeElement.mockRestore();
      dom.dispatchEvent(new Event("focusout", { bubbles: true }));
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    }
  );
});
