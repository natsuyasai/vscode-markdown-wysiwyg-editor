import type { HeadingItem } from "@/utilities/extractHeadings";
import { isInHtmlPreview } from "@/utilities/headingElements";

export function scrollToHeadingInEditor(
  container: HTMLElement | null,
  headings: HeadingItem[],
  id: string
): void {
  if (container === null) {
    return;
  }

  const index = headings.findIndex((heading) => heading.id === id);
  if (index === -1) {
    return;
  }

  // 空の見出しとHTMLの見出しはアウトラインに載らないので、対応付けでも数えない
  const headingElements = [...container.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter(
    (element) => (element.textContent ?? "").trim() !== "" && !isInHtmlPreview(element)
  );
  const target = headingElements[index];
  if (target === undefined) {
    return;
  }

  target.scrollIntoView({ behavior: "smooth" });
}
