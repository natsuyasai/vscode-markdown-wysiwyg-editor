import type { Heading, Root, RootContent } from "mdast";
import { toString } from "mdast-util-to-string";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { remarkPandocMath } from "./remarkPandocMath";

export type HeadingItem = {
  level: number;
  text: string;
  id: string;
};

export function generateHeadingId(text: string): string {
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
 * 見出しのテキストからIDを決める関数を作る。文書順に呼ぶこと。
 * 同じIDになる見出しには連番を付ける。「A」「A」「A 1」のように、連番を付けたIDが
 * ほかの見出しと重なることがあるため、空いている番号を探す。
 * 拡張機能側の createHeadingIdAssigner（src/export/headingIds.ts）と同じ規則にする。
 */
export function createHeadingIdGenerator(): (text: string) => string {
  const usedIds = new Set<string>();
  return (text) => {
    const baseId = generateHeadingId(text);
    let id = baseId;
    for (let number = 1; usedIds.has(id); number++) {
      id = `${baseId}-${number}`;
    }
    usedIds.add(id);
    return id;
  };
}

// アウトライン・Readonly表示・編集モードで同じ解釈になるよう、CommonMark + GFM + 数式のパーサを使う
const markdownParser = unified().use(remarkParse).use(remarkGfm).use(remarkPandocMath);

/** 見出しノードの表示テキスト。装飾（強調・リンク・コード）は除く。画像の代替テキストは含めない */
function headingText(node: Heading): string {
  return toString(node, { includeImageAlt: false }).trim();
}

function collectHeadingNodes(nodes: readonly RootContent[], found: Heading[]): void {
  for (const node of nodes) {
    if (node.type === "heading") {
      found.push(node);
    } else if ("children" in node) {
      collectHeadingNodes(node.children, found);
    }
  }
}

export interface OutlineHeading {
  node: Heading;
  item: HeadingItem;
}

/**
 * mdastから、アウトラインに載せる見出しを文書順に取り出す
 * - 空の見出しは含めない
 * - 同じテキストの見出しには連番付きのIDを振る
 * - HTMLで書いた見出し（<h2>）はmdast上では見出しでないため含まれない
 */
export function collectOutlineHeadings(tree: Root): OutlineHeading[] {
  const nodes: Heading[] = [];
  collectHeadingNodes(tree.children, nodes);

  const nextId = createHeadingIdGenerator();
  const outline: OutlineHeading[] = [];
  for (const node of nodes) {
    const text = headingText(node);
    if (text === "") {
      continue;
    }
    outline.push({ node, item: { level: node.depth, text, id: nextId(text) } });
  }
  return outline;
}

/** Markdownの見出しを、CommonMark（remark-parse + remark-gfm）の解釈に従って抽出する */
export function extractHeadings(markdown: string): HeadingItem[] {
  const tree = markdownParser.parse(markdown);
  return collectOutlineHeadings(tree).map(({ item }) => item);
}
