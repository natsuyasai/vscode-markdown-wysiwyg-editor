import type { Crepe } from "@milkdown/crepe";
import type { Node } from "@milkdown/kit/prose/model";
import fc from "fast-check";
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

/**
 * 実際のエディタ（Crepe）の書き出しが満たす性質
 *
 * - 文字として入力した内容は、書き出して読み直しても同じ文字のままである（装飾やリンク以外の構文にならない）
 * - 書き出しは、読み直しても同じ文書になる
 * - 複数行の段落の1行だけを編集しても、ほかの行の意味は変わらない
 * - リストの1項目を編集しても、記号・字下げ・ほかの項目は1文字も変わらない
 */

/** 記号が隣り合い、組になりやすい断片 */
const TOKENS = [
  ..."*_`~$[]()<>!#&|\\:.@-+=\"'",
  "**",
  "__",
  "~~",
  "$$",
  "a",
  "b1",
  "5",
  "語",
  "、",
  " ",
  "x ",
  "nbsp;",
  "note",
  "](u)",
  "<br>",
  "http://",
  "https://ex.com/a_b",
  "www.ex.com",
  "a_b@ex.com",
];

const textArbitrary = fc
  .array(fc.constantFrom(...TOKENS), { minLength: 1, maxLength: 12 })
  .map((tokens) => tokens.join("").replace(/ +/g, " ").trim())
  .filter((text) => text !== "");

/** 意味のあるインラインのMarkdown */
const inlineArbitrary = fc
  .array(
    fc.oneof(
      fc.constantFrom(
        "a",
        "語",
        "、",
        "5",
        "a_b",
        "R&D",
        "[note]",
        "\\*",
        "\\_",
        "\\$",
        "\\[",
        "\\`"
      ),
      fc.constantFrom("**b**", "_e_", "*e*", "~~d~~", "`c_d`", "$x_1$", "x<br>", "&nbsp;"),
      fc.constantFrom("https://ex.com/a_b", "<https://ex.com/a_b>", "[l_l](u_u)", "![a_a](i_i)")
    ),
    { minLength: 1, maxLength: 8 }
  )
  .map((parts) => parts.join(" "));

