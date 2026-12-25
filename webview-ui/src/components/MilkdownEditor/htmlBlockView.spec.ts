import type { Crepe } from "@milkdown/crepe";
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHtmlBlockPlugin } from "@/components/MilkdownEditor/htmlBlockView";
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
});
