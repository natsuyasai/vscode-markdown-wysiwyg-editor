import { afterEach, describe, expect, it } from "vitest";
import { findAnchorTarget } from "@/utilities/findAnchorTarget";
import { getHeadingElements, locateHeading } from "@/utilities/headingElements";

describe("HTMLブロックの描画結果の中の見出し", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  function renderEditor(): void {
    document.body.innerHTML = `<div class="ProseMirror">
      <p><div data-html-preview><h2>Note</h2></div></p>
      <h2 id="first">Note</h2>
      <h2 id="second">Note</h2>
    </div>`;
  }

  it("アウトラインに載らないため、本文の見出しに含めない", () => {
    renderEditor();

    expect(getHeadingElements(document).map((heading) => heading.id)).toEqual(["first", "second"]);
  });

  it("本文の見出しの順番に数えない", () => {
    renderEditor();
    const second = document.querySelector("#second");

    expect(second && locateHeading(second)).toEqual({ index: 1, text: "Note" });
  });

  it("アウトラインと同じ連番のリンク先を探すときに数えない", () => {
    renderEditor();

    expect(findAnchorTarget("#note")?.id).toBe("first");
    expect(findAnchorTarget("#note-1")?.id).toBe("second");
  });

  it("本文に同じ見出しがなければ、リンク先にできる", () => {
    document.body.innerHTML = `<div class="ProseMirror"><div data-html-preview><h2>Html</h2></div></div>`;

    expect(findAnchorTarget("#html")?.textContent).toBe("Html");
  });
});
