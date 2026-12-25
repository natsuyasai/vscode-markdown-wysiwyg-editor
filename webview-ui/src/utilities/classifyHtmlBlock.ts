import type { Nodes } from "hast";
import { sanitizeHtml } from "./sanitizeHtml";

/**
 * HTMLブロックの表示方法
 * - preview: 描画結果
 * - fragment: 空行で分断された開始・終了タグ。単独では描画できないため、タグの名札
 * - source: 描画しても何も見えないもの（コメント、script、iframeなど）。ソースのまま
 */
export type HtmlBlockKind = "preview" | "fragment" | "source";

export function classifyHtmlBlock(html: string): HtmlBlockKind {
  const tree = sanitizeHtml(html.replace(STYLE_ELEMENT, ""));
  if (hasVisibleContent(tree, { ignoreSummary: true })) {
    return "preview";
  }
  if (hasUnpairedTag(html)) {
    return "fragment";
  }
  return hasVisibleContent(tree, { ignoreSummary: false }) ? "preview" : "source";
}

/** 無害化ではタグだけが外れて中のCSSが文字として残るため、見えるものがあるかを調べる前に除く */
const STYLE_ELEMENT = /<style\b[\s\S]*?(?:<\/style\s*>|$)/gi;

function hasVisibleContent(node: Nodes, options: { ignoreSummary: boolean }): boolean {
  if (node.type === "text") {
    return node.value.trim() !== "";
  }
  if (node.type === "element") {
    if (node.tagName === "hr" || node.tagName === "input") {
      return true;
    }
    if (node.tagName === "img") {
      return Boolean(node.properties.src);
    }
    if (node.tagName === "summary" && options.ignoreSummary) {
      return false;
    }
  }
  return "children" in node && node.children.some((child) => hasVisibleContent(child, options));
}

const VOID_TAGS = new Set(
  "area base br col embed hr img input link meta param source track wbr".split(" ")
);

/** 中のタグが解釈されない部分（コメントと、中身が文字列として扱われる要素） */
const OPAQUE_PARTS =
  /<!--[\s\S]*?(?:-->|$)|<(script|style|textarea|title|iframe|noframes)\b[\s\S]*?(?:<\/\1\s*>|$)/gi;

const TAG = /<(\/?)([a-z][a-z0-9-]*)(?:"[^"]*"|'[^']*'|[^"'<>])*>/gi;

/** 対になっていない開始タグか終了タグがあるか */
function hasUnpairedTag(html: string): boolean {
  const open: string[] = [];
  for (const [, slash, name] of html.replace(OPAQUE_PARTS, "").matchAll(TAG)) {
    const tagName = name.toLowerCase();
    if (VOID_TAGS.has(tagName)) {
      continue;
    }
    if (slash === "") {
      open.push(tagName);
    } else if (open.pop() !== tagName) {
      return true;
    }
  }
  return open.length > 0;
}
