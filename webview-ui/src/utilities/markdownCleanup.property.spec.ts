import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { cleanupMarkdown } from "@/utilities/markdownCleanup";

/** コードや利用者が書いたHTMLを含む、空段落ではないブロック */
const block = fc.constantFrom(
  "text",
  "a<br>b&nbsp;c",
  "`<br />`",
  "# <br />",
  "```\n\n<br />\n\n\n\\\n```",
  "~~~html\n<br />\n~~~",
  "| a |\n| - |\n| x<br />y |",
  "- a\n\n  ```\n  <br />\n  ```",
  "> a\n> <br />\n> b",
  "<div>\n<br />\n</div>"
);

describe("cleanupMarkdown プロパティ", () => {
  it("ブロックの間に入った空段落の <br /> だけがなくなり、ブロックは1文字も変わらない", () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ text: block, emptyParagraphs: fc.nat({ max: 3 }) }), { minLength: 1 }),
        (blocks) => {
          const output = blocks
            .flatMap(({ text, emptyParagraphs }) => [
              text,
              ...Array.from({ length: emptyParagraphs }, () => "<br />"),
            ])
            .join("\n\n");
          expect(cleanupMarkdown(output)).toBe(blocks.map(({ text }) => text).join("\n\n"));
        }
      )
    );
  });

  it("2回適用しても結果は変わらない", () => {
    const line = fc.constantFrom(
      "<br />",
      "- <br />",
      "  - <br />",
      "> <br />",
      "- a",
      "a",
      "",
      "```"
    );
    fc.assert(
      fc.property(fc.array(line), (lines) => {
        const once = cleanupMarkdown(lines.join("\n"));
        expect(cleanupMarkdown(once)).toBe(once);
      }),
      { numRuns: 500 }
    );
  });
});
