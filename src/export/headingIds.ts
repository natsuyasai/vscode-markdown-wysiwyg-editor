import { type Token, type Tokens } from "marked";

/** 見出しのトークン。idは文書全体を走査してから決まる */
export type HeadingToken = Tokens.Heading & { id?: string };

/**
 * 見出しのテキストからIDを作る。
 * WebView側の generateHeadingId（webview-ui/src/utilities/extractHeadings.ts）と同じ規則にする。
 */
function generateHeadingId(text: string): string {
  return (
    text
      .toLowerCase()
      // 文字（どの言語でも）・数字・`_`・`-`・空白だけを残す（GitHubの見出しのIDと同じ考え方）
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\s-]/gu, "")
      .replace(/\s+/g, "-")
      .replace(/-+$/, "")
  );
}

/**
 * 文字参照を戻す。名前による参照は、IDに残る文字（空白）だけを区別すればよいため、
 * それ以外（&amp; &copy; など）はIDの作成で取り除かれる記号にする。
 */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z][a-z\d]*);/gi, (entity, name: string) => {
    if (!name.startsWith("#")) {
      return /^(?:nbsp|ensp|emsp|thinsp)$/.test(name) ? " " : "&";
    }
    const hex = name[1].toLowerCase() === "x";
    const code = parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

/** 装飾を除いた表示テキスト。画像の代替テキストと脚注の参照は含めない */
function plainText(tokens: Token[]): string {
  return tokens
    .map((token) => {
      switch (token.type) {
        case "image":
        case "br":
        case "footnoteRef":
          return "";
        case "codespan":
        case "html":
        case "inlineMath":
          return (token as Tokens.Generic).text as string;
        default: {
          const { tokens: children, text } = token as Tokens.Generic;
          return children ? plainText(children) : decodeEntities(text as string);
        }
      }
    })
    .join("");
}

/**
 * 見出しのトークンへ、文書順に呼ばれることを前提にIDを振る関数を作る。
 * 同じIDになる見出しには、アウトラインと同じく連番を付ける。
 * IDにできる文字がない見出しにはIDを付けない。
 */
export function createHeadingIdAssigner(prefix: string) {
  const usedIds = new Set<string>();
  const assignedIds = new Set<string>();
  const assign = (heading: HeadingToken): void => {
    const text = plainText(heading.tokens).trim();
    if (text === "") {
      return;
    }
    const baseId = generateHeadingId(text);
    // 「A」「A」「A 1」のように、連番を付けたIDがほかの見出しと重なることがあるため、空いている番号を探す
    let id = baseId;
    for (let number = 1; usedIds.has(id); number++) {
      id = `${baseId}-${String(number)}`;
    }
    usedIds.add(id);
    if (id !== "") {
      assignedIds.add(id);
      heading.id = `${prefix}${id}`;
    }
  };
  return { assign, assignedIds };
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** HTML中の、見出しを指すページ内リンクに、見出しのIDと同じ接頭辞を付ける */
export function prefixHeadingLinks(
  html: string,
  headingIds: ReadonlySet<string>,
  prefix: string
): string {
  return html.replace(
    /(<a\s(?:[^>]*?\s)?href=)(["'])#(.*?)\2/gi,
    (link, head: string, quote: string, target: string) =>
      headingIds.has(safeDecode(target)) ? `${head}${quote}#${prefix}${target}${quote}` : link
  );
}
