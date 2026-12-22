/** リンクの宛先の種類 */
export type LinkTarget =
  /** 文書内の見出しへのリンク */
  | { kind: "anchor"; anchor: string }
  /** 既定の方法（VS Codeのリンク処理）で開くリンク */
  | { kind: "external" }
  /** ローカルファイルへのリンク。filePath はMarkdownに書かれた表記のまま（解決は拡張機能が行う） */
  | { kind: "local"; filePath: string; anchor?: string }
  /** 開かないリンク */
  | { kind: "none" };

const EXTERNAL_SCHEMES = new Set(["http", "https", "mailto"]);

/** Windowsのドライブ文字で始まる絶対パスか（Readonly表示ではバックスラッシュが %5C になる） */
export function isDrivePath(href: string): boolean {
  return /^[a-z]:([\\/]|%5c)/i.test(href);
}

export function classifyLink(href: string): LinkTarget {
  if (href === "") {
    return { kind: "none" };
  }
  if (href.startsWith("#")) {
    return { kind: "anchor", anchor: href };
  }
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(href)?.[1];
  if (scheme !== undefined && !isDrivePath(href)) {
    return EXTERNAL_SCHEMES.has(scheme.toLowerCase()) ? { kind: "external" } : { kind: "none" };
  }
  const hashIndex = href.indexOf("#");
  if (hashIndex === -1) {
    return { kind: "local", filePath: href, anchor: undefined };
  }
  return { kind: "local", filePath: href.slice(0, hashIndex), anchor: href.slice(hashIndex) };
}
