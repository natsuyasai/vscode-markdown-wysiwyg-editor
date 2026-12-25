/**
 * `/…`、`\…`（UNCを含む）、`C:\…` / `C:/…` のような絶対パスか
 * Markdownの解析で、先頭のバックスラッシュは `%5C` にエンコードされて渡ってくる
 */
function isAbsolutePath(src: string): boolean {
  return /^([\\/]|%5C|[A-Za-z]:[\\/])/i.test(src);
}

/** 画像の参照先を、WebViewで表示できるURIにする。相対パスだけを文書のディレクトリで解決する */
export function resolveImagePath(src: string, baseUri: string): string {
  if (!src) return src;
  // 外部URL、data URL、vscode-webviewスキーム等はそのまま
  if (
    src.startsWith("http://") ||
    src.startsWith("https://") ||
    src.startsWith("data:") ||
    src.startsWith("vscode-webview:")
  ) {
    return src;
  }
  // 絶対パスは拡張機能が表示用URIへ変換する（変換されなかったものは編集モードと同じく触らない）
  if (baseUri && !isAbsolutePath(src)) {
    const normalizedBaseUri = baseUri.endsWith("/") ? baseUri : `${baseUri}/`;
    return `${normalizedBaseUri}${src}`;
  }
  return src;
}
