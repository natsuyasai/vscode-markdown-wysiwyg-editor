import type { Crepe } from "@milkdown/crepe";
import { parserCtx } from "@milkdown/kit/core";
import { type Attrs, DOMParser, type Node } from "@milkdown/kit/prose/model";
import { sinkListItem, splitListItem } from "@milkdown/kit/prose/schema-list";
import { TextSelection } from "@milkdown/kit/prose/state";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createCrepeForTest,
  insertAfter,
  load,
  positionAfter,
  roundtrip,
  saveAfter,
  viewOf,
} from "../../test/crepeForTest";
import { createExternalUpdateTransaction } from "./externalUpdate";

describe("利用者が書いた記法の保持", () => {
  let crepe: Crepe;

  beforeAll(async () => {
    crepe = await createCrepeForTest();
  });

  afterAll(async () => {
    await crepe.destroy();
    vi.unstubAllGlobals();
  });

  /** `TARGET` の直後に `!` を入力して保存する */
  function saveTyped(original: string): string {
    return saveAfter(crepe, original, () => insertAfter(crepe, "TARGET", "!"));
  }

  /** `TARGET` の直後でEnterを押し、`new` と入力して保存する */
  function saveNewItem(original: string): string {
    return saveAfter(crepe, original, () => {
      const view = viewOf(crepe);
      const end = positionAfter(view.state.doc, "TARGET");
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, end)));
      splitListItem(view.state.schema.nodes.list_item)(view.state, view.dispatch);
      view.dispatch(view.state.tr.insertText("new"));
    });
  }

  describe("リスト", () => {
    it.each([
      ["*", "* a\n* TARGET\n* c\n"],
      ["+", "+ a\n+ TARGET\n+ c\n"],
      ["1)", "1) TARGET\n2) b\n"],
      ["すべて1.の番号", "1. a\n1. TARGET\n1. c\n"],
      ["記号の後ろが複数の空白", "*   TARGET\n\n    para\n\n*   b\n"],
      ["記号の後ろが複数の空白（2つ目の段落）", "*   a\n\n    TARGET\n\n*   b\n"],
      ["4つの空白で入れ子", "- a\n    - TARGET\n        - c\n"],
      ["番号付きの中に4つの空白で入れ子", "1. a\n    - TARGET\n        - c\n"],
      ["記号の後ろも3つの空白で入れ子", "-   a\n    -   TARGET\n        -   c\n"],
      ["字下げしたリスト", "  - a\n    - TARGET\n  - c\n"],
      ["引用の中", "> * a\n>     * TARGET\n>         * c\n"],
      ["入れ子ごとに違う記号", "* a\n  - TARGET\n    + c\n"],
      ["番号付きを挟んだ入れ子", "* a\n  1. TARGET\n     - c\n"],
      ["隣り合う別のリスト", "* a\n\n- TARGET\n\n* c\n"],
      ["タスク", "* [ ] a\n* [x] TARGET\n    * [ ] c\n"],
      ["項目の中のコード", "*   TARGET\n\n    ```\n    x\n\n      y\n    ```\n"],
    ])("%s のリストを編集しても、記号と字下げが変わらない", (_name, original) => {
      expect(saveTyped(original)).toBe(original.replace("TARGET", "TARGET!"));
    });

    it.each([
      ["*", "* TARGET\n* c\n", "* TARGET\n* new\n* c\n"],
      ["1)", "1) TARGET\n", "1) TARGET\n2) new\n"],
      ["1.だけ", "1. TARGET\n1. c\n", "1. TARGET\n1. new\n1. c\n"],
      ["入れ子", "* a\n    * TARGET\n        * c\n", "* a\n    * TARGET\n    * new\n        * c\n"],
    ])("%s のリストに足した項目も、同じ記号と字下げにする", (_name, original, expected) => {
      expect(saveNewItem(original)).toBe(expected);
    });

    it("タブで字下げした入れ子は、構造を保つ", () => {
      const saved = saveTyped("-\ta\n\t-\tTARGET\n\t\t-\tc\n");
      expect(roundtrip(crepe, saved)).toBe("-   a\n    -   TARGET!\n        -   c\n");
    });

    it("間の段落を消して隣り合ったリストは、字下げが違っても入れ子にしない", () => {
      const original = "- a\n\nTARGET\n\n  * b\n";
      const saved = saveAfter(crepe, original, () => {
        const view = viewOf(crepe);
        const end = positionAfter(view.state.doc, "TARGET");
        view.dispatch(view.state.tr.delete(end - "TARGET".length - 1, end + 1));
      });
      expect(saved).toBe("- a\n\n* b\n");
    });

    it("記法の指定がないリストは - と 1. で書き出し、入れ子は親の記号に合わせる", () => {
      const view = viewOf(crepe);
      const { schema } = view.state;
      const { bullet_list, list_item, paragraph } = schema.nodes;
      const paragraphOf = (text: string) => paragraph.create(null, schema.text(text));
      const plain = bullet_list.create(null, list_item.create(null, paragraphOf("a")));
      view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, plain));
      expect(crepe.getMarkdown()).toBe("- a\n");
      const nested = bullet_list.create(
        { marker: "*" },
        list_item.create({ spread: false }, [paragraphOf("a"), plain])
      );
      view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, nested));
      expect(crepe.getMarkdown()).toBe("* a\n  * a\n");
    });

    it("コピーと貼り付けで使うHTMLにも、記号と字下げを残す", () => {
      const original = "*   a\n      + b\n\nx\n\n2) c\n2) d\n";
      const expected = roundtrip(crepe, original);
      const view = viewOf(crepe);
      const { dom } = view.serializeForClipboard(view.state.doc.slice(0));
      const pasted = DOMParser.fromSchema(view.state.schema).parse(dom);
      view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, pasted.content));
      expect(crepe.getMarkdown().trim()).toBe(expected.trim());
      expect(expected).toBe(original);
    });
  });

  describe("強調", () => {
    it.each(["_TARGET_ と __b__\n", "*TARGET* と **b**\n"])("記号を保つ: %s", (original) => {
      expect(saveTyped(original)).toBe(original.replace("TARGET", "TARGET!"));
    });

    it.each([
      ["_TARGET_\n", "*TARGET*x\n"],
      ["__TARGET__\n", "**TARGET**x\n"],
    ])("_ では強調にならない単語の途中になったら * にする: %s", (original, expected) => {
      const saved = saveAfter(crepe, original, () => {
        const view = viewOf(crepe);
        const end = positionAfter(view.state.doc, "TARGET");
        view.dispatch(view.state.tr.insert(end, view.state.schema.text("x")));
      });
      expect(saved).toBe(expected);
    });
  });

  describe("画像", () => {
    function resize(ratio: number): void {
      const view = viewOf(crepe);
      view.state.doc.descendants((node, position) => {
        if (node.type.name === "image-block") {
          view.dispatch(view.state.tr.setNodeAttribute(position, "ratio", ratio));
        }
      });
    }

    it.each([
      '![my alt](a%20b.png "ttl")\n',
      "![](a.png)\n",
      "![0.50](a.png)\n",
      "![my alt|0.50](a.png)\n",
      "![2024](a.png)\n",
      "![図 1.0](a.png)\n",
      "![a|1.00](a.png)\n",
      "![a\\_b\\]](a.png)\n",
    ])("altと倍率を保って往復する: %s", (original) => {
      expect(roundtrip(crepe, original).replace("a_b", "a\\_b")).toBe(original);
    });

    it.each([
      ["![my alt](a.png)\n", 0.5, "![my alt|0.50](a.png)\n"],
      ["![](a.png)\n", 0.5, "![0.50](a.png)\n"],
      ["![0.50](a.png)\n", 0.75, "![0.75](a.png)\n"],
      ["![0.50](a.png)\n", 1, "![](a.png)\n"],
      ["![my alt|0.50](a.png)\n", 1, "![my alt](a.png)\n"],
      ["![a|1.00](a.png)\n", 0.5, "![a|1.00|0.50](a.png)\n"],
    ])("大きさを変えてもaltを失わない: %s を %d 倍", (original, ratio, expected) => {
      expect(saveAfter(crepe, original, () => resize(ratio))).toBe(expected);
    });

    it("以前の形式の ![1.00] は、倍率の指定なしとして読む", () => {
      expect(roundtrip(crepe, "![1.00](a.png)\n")).toBe("![](a.png)\n");
    });

    it("以前の形式の倍率を読む", () => {
      roundtrip(crepe, "![0.50](a.png)\n");
      expect(viewOf(crepe).state.doc.firstChild?.attrs).toMatchObject({ ratio: 0.5, alt: "" });
    });

    it("貼り付けた画像は、altを空にする", () => {
      const view = viewOf(crepe);
      const image = view.state.schema.nodes["image-block"].create({ src: "a.png" });
      view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, image));
      expect(crepe.getMarkdown()).toBe("![](a.png)\n");
    });
  });
});

