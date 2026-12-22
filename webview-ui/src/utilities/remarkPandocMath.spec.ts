import type { Nodes } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { describe, expect, it } from "vitest";
import { remarkPandocMath } from "@/utilities/remarkPandocMath";

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkPandocMath);

function nodesOf(markdown: string, type: Nodes["type"]): string[] {
  const found: string[] = [];
  const visit = (node: Nodes) => {
    if (node.type === type) {
      found.push("value" in node ? node.value : "");
    }
    if ("children" in node) {
      node.children.forEach(visit);
    }
  };
  visit(parser.parse(markdown));
  return found;
}

describe("remarkPandocMath", () => {
  it.each([
    ["$x^2$", "x^2"],
    ["a $x$ b", "x"],
    ["cost $5$ today", "5"],
    ["$$x+y$$ inline", "x+y"],
  ])('"%s" をインライン数式にする', (markdown, tex) => {
    expect(nodesOf(markdown, "inlineMath")).toEqual([tex]);
  });

  it.each([
    "Lunch was $5 and dinner $10.",
    "$5 から $10",
    "costs $ 5 and $ 10",
    "a $x $ b",
    "\\$x$",
  ])('"%s" は数式にしない', (markdown) => {
    expect(nodesOf(markdown, "inlineMath")).toEqual([]);
  });

  it("数式にしない $ の間の装飾は解釈する", () => {
    expect(nodesOf("$5 と **太字** で $10", "strong")).toHaveLength(1);
    expect(nodesOf("$5 と **太字** で $10", "inlineMath")).toEqual([]);
  });

  it("数式にしない $ の後ろにある数式は解釈する", () => {
    expect(nodesOf("$5 と $y$", "inlineMath")).toEqual(["y"]);
  });

  it("$$ の行で囲んだ式はディスプレイ数式にする", () => {
    expect(nodesOf("$$\n# a\n$$", "math")).toEqual(["# a"]);
    expect(nodesOf("$$\n# a\n$$", "heading")).toEqual([]);
  });
});
