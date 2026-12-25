import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { analyzeInlineHtml, parseTag } from "@/utilities/inlineHtml";

const partArbitrary = fc.constantFrom(
  null,
  "<kbd>",
  "</kbd>",
  '<b class="x">',
  "</b>",
  "<mark>",
  "</mark>",
  "<br>",
  "<!-- a -->"
);

describe("文中のタグの対応付けのプロパティ", () => {
  it("組は互いに相手を指し、開始・終了の順で同じ名前になり、交差しない", () => {
    fc.assert(
      fc.property(fc.array(partArbitrary, { maxLength: 20 }), (parts) => {
        const items = analyzeInlineHtml(parts);
        expect(items).toHaveLength(parts.length);
        const pairs: [number, number][] = [];
        items.forEach((item, index) => {
          const partner = item?.partner;
          if (partner === undefined) {
            expect(item?.kind).not.toBe("tag");
            return;
          }
          expect(items[partner]?.partner).toBe(index);
          expect(items[partner]?.kind).toBe(item?.kind);
          if (index < partner) {
            pairs.push([index, partner]);
          }
        });
        for (const [open, close] of pairs) {
          const opening = parseTag(parts[open] ?? "");
          const closing = parseTag(parts[close] ?? "");
          expect(opening).toMatchObject({ isClosing: false, name: closing?.name });
          expect(closing?.isClosing).toBe(true);
          for (const [otherOpen, otherClose] of pairs) {
            expect(open < otherOpen && otherOpen < close && close < otherClose).toBe(false);
          }
        }
      })
    );
  });

  it("入れ子の正しいタグは、すべて対応付く", () => {
    const { nested } = fc.letrec<{ nested: (string | null)[] }>((tie) => ({
      nested: fc.oneof(
        { maxDepth: 4 },
        fc.constant<(string | null)[]>([null]),
        fc
          .tuple(fc.constantFrom("kbd", "b", "sub"), fc.array(tie("nested"), { maxLength: 3 }))
          .map(([name, children]) => [`<${name}>`, ...children.flat(), `</${name}>`])
      ),
    }));
    fc.assert(
      fc.property(nested, (parts) => {
        analyzeInlineHtml(parts).forEach((item, index) => {
          expect(item?.partner !== undefined).toBe(parts[index] !== null);
        });
      })
    );
  });
});