describe("外部更新と記法の属性", () => {
  let crepe: Crepe;

  beforeAll(async () => {
    crepe = await createCrepeForTest();
  });

  afterAll(async () => {
    await crepe.destroy();
    vi.unstubAllGlobals();
  });

  /** 外部から `next` に更新されたときのトランザクションを適用し、置き換えた回数を返す */
  function applyExternal(next: string): number {
    const view = viewOf(crepe);
    const parsed = crepe.editor.ctx.get(parserCtx)(next);
    const tr = createExternalUpdateTransaction(view.state, parsed, { caret: "keep" });
    view.dispatch(tr);
    return tr.steps.length;
  }

  it.each([
    ["箇条書き", "- "],
    ["番号付きリスト", "1. "],
  ])("エディタで作った%sは、書き出した内容で更新されても置き換わらない", (_name, prefix) => {
    load(crepe, "x\n");
    const view = viewOf(crepe);
    view.dispatch(view.state.tr.delete(1, 2));
    const { bullet_list, ordered_list, list_item, paragraph } = view.state.schema.nodes;
    const item = (attrs: Attrs, ...children: Node[]) =>
      list_item.create({ spread: false, ...attrs }, [
        paragraph.create(null, view.state.schema.text("a")),
        ...children,
      ]);
    const list =
      prefix === "- "
        ? bullet_list.create(null, item({}, bullet_list.create(null, item({}))))
        : ordered_list.create(null, item({ label: "1.", listType: "ordered" }));
    view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, list));
    expect(applyExternal(crepe.getMarkdown())).toBe(0);
  });

  it("* のリストの中に作った入れ子も、書き出した内容で更新されても置き換わらない", () => {
    load(crepe, "* a\n* b\n");
    const view = viewOf(crepe);
    const end = positionAfter(view.state.doc, "b");
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, end)));
    sinkListItem(view.state.schema.nodes.list_item)(view.state, view.dispatch);
    expect(crepe.getMarkdown()).toBe("* a\n  * b\n");
    expect(applyExternal(crepe.getMarkdown())).toBe(0);
  });

  it.each([
    ["*   a\n    + b\n\n1) c\n1) d\n", "- a\n  - b\n\n1. c\n2. d\n"],
    ["![my alt](a.png)\n", "![my alt|0.50](a.png)\n"],
    ["![my alt](a.png)\n", "![other](a.png)\n"],
    ["https://example.com/a\n", "<https://example.com/a>\n"],
  ])("記法だけの変更も反映し、元に戻すと元の記法に戻る: %s", (original, changed) => {
    load(crepe, original);
    expect(applyExternal(original)).toBe(0);
    applyExternal(changed);
    expect(crepe.getMarkdown()).toBe(changed);
    applyExternal(original);
    expect(crepe.getMarkdown()).toBe(original);
  });

  it.each([
    ["https://example.com/a b\n", "[https://example.com/a](https://example.com/z) b\n"],
    ["[t](https://example.com/a) b\n", "[t](https://example.com/z) b\n"],
  ])("リンク先を編集しても、書き出しが壊れない: %s", (original, expected) => {
    load(crepe, original);
    const view = viewOf(crepe);
    const mark = view.state.doc.nodeAt(1)?.marks[0];
    const end = 1 + (view.state.doc.nodeAt(1)?.nodeSize ?? 0);
    const attrs = { ...mark?.attrs, href: "https://example.com/z" };
    const link = view.state.schema.marks.link.create(attrs);
    view.dispatch(view.state.tr.removeMark(1, end).addMark(1, end, link));
    expect(crepe.getMarkdown()).toBe(expected);
  });

  it("ドライブ文字で始まるリンクのhrefを保ちながら、書き方も保つ", () => {
    const original = "[x](C:/docs/a.md) と https://example.com/a_b\n";
    expect(roundtrip(crepe, original)).toBe(original);
    expect(viewOf(crepe).dom.querySelector("a")?.getAttribute("href")).toBe("C:/docs/a.md");
  });
});
