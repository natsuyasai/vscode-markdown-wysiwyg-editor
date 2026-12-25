import type { Element } from "hast";
import { BLOCK_TAGS } from "./htmlTags";
import { sanitizeHtml, sanitizeUrl } from "./sanitizeHtml";

export interface HtmlTag {
  /** 小文字にしたタグ名 */
  name: string;
  isClosing: boolean;
}

/** 開始・終了タグの間に付ける要素。属性は無害化済み */
export interface HtmlWrapper {
  tagName: string;
  attributes: Record<string, string>;
}

/**
 * 文中のHTMLの表示方法
 * - tag: 対応する相手と組になって、間を描画する。タグは普段は隠す
 * - break: 改行として描画する
 * - image: 画像として描画する
 * - label: 描画できないタグ。名札として常に見せる
 * - source: 描画しても見えないもの（コメントなど）。ソースのまま見せる
 */
export type InlineHtmlKind = "tag" | "break" | "image" | "label" | "source";

export interface InlineHtml {
  kind: InlineHtmlKind;
  /** 対応する開始・終了タグの、並びの中での位置 */
  partner?: number;
  /** kind が tag の開始タグだけが持つ */
  wrapper?: HtmlWrapper;
}

const TAG = /^<(\/?)([a-z][a-z0-9-]*)(?=[\s/>])[\s\S]*>$/i;

export function parseTag(html: string): HtmlTag | undefined {
  const match = TAG.exec(html);
  return match ? { name: match[2].toLowerCase(), isClosing: match[1] !== "" } : undefined;
}

/** 属性と書き方を変えずに、タグ名だけを変える */
export function renameTag(tag: string, name: string): string {
  return tag.replace(/^(<\/?)[a-z][a-z0-9-]*/i, (_match, start: string) => start + name);
}

/** 文中で使えて、無害化で許可されるタグか */
export function isAllowedInlineTag(name: string): boolean {
  return !BLOCK_TAGS.has(name) && sanitizedElement(`<${name}>`, name) !== undefined;
}

/** 同じ段落の子の並び（HTML以外はnull）から、それぞれの表示方法を決める */
export function analyzeInlineHtml(parts: readonly (string | null)[]): (InlineHtml | null)[] {
  const tags = parts.map((part) => (part === null ? undefined : parseTag(part)));
  const items = parts.map((part, index) =>
    part === null ? null : analyzeSingle(part, tags[index])
  );
  for (const [open, close] of pairTags(tags)) {
    const wrapper = hasVisibleItem(items.slice(open + 1, close))
      ? createWrapper(parts[open] ?? "", tags[open]?.name ?? "")
      : undefined;
    const kind = wrapper ? "tag" : "label";
    items[open] = { kind, partner: close, wrapper };
    items[close] = { kind, partner: open };
  }
  return items;
}

/** HTMLと同じく、終了タグは同じ名前の直前の開始タグに対応させる。間に残った開始タグは対応なしにする。戻り値は内側の組から順に並ぶ */
function pairTags(tags: readonly (HtmlTag | undefined)[]): [number, number][] {
  const open: { name: string; index: number }[] = [];
  const pairs: [number, number][] = [];
  tags.forEach((tag, index) => {
    if (!tag) {
      return;
    }
    if (!tag.isClosing) {
      open.push({ name: tag.name, index });
      return;
    }
    const at = open.findLastIndex(({ name }) => name === tag.name);
    if (at >= 0) {
      pairs.push([open[at].index, index]);
      open.length = at;
    }
  });
  return pairs;
}

function hasVisibleItem(items: readonly (InlineHtml | null)[]): boolean {
  return items.some((item) => item === null || item.kind === "break" || item.kind === "image");
}

function analyzeSingle(html: string, tag: HtmlTag | undefined): InlineHtml {
  if (tag === undefined) {
    return { kind: "source" };
  }
  if (tag.name === "br" && !tag.isClosing) {
    return { kind: "break" };
  }
  if (tag.name === "img" && !tag.isClosing) {
    return { kind: sanitizedElement(html, "img")?.properties.src ? "image" : "source" };
  }
  return { kind: "label" };
}

function sanitizedElement(html: string, name: string): Element | undefined {
  const [child] = sanitizeHtml(html).children;
  return child?.type === "element" && child.tagName === name ? child : undefined;
}

const MAX_CACHED_WRAPPERS = 1000;
const wrapperCache = new Map<string, HtmlWrapper | undefined>();

/** 無害化は重く、同じタグが何度も現れるため、結果を使い回す */
function createWrapper(html: string, name: string): HtmlWrapper | undefined {
  if (!wrapperCache.has(html)) {
    if (wrapperCache.size >= MAX_CACHED_WRAPPERS) {
      wrapperCache.clear();
    }
    wrapperCache.set(html, buildWrapper(html, name));
  }
  return wrapperCache.get(html);
}

function buildWrapper(html: string, name: string): HtmlWrapper | undefined {
  const element = BLOCK_TAGS.has(name) ? undefined : sanitizedElement(html, name);
  if (!element) {
    return undefined;
  }
  const attributes: Record<string, string> = {};
  for (const [property, value] of Object.entries(element.properties)) {
    if (value === null || value === undefined || value === false) {
      continue;
    }
    const attribute = attributeName(property);
    const text = value === true ? "" : Array.isArray(value) ? value.join(" ") : String(value);
    const safe = toSafeValue(attribute, text);
    if (safe === undefined) {
      return undefined;
    }
    if (safe !== "" || value === true) {
      attributes[attribute] = safe;
    }
  }
  return { tagName: name, attributes };
}

/** 構文木の属性名を、HTMLの属性名にする */
function attributeName(property: string): string {
  if (property === "className") {
    return "class";
  }
  if (property === "htmlFor") {
    return "for";
  }
  return /^(?:aria|data)[A-Z]/.test(property)
    ? property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
    : property.toLowerCase();
}

/** 属性に付けてよい値。付けると中身が見えなくなる場合はundefined */
function toSafeValue(attribute: string, value: string): string | undefined {
  switch (attribute) {
    case "href":
    case "src":
    case "cite":
    case "longdesc":
      return sanitizeUrl(value, attribute);
    case "style":
      return toSafeStyle(value);
    default:
      return value;
  }
}

function toSafeStyle(value: string): string | undefined {
  const { style } = document.createElement("span");
  style.cssText = value;
  if (style.display === "none" || style.visibility === "hidden") {
    return undefined;
  }
  // 画面に固定する指定で、エディタの操作部品に重ならないようにする
  style.removeProperty("position");
  return style.cssText;
}
