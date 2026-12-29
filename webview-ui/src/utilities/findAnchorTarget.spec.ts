import { afterEach, describe, expect, it } from "vitest";
import { findAnchorTarget } from "@/utilities/findAnchorTarget";

function renderViewer(html: string): HTMLElement {
  const viewer = document.createElement("div");
  viewer.className = "markdown-viewer";
  viewer.innerHTML = html;
  document.body.append(viewer);
  return viewer;
}

describe("findAnchorTarget", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("見出しのIDを指すアンカーで、見出しを返す", () => {
    const viewer = renderViewer('<h2 id="はじめに">はじめに</h2>');

    expect(findAnchorTarget("#はじめに")).toBe(viewer.querySelector("h2"));
  });

  it("大文字を含むアンカーでも、見出しを返す", () => {
    const viewer = renderViewer('<h2 id="getting-started">Getting Started</h2>');

    expect(findAnchorTarget("#Getting-Started")).toBe(viewer.querySelector("h2"));
  });

  it("HTMLで書いた、大文字を含むidの要素を返す", () => {
    const viewer = renderViewer('<a id="Section1"></a><p>本文</p>');

    expect(findAnchorTarget("#Section1")).toBe(viewer.querySelector("a"));
  });

  it("HTMLで書いた、nameを持つアンカーを返す", () => {
    const viewer = renderViewer('<a name="legacy"></a><p>本文</p>');

    expect(findAnchorTarget("#legacy")).toBe(viewer.querySelector("a"));
  });

  it("移動先がなければ undefined を返す", () => {
    renderViewer('<h2 id="a">A</h2>');

    expect(findAnchorTarget("#missing")).toBeUndefined();
    expect(findAnchorTarget("#")).toBeUndefined();
  });
});
