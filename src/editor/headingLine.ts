import { Marked, type Token, type Tokens } from "marked";
import { stripFrontmatter } from "../export/frontmatter";
import { createHeadingIdAssigner, type HeadingToken } from "../export/headingIds";

/** `#…` を、見出しのIDと比べられる形にする（WebViewの移動先の判定と同じ） */
function normalizeAnchor(anchor: string): string {
  let id = anchor.replace(/^#/, "");
  try {
    id = decodeURIComponent(id);
  } catch {
    // 不正なパーセントエンコーディングは、そのまま扱う
  }
  return id.toLowerCase().replace(/\s+/g, "-");
}

function countLines(text: string): number {
  return text.split("\n").length - 1;
}

/**
 * アンカーが指す見出しの行（0始まり）を返す。見つからなければ undefined。
 * 見出しのIDは、アウトライン・エクスポートと同じ規則と連番で決める。
 */
export function findHeadingLine(markdown: string, anchor: string): number | undefined {
  const lfText = markdown.replace(/\r\n/g, "\n");
  const body = stripFrontmatter(lfText);
  const target = normalizeAnchor(anchor);
  const instance = new Marked({ gfm: true });
  const assigner = createHeadingIdAssigner("");

  let line = countLines(lfText) - countLines(body);
  // 脚注の参照は、見出しのIDに含めない
  for (const token of instance.lexer(body.replace(/\[\^[^\]\s]+\](?!:)/g, ""))) {
    const headings: Tokens.Heading[] = [];
    void instance.walkTokens([token], (child: Token) => {
      if (child.type === "heading") {
        headings.push(child as Tokens.Heading);
      }
    });
    // リストや引用の中の見出しは、ブロック内の位置を順に探す
    let offset = 0;
    for (const heading of headings as HeadingToken[]) {
      const firstLine = heading.raw.split("\n")[0].trim();
      const found = token.raw.indexOf(firstLine, offset);
      offset = found === -1 ? offset : found;
      assigner.assign(heading);
      if (heading.id === target) {
        return line + countLines(token.raw.slice(0, offset));
      }
      offset += firstLine.length;
    }
    line += countLines(token.raw);
  }
  return undefined;
}
