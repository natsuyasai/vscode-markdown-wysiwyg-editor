import type { Crepe } from "@milkdown/crepe";
import { replaceAll } from "@milkdown/utils";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createCrepeForTest,
  insertAfter,
  load,
  roundtrip,
  saveAfter,
  viewOf,
} from "../../test/crepeForTest";
import { configureHtml } from "./configureHtml";

describe("参照リンクの保持", () => {
  let crepe: Crepe;

  beforeAll(async () => {
    crepe = await createCrepeForTest((editor) => configureHtml(editor, () => ""));
  });

  afterAll(async () => {
    await crepe.destroy();
    vi.unstubAllGlobals();
  });

  const edit = (source: string, after = "TARGET") =>
    saveAfter(crepe, source, () => {
      insertAfter(crepe, after, "Z");
    });

  it.each([
    ["ラベルを指定した参照", "See [the ref][r] TARGET.\n\n[r]: https://example.com\n"],
    ["ラベルを省略した参照", "See [r][] TARGET.\n\n[r]: https://example.com\n"],
    ["かっこを省略した参照", "See [r] TARGET.\n\n[r]: https://example.com\n"],
    ["タイトルのある定義", 'See [the ref][r] TARGET.\n\n[r]: https://example.com "題"\n'],
    [
      "大文字と小文字が違うラベル",
      "See [the ref][Ref One] TARGET.\n\n[ref one]: https://example.com\n",
    ],
    [
      "URLそのままのリンクと並ぶ参照",
      "www.example.com と [the ref][r] と <https://example.com/a> TARGET\n\n[r]: https://example.com\n",
    ],
  ])("%sを含む段落を編集しても、参照のまま保存する", (_name, source) => {
    expect(edit(source)).toBe(source.replace("TARGET", "TARGETZ"));
  });

  it("かっこを省略した参照の文字を変えたら、ラベルを指定した参照にする", () => {
    const source = "See [label] here.\n\n[label]: https://example.com\n";

    expect(edit(source, "label")).toBe(
      "See [labelZ][label] here.\n\n[label]: https://example.com\n"
    );
  });

  it("リンク先を変えた参照は、通常のリンクとして保存する（定義とは別の宛先になるため）", () => {
    const source = "See [the ref][r] TARGET.\n\n[r]: https://example.com\n";

    const saved = saveAfter(crepe, source, () => {
      const view = viewOf(crepe);
      const { link } = view.state.schema.marks;
      view.state.doc.descendants((node, position) => {
        const mark = node.marks.find((candidate) => candidate.type === link);
        if (mark) {
          view.dispatch(
            view.state.tr
              .removeMark(position, position + node.nodeSize, link)
              .addMark(
                position,
                position + node.nodeSize,
                link.create({ ...mark.attrs, href: "https://changed.example" })
              )
          );
        }
      });
    });

    expect(saved).toBe(
      "See [the ref](https://changed.example) TARGET.\n\n[r]: https://example.com\n"
    );
  });

  it("文書の本文ではないMarkdown（貼り付けた文字など）にある定義は使わず、通常のリンクとして書き出す", () => {
    load(crepe, "空の文書\n");
    // 貼り付けと同じく、文書の読み込みとして伝えずに解析する
    crepe.editor.action(replaceAll("See [the ref][r].\n\n[r]: https://example.com/pasted\n", true));

    expect(crepe.getMarkdown()).toBe("See [the ref](https://example.com/pasted).\n");
  });

  it("定義がなくなった文書を読み込んだあとは、以前の定義を使わない", () => {
    load(crepe, "See [the ref][r].\n\n[r]: https://example.com\n");
    load(crepe, "See [the ref][r].\n");

    expect(crepe.getMarkdown()).toBe("See [the ref]\\[r].\n");
  });

  it("エディタの書き出しは参照の形になる（定義はエディタの外、ファイルの側に残る）", () => {
    const source = "See [the ref][r] and [r].\n";
    const first = roundtrip(crepe, `${source}\n[r]: https://example.com\n`);

    expect(first).toBe(source);
  });
});
