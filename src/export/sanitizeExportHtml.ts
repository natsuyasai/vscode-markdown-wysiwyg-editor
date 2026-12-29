import { parse, serialize, serializeOuter, type DefaultTreeAdapterTypes } from "parse5";
import { escapeHtml } from "./escapeHtml";

type ParentNode = DefaultTreeAdapterTypes.ParentNode;
type ChildNode = DefaultTreeAdapterTypes.ChildNode;
type Element = DefaultTreeAdapterTypes.Element;

/**
 * 取り除く要素。
 * - スクリプトやプラグインを実行するもの（script・object・embed・applet）
 * - 文書全体の動作を変えるもの（base・meta・link・frame・frameset）
 * - SVGの属性を書き換えて、リンク先をスクリプトにできるもの（animate など）
 */
const REMOVED_ELEMENTS: ReadonlySet<string> = new Set([
  "script",
  "object",
  "embed",
  "applet",
  "base",
  "meta",
  "link",
  "frame",
  "frameset",
  "animate",
  "animatemotion",
  "animatetransform",
  "set",
]);

/** URLを値に持つ属性 */
const URL_ATTRIBUTES: ReadonlySet<string> = new Set([
  "href",
  "src",
  "action",
  "formaction",
  "poster",
  "data",
  "background",
  "ping",
]);

/** スクリプトを実行できるURLのスキーム */
const SCRIPT_SCHEMES: ReadonlySet<string> = new Set(["javascript", "vbscript", "data"]);

/** 無害化をやり直す上限（書き出したHTMLを読み直して、取り除くものがなくなるまで繰り返す） */
const MAX_PASSES = 5;

function isElement(node: ChildNode | ParentNode): node is Element {
  return "tagName" in node;
}

/** URLのスキーム（小文字）。ブラウザと同じく、先頭の空白・制御文字と、途中のタブ・改行を無視する */
function schemeOf(url: string): string | undefined {
  // eslint-disable-next-line no-control-regex -- ブラウザがURLから取り除く制御文字を、同じように取り除く
  const normalized = url.replace(/[\t\n\r]/g, "").replace(/^[\u0000-\u0020]+/, "");
  return /^([a-z][a-z0-9+.-]*):/i.exec(normalized)?.[1].toLowerCase();
}

function isScriptUrl(element: Element, attributeName: string, value: string): boolean {
  const scheme = schemeOf(value);
  if (scheme === undefined || !SCRIPT_SCHEMES.has(scheme)) {
    return false;
  }
  // 埋め込んだ画像（data:image/…）は、imgのsrcに限って残す
  const isEmbeddedImage =
    scheme === "data" &&
    element.tagName === "img" &&
    attributeName === "src" &&
    /^\s*data:image\//i.test(value);
  return !isEmbeddedImage;
}

/** 属性を取り除いたら true を返す */
function removeScriptAttributes(element: Element): boolean {
  const kept = element.attrs.filter(({ name, value }) => {
    const lowerName = name.toLowerCase();
    // `xlink:href` は、名前空間によって `href` か `xlink:href` になる
    const localName = lowerName.slice(lowerName.indexOf(":") + 1);
    if (lowerName.startsWith("on") || lowerName === "srcdoc") {
      return false;
    }
    return !(URL_ATTRIBUTES.has(localName) && isScriptUrl(element, localName, value));
  });
  const changed = kept.length !== element.attrs.length;
  element.attrs = kept;
  return changed;
}

/** 子孫から、スクリプトを実行する要素と属性を取り除く。取り除いたものがあれば true を返す */
function removeScripts(parent: ParentNode): boolean {
  let changed = false;
  parent.childNodes = parent.childNodes.filter((child) => {
    if (!isElement(child)) {
      return true;
    }
    if (REMOVED_ELEMENTS.has(child.tagName.toLowerCase())) {
      changed = true;
      return false;
    }
    changed = removeScriptAttributes(child) || changed;
    changed = removeScripts(child) || changed;
    if ("content" in child) {
      changed = removeScripts(child.content) || changed;
    }
    return true;
  });
  return changed;
}

function findChild(parent: ParentNode, tagName: string): Element | undefined {
  return parent.childNodes.filter(isElement).find((child) => child.tagName === tagName);
}

/**
 * エクスポートするHTMLの本文から、スクリプトを実行する要素・属性・URLを取り除く。
 *
 * 文書に書かれたHTMLは、エクスポートしたHTMLを開いたブラウザでそのまま解釈される。
 * 他人が書いたMarkdownをエクスポートしても、スクリプトが動かないようにする。
 * - 取り除くものがなければ、入力をそのまま返す（出力を1文字も変えない）
 * - 外部のページの埋め込み（http(s)のiframe）、class・style・id は残す
 * - ブラウザと同じ規則（HTML Standard）で解釈して判定する。書き出したHTMLも読み直して確かめる
 */
export function sanitizeExportHtml(html: string): string {
  let current = html;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    // 実際の出力と同じく、bodyの中の要素の子として解釈する
    const document = parse(`<!DOCTYPE html><html><head></head><body><article>${current}`);
    const root = findChild(document, "html");
    const body = root && findChild(root, "body");
    const article = body && findChild(body, "article");
    if (!root || !body || !article) {
      break;
    }
    // `<html onclick>` や `<body onload>` と書くと、文書のhtml・body要素に属性が付く
    const changesDocument = root.attrs.length > 0 || body.attrs.length > 0;
    // `</template>` は、Shadow DOM用の出力でテンプレートを途中で閉じる
    const closesTemplate = /<\/template/i.test(current);
    if (!removeScripts(body) && !changesDocument && !closesTemplate) {
      return current;
    }
    const outside = body.childNodes.filter((child) => child !== article);
    current = serialize(article) + outside.map((child) => serializeOuter(child)).join("");
  }
  // 解釈のたびに結果が変わる異常な入力は、HTMLとして出力しない
  return `<pre>${escapeHtml(html)}</pre>`;
}
