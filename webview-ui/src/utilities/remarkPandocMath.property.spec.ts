import fc from "fast-check";
import type { Nodes } from "mdast";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { describe, expect, it } from "vitest";
import { remarkPandocMath } from "@/utilities/remarkPandocMath";

const parser = unified().use(remarkParse).use(remarkPandocMath);

function countTypes(markdown: string): Map<string, number> {
  const counts = new Map<string, number>();
  const visit = (node: Nodes) => {
    counts.set(node.type, (counts.get(node.type) ?? 0) + 1);
    if ("children" in node) {
      node.children.forEach(visit);
    }
  };
  visit(parser.parse(markdown));
  return counts;
}

const wordArb = fc.constantFrom("円", "と", "price", "x", "です");
const priceArb = fc.nat({ max: 100000 }).map((n) => `$${n}`);
const formulaArb = fc.constantFrom("x", "x^2", "a+b", "E=mc^2", "\\alpha");

describe("remarkPandocMath のプロパティ", () => {
  it("空白で区切った金額と装飾の並びは数式にならず、装飾が残る", () => {
    const partArb = fc.oneof(
      wordArb,
      priceArb,
      wordArb.map((word) => `**${word}**`)
    );
    fc.assert(
      fc.property(fc.array(partArb, { minLength: 1, maxLength: 8 }), (parts) => {
        const counts = countTypes(parts.join(" "));
        expect(counts.get("inlineMath") ?? 0).toBe(0);
        expect(counts.get("strong") ?? 0).toBe(parts.filter((p) => p.startsWith("**")).length);
      }),
      { numRuns: 200 }
    );
  });

  it("空白で区切った数式は、数を保って解析する", () => {
    const partArb = fc.oneof(
      wordArb.map((text) => ({ source: text, math: false })),
      formulaArb.map((tex) => ({ source: `$${tex}$`, math: true }))
    );
    fc.assert(
      fc.property(fc.array(partArb, { minLength: 1, maxLength: 8 }), (parts) => {
        const counts = countTypes(parts.map((p) => p.source).join(" "));
        expect(counts.get("inlineMath") ?? 0).toBe(parts.filter((p) => p.math).length);
      }),
      { numRuns: 200 }
    );
  });
});
