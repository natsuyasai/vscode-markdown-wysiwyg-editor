import type { Crepe } from "@milkdown/crepe";
import { parserCtx } from "@milkdown/kit/core";
import { act, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createExternalUpdateTransaction } from "@/components/MilkdownEditor/externalUpdate";
import {
  createHtmlBlockPlugin,
  syncHtmlDraft,
  updateKeepingHtmlDraft,
} from "@/components/MilkdownEditor/htmlBlockView";
import { createCrepeForTest, load, viewOf } from "@/test/crepeForTest";

describe("HTMLブロックの表示", () => {
  let crepe: Crepe;
  let baseUri: string;

  beforeEach(async () => {
    baseUri = "https://base.example/dir";
    crepe = await createCrepeForTest((editor) => editor.use(createHtmlBlockPlugin(() => baseUri)));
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

  it("ブロックのHTMLを描画する", async () => {
    const dom = await open('<div class="note"><b>太字</b></div>\n');

    expect(dom.querySelector("[data-html-preview] .note b")).toHaveTextContent("太字");
    expect(dom.textContent).not.toContain("<div");
  });

  it("空行で分断されたタグは名札で表示し、間の本文は通常どおり編集領域に置く", async () => {
    const dom = await open("<details>\n<summary>見出し</summary>\n\n中身 **太字**\n\n</details>\n");

    const labels = [...dom.querySelectorAll("[data-html-fragment]")].map((e) => e.textContent);
    expect(labels).toEqual(["<details>\n<summary>見出し</summary>", "</details>"]);
    expect(dom.querySelector("p > strong")).toHaveTextContent("太字");
    expect(dom.querySelector("[data-html-preview]")).toBeNull();
  });

  it.each([
    "<!-- 説明 -->",
    "<script>alert(1)</script>",
    '<iframe src="https://a.example"></iframe>',
  ])("描画しても見えないものは、ソースのまま表示する: %s", async (html) => {
    const dom = await open(`${html}\n`);

    expect(dom.querySelector("[data-html-source]")?.textContent).toBe(html);
    expect(dom.querySelector("script, iframe")).toBeNull();
  });

  it("相対パスの画像を、描画するときの文書のディレクトリで解決する", async () => {
    baseUri = "https://changed.example";
    const dom = await open('<p><img src="a.png"></p>\n');

    expect(dom.querySelector("img[src='https://changed.example/a.png']")).toBeInTheDocument();
  });

  it("文中のHTMLは描画しない", async () => {
    const dom = await open("前<kbd>Ctrl</kbd>後\n");

    expect(dom.querySelector("[data-html-preview], kbd")).toBeNull();
    expect(dom).toHaveTextContent("前<kbd>Ctrl</kbd>後");
  });

  it("同じ段落に文字が入ると描画をやめ、なくなると再び描画する", async () => {
    const dom = await open("<div>本文</div>\n");
    const view = viewOf(crepe);

    await act(async () => {
      view.dispatch(view.state.tr.insertText("追記", 2));
      await Promise.resolve();
    });
    expect(dom.querySelector("[data-html-preview]")).toBeNull();
    expect(dom).toHaveTextContent("<div>本文</div>追記");

    await act(async () => {
      view.dispatch(view.state.tr.delete(2, 4));
      await Promise.resolve();
    });
    expect(dom.querySelector("[data-html-preview]")).toHaveTextContent("本文");
  });

  it("ほかの段落を編集しても、描画結果を作り直さない", async () => {
    const dom = await open("<div>本文</div>\n\n段落\n");
    const preview = dom.querySelector("[data-html-preview]");
    const view = viewOf(crepe);

    act(() => view.dispatch(view.state.tr.insertText("追記", view.state.doc.content.size - 1)));

    expect(preview).not.toBeNull();
    expect(dom.querySelector("[data-html-preview]")).toBe(preview);
  });

  it.each([
    "<DIV  class=a\tdata-x='1'>\n  本文 &amp; &nbsp;\n</DIV>\n",
    "<details>\n<summary>見出し</summary>\n\n中身\n\n</details>\n",
    "<!--  説明\n\n続き -->\n",
    "<script>\nalert(1)\n\nalert(2)\n</script>\n",
    "- 項目\n\n  <div>\n    本文\n  </div>\n",
  ])("編集していないHTMLは、1文字も変えずに書き出す: %j", async (markdown) => {
    await open(markdown);

    expect(crepe.getMarkdown()).toBe(markdown);
  });

  describe("ソースの編集", () => {
    // jsdomにはないが、ProseMirrorがカーソルの表示位置を調べるために使う
    beforeEach(() => {
      Object.defineProperties(Range.prototype, {
        getClientRects: { configurable: true, value: () => [] },
        getBoundingClientRect: { configurable: true, value: () => new DOMRect() },
      });
    });
    afterEach(() => {
      Reflect.deleteProperty(Range.prototype, "getClientRects");
      Reflect.deleteProperty(Range.prototype, "getBoundingClientRect");
    });

    const button = () => screen.getByRole<HTMLButtonElement>("button", { name: "HTMLを編集" });
    const source = () =>
      screen.queryByRole<HTMLTextAreaElement>("textbox", { name: "HTMLのソース" });

    function type(text: string): void {
      const textarea = source();
      if (!textarea) {
        throw new Error("編集欄が開いていません");
      }
      textarea.value = text;
    }

    const sync = () => act(() => crepe.editor.action(syncHtmlDraft));

    it("読み取り専用では編集を始めない", async () => {
      await open("<div>本文</div>\n");
      act(() => {
        crepe.setReadonly(true);
      });

      act(() => button().click());

      expect(source()).toBeNull();
    });

    it("編集中に読み取り専用になると、入力した内容を確定する", async () => {
      await open("<div>本文</div>\n");
      act(() => button().click());
      type("<div>途中</div>");

      act(() => {
        crepe.setReadonly(true);
      });

      expect(source()).toBeNull();
      expect(crepe.getMarkdown()).toBe("<div>途中</div>\n");
    });

    it("入力した内容を、編集欄を開いたまま書かれたとおりに反映する", async () => {
      await open("- 項目\n\n  <div>本文</div>\n");
      act(() => button().click());
      const textarea = source();
      type("<div>\n\n  途中");

      sync();

      expect(source()).toBe(textarea);
      expect(crepe.getMarkdown()).toBe("- 項目\n\n  <div>\n\n    途中\n");
    });

    it("表のセルでは、1行に収めて反映する", async () => {
      await open("| a |\n| - |\n| <hr> |\n");
      act(() => button().click());
      type("<div>\nb|c");

      sync();

      expect(crepe.getMarkdown()).toContain("| <div> b&#124;c |");
    });

    it("入力を変えていなければ、反映しても文書を変えない", async () => {
      await open("<DIV>a|b\n</DIV>\n");
      const { doc } = viewOf(crepe).state;
      act(() => button().click());

      sync();

      expect(viewOf(crepe).state.doc).toBe(doc);
    });

    it.each(["", "<div>\n\n途中"])(
      "無関係な場所の更新では、反映済みの入力 %j の編集欄を保つ",
      async (text) => {
        await open("前\n\n<div>本文</div>\n\n後\n");
        act(() => button().click());
        const textarea = source();
        type(text);
        sync();

        updateTo(`前（外部）\n\n${text === "" ? "" : `${text}\n\n`}後（外部）\n`);

        expect(source()).toBe(textarea);
        const { doc } = viewOf(crepe).state;
        expect(doc.firstChild?.textContent).toBe("前（外部）");
        expect(doc.lastChild?.textContent).toBe("後（外部）");
        expect(doc.childCount).toBe(3);
      }
    );

    it("反映済みの入力が外部で変わったら、外部の内容にする", async () => {
      await open("前\n\n<div>本文</div>\n");
      act(() => button().click());
      type("<div>\n\n途中");
      sync();

      updateTo("前\n\n<div>\n\n外部\n");

      expect(source()).toBeNull();
      expect(crepe.getMarkdown()).toBe("前\n\n<div>\n\n外部\n");
    });

    function updateTo(markdown: string): void {
      act(() =>
        crepe.editor.action((ctx) => {
          const next = ctx.get(parserCtx)(markdown);
          viewOf(crepe).dispatch(
            updateKeepingHtmlDraft(ctx, (state) =>
              createExternalUpdateTransaction(state, next, { caret: "keep" })
            )
          );
        })
      );
    }
  });
});
