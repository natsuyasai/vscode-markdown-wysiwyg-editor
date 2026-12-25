import { generateHeadingId } from "./extractHeadings";
import { isInHtmlPreview } from "./headingElements";

const HEADINGS = "h1, h2, h3, h4, h5, h6";

/** アウトラインと同じ規則・連番のIDを持つ見出しを探す */
function findByOutlineId(headings: readonly Element[], id: string): Element | undefined {
  const counts = new Map<string, number>();
  return headings.find((heading) => {
    const text = (heading.textContent ?? "").trim();
    if (text === "" || isInHtmlPreview(heading)) {
      return false;
    }
    const baseId = generateHeadingId(text);
    const count = counts.get(baseId) ?? 0;
    counts.set(baseId, count + 1);
    return (count > 0 ? `${baseId}-${String(count)}` : baseId) === id;
  });
}

function decodeAnchor(anchor: string): string {
  const id = anchor.replace(/^#/, "");
  try {
    return decodeURIComponent(id);
  } catch {
    // 不正なパーセントエンコーディングは、そのまま扱う
    return id;
  }
}

/** `#見出し` の移動先の要素を返す */
export function findAnchorTarget(anchor: string): Element | undefined {
  const id = decodeAnchor(anchor).toLowerCase().replace(/\s+/g, "-");
  if (id === "") {
    return undefined;
  }
  const editor = document.querySelector(".ProseMirror");
  const root = editor ?? document.querySelector(".markdown-viewer") ?? document.body;
  const headings = [...root.querySelectorAll(HEADINGS)];
  const byElementId = document.getElementById(id) ?? undefined;
  const byOutlineId = findByOutlineId(headings, id);
  // 編集領域の見出し要素のidは、アウトラインと規則が異なる
  return (
    (editor ? (byOutlineId ?? byElementId) : (byElementId ?? byOutlineId)) ??
    headings.find((heading) => heading.textContent?.toLowerCase().replace(/\s+/g, "-") === id)
  );
}