describe("書き出しのプロパティ", { timeout: 120_000 }, () => {
  let crepe: Crepe;

  beforeAll(async () => {
    crepe = await createCrepeForTest((editor) => configureHtml(editor, () => ""));
  });

  afterAll(async () => {
    await crepe.destroy();
    vi.unstubAllGlobals();
  });

  function currentDoc(): Node {
    return viewOf(crepe).state.doc;
  }

  function textOf(markdown: string): string {
    load(crepe, markdown);
    return currentDoc().textContent;
  }

  it.each([
    ["段落", "TARGET\n"],
    ["見出し", "## TARGET\n"],
    ["表のセル", "| TARGET | b |\n| - | - |\n"],
    ["リストの項目", "* a\n    * TARGET\n"],
  ])("%sに入力した文字は、書き出して読み直しても同じである", (_name, original) => {
    fc.assert(
      fc.property(textArbitrary, (text) => {
        load(crepe, original);
        insertAfter(crepe, "TARGET", ` ${text}`);
        const view = viewOf(crepe);
        const before = currentDoc();
        let start = -1;
        before.descendants((node, position) => {
          if (node.text?.startsWith("TARGET")) {
            start = position;
          }
        });
        view.dispatch(view.state.tr.delete(start, start + "TARGET ".length));
        const expected = currentDoc();
        const saved = crepe.getMarkdown();
        load(crepe, saved);
        expect(currentDoc().textContent, saved).toBe(expected.textContent);
        expect(currentDoc().firstChild?.type, saved).toBe(expected.firstChild?.type);
        load(crepe, crepe.getMarkdown());
        expect(currentDoc().textContent, saved).toBe(expected.textContent);
      }),
      { numRuns: 50 }
    );
  });

  it("書き出しを読み直すと、同じ文書になる", () => {
    fc.assert(
      fc.property(fc.array(inlineArbitrary, { minLength: 1, maxLength: 3 }), (lines) => {
        const markdown = `${lines.join("\n")}\n`;
        load(crepe, markdown);
        const before = currentDoc();
        const saved = crepe.getMarkdown();
        load(crepe, saved);
        expect(currentDoc().toJSON(), saved).toEqual(before.toJSON());
      }),
      { numRuns: 50 }
    );
  });

  it("複数行の段落の1行を編集しても、ほかの行の意味は変わらない", () => {
    fc.assert(
      fc.property(
        fc.array(inlineArbitrary, { minLength: 1, maxLength: 3 }),
        inlineArbitrary,
        fc.nat(),
        (others, edited, at) => {
          const lines = others.toSpliced(at % (others.length + 1), 0, `TARGET ${edited}`);
          const original = `${lines.join("\n")}\n`;
          const before = textOf(original);
          const saved = saveAfter(crepe, original, () => insertAfter(crepe, "TARGET", "!"));
          expect(textOf(saved), saved).toBe(before.replace("TARGET", "TARGET!"));
        }
      ),
      { numRuns: 50 }
    );
  });

  const inlineHtmlArbitrary = fc
    .array(
      fc.constantFrom(
        "語",
        "a ",
        " **b** ",
        "<kbd>",
        "</kbd>",
        '<b class="x">',
        "</b>",
        "<mark>",
        "<BR/>",
        "<br>",
        '<img  src="a.png" />',
        "<!-- c -->"
      ),
      { minLength: 1, maxLength: 8 }
    )
    .map((parts) => `文${parts.join("")}字`);
  const htmlBlockArbitrary = fc.constantFrom(
    "<div>\n  <b>a</b>\n</div>",
    "<details>\n<summary>s</summary>",
    "</details>",
    "<!-- a\n\nb -->",
    '<img src="a.png" width="3">',
    "<DIV  class=a\tdata-x='1'>&amp;</DIV>",
    "<style>\n.a { color: red }\n\n.b {}\n</style>"
  );

  it("HTMLを含む文書は、編集しなければ変わらず、別の段落の編集ではHTMLが変わらない", () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(inlineHtmlArbitrary, htmlBlockArbitrary), {
          minLength: 1,
          maxLength: 5,
        }),
        (blocks) => {
          const original = `${["TARGET", ...blocks].join("\n\n")}\n`;
          expect(roundtrip(crepe, original)).toBe(original);
          expect(saveAfter(crepe, original, () => insertAfter(crepe, "TARGET", "!"))).toBe(
            original.replace("TARGET", "TARGET!")
          );
        }
      ),
      { numRuns: 100 }
    );
  });

  interface ListSource {
    marker: string;
    indent: number;
    padding: number;
    items: { text: string; child: ListSource | null }[];
  }

  const { list: listArbitrary } = fc.letrec<{ list: ListSource }>((tie) => ({
    list: fc.record({
      marker: fc.constantFrom("-", "*", "+", "1.", "1)"),
      indent: fc.integer({ min: 0, max: 3 }),
      padding: fc.integer({ min: 1, max: 4 }),
      items: fc.array(
        fc.record({
          text: fc.constantFrom("a", "b_c", "**d**"),
          child: fc.option(tie("list"), { depthSize: "small", maxDepth: 3 }),
        }),
        { minLength: 1, maxLength: 3 }
      ),
    }),
  }));

  function renderList({ marker, indent, padding, items }: ListSource, base = 0): string[] {
    const column = base + indent;
    return items.flatMap(({ text, child }, i) => {
      const label = marker.startsWith("1") ? `${String(i + 1)}${marker.slice(1)}` : marker;
      return [
        `${" ".repeat(column)}${label}${" ".repeat(padding)}${text}`,
        ...(child ? renderList(child, column + label.length + padding) : []),
      ];
    });
  }

  it("リストの1項目を編集しても、入力した文字のほかは1文字も変わらない", () => {
    fc.assert(
      fc.property(listArbitrary, fc.nat(), (list, seed) => {
        const lines = renderList(list);
        const index = seed % lines.length;
        lines[index] += " TARGET";
        const original = `${lines.join("\n")}\n`;
        expect(roundtrip(crepe, original)).toBe(original);
        const saved = saveAfter(crepe, original, () => insertAfter(crepe, "TARGET", "!"));
        expect(saved).toBe(original.replace("TARGET", "TARGET!"));
      }),
      { numRuns: 50 }
    );
  });
});
