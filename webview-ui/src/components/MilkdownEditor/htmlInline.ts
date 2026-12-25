import type { Node } from "@milkdown/kit/prose/model";
import { analyzeInlineHtml, type InlineHtml } from "../../utilities/inlineHtml";
import { isBlockHtml } from "./htmlPlugin";
import { HTML_NODE } from "./replaceHtml";

/** 文中のHTMLのノード。位置は、取り出した範囲の先頭から数える */
export interface InlineHtmlNode extends Omit<InlineHtml, "partner"> {
  position: number;
  /** 対応する開始・終了タグの位置 */
  partner?: number;
}

/** 段落の唯一の子で、ブロックのHTMLか */
export function isHtmlBlock(paragraph: Node): boolean {
  const child = paragraph.childCount === 1 ? paragraph.firstChild : null;
  return (
    paragraph.type.name === "paragraph" &&
    child?.type.name === HTML_NODE &&
    isBlockHtml(child.attrs.value as string)
  );
}

/** 変わっていないブロックは同じノードのままなので、結果を使い回す */
const cache = new WeakMap<Node, readonly InlineHtmlNode[]>();

/** ブロックの中にある、文中のHTML。位置はブロックの開始位置から数える */
export function findInlineHtml(block: Node): readonly InlineHtmlNode[] {
  let found = cache.get(block);
  if (!found) {
    found = block.isTextblock ? analyzeTextblock(block) : analyzeChildren(block);
    cache.set(block, found);
  }
  return found;
}

function analyzeChildren(block: Node): InlineHtmlNode[] {
  const found: InlineHtmlNode[] = [];
  block.forEach((child, offset) => {
    if (child.isBlock) {
      found.push(...shift(findInlineHtml(child), offset + 1));
    }
  });
  return found;
}

function analyzeTextblock(block: Node): InlineHtmlNode[] {
  const parts = block.children.map((child) =>
    child.type.name === HTML_NODE ? (child.attrs.value as string) : null
  );
  if (parts.every((part) => part === null) || isHtmlBlock(block)) {
    return [];
  }
  const positions: number[] = [];
  block.forEach((_child, offset) => {
    positions.push(offset + 1);
  });
  return analyzeInlineHtml(parts).flatMap((item, index) =>
    item === null
      ? []
      : [
          {
            ...item,
            position: positions[index],
            partner: item.partner === undefined ? undefined : positions[item.partner],
          },
        ]
  );
}

export function shift(nodes: readonly InlineHtmlNode[], offset: number): InlineHtmlNode[] {
  return nodes.map((node) => ({
    ...node,
    position: node.position + offset,
    partner: node.partner === undefined ? undefined : node.partner + offset,
  }));
}

/** `position` にあるタグの、対応する相手の位置 */
export function findPartner(doc: Node, position: number): number | undefined {
  const $position = doc.resolve(position);
  const start = $position.before();
  const partner = findInlineHtml($position.parent).find(
    (node) => node.position === position - start
  )?.partner;
  return partner === undefined ? undefined : partner + start;
}
