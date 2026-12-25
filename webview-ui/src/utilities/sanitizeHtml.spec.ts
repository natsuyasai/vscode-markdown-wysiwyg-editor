import { describe, expect, it } from "vitest";
import { sanitizeHtml } from "@/utilities/sanitizeHtml";

describe("sanitizeHtml", () => {
  it("対になっていないサロゲートが続くHTMLでも、例外にならず要素として読み込む", () => {
    const [child] = sanitizeHtml("<div>前\uDC00\uDC00後</div>").children;

    expect(child).toMatchObject({ type: "element", tagName: "div" });
  });
});
