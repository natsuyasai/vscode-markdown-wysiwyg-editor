import { escapeHtml } from "./escapeHtml";
import { getExtensionStyles } from "./extensionStyles";
import { getThemeVariables, type ExportTheme } from "./themeColors";

/**
 * style要素の中に書くCSSで、要素を閉じる `</style` を無効にする。
 * （CSSの中では `\/` は `/` と同じ意味のため、スタイルは変わらない）
 */
function escapeStyleText(css: string): string {
  return css.replace(/<\/(?=style)/gi, "<\\/");
}

export function generateHtmlDocument(
  content: string,
  title: string,
  theme: ExportTheme,
  customCss?: string
): string {
  const styles = getStyles(theme);
  const customCssBlock = customCss ? `\n  <style>\n${escapeStyleText(customCss)}\n  </style>` : "";

  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <style>
${styles}
  </style>${customCssBlock}
</head>
<body class="${theme}">
  <article class="markdown-body">
${content}
  </article>
</body>
</html>`;
}

export function generateScopedHtmlDocument(
  content: string,
  title: string,
  theme: ExportTheme,
  useShadowDom: boolean,
  customCss?: string
): string {
  if (useShadowDom) {
    return generateShadowDomHtml(content, title, theme, customCss);
  }
  return generateCssScopedHtml(content, title, theme, customCss);
}

function generateCssScopedHtml(
  content: string,
  title: string,
  theme: ExportTheme,
  customCss?: string
): string {
  const styles = getScopedStyles(theme);
  const customCssBlock = customCss ? `\n  <style>\n${escapeStyleText(customCss)}\n  </style>` : "";

  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <style>
${styles}
  </style>${customCssBlock}
</head>
<body>
  <div class="mwe-content">
    <article class="markdown-body">
${content}
    </article>
  </div>
</body>
</html>`;
}

/**
 * テンプレートをShadow DOMへ展開するスクリプト。
 * ページ内リンクはShadow DOM内の要素に届かないため、クリックとURLのハッシュを自前で処理する。
 */
const SHADOW_DOM_SCRIPT = `    (() => {
      const host = document.getElementById('mwe-shadow-host');
      const shadow = host.attachShadow({ mode: 'open' });
      const template = document.getElementById('mwe-template');
      shadow.appendChild(template.content.cloneNode(true));

      const findTarget = (hash) => {
        const names = [hash.slice(1)];
        try {
          names.push(decodeURIComponent(names[0]));
        } catch {}
        for (const name of names.filter(Boolean)) {
          const target =
            shadow.getElementById(name) || shadow.querySelector('a[name="' + CSS.escape(name) + '"]');
          if (target) {
            return target;
          }
        }
        return null;
      };
      const jumpToHash = () => findTarget(location.hash)?.scrollIntoView();

      shadow.addEventListener('click', (event) => {
        const link = event.target.closest('a[href^="#"]');
        if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) {
          return;
        }
        const hash = link.getAttribute('href');
        const target = findTarget(hash);
        if (target) {
          event.preventDefault();
          history.pushState(null, '', hash);
          target.scrollIntoView();
        }
      });
      window.addEventListener('hashchange', jumpToHash);
      jumpToHash();
    })();`;

function generateShadowDomHtml(
  content: string,
  title: string,
  theme: ExportTheme,
  customCss?: string
): string {
  const styles = getShadowDomStyles(theme);
  const customCssBlock = customCss
    ? `\n    <style>\n${escapeStyleText(customCss)}\n    </style>`
    : "";

  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
</head>
<body>
  <div id="mwe-shadow-host"></div>
  <template id="mwe-template">
    <style>
${styles}
    </style>${customCssBlock}
    <article class="markdown-body">
${content}
    </article>
  </template>
  <script>
${SHADOW_DOM_SCRIPT}
  </script>
</body>
</html>`;
}

function getStyles(theme: ExportTheme): string {
  return `${getThemeVariables(theme, "body")}
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      padding: 0;
      background-color: var(--mwe-background);
      color: var(--mwe-foreground);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji";
      font-size: 16px;
      line-height: 1.6;
    }

    .markdown-body {
      max-width: 980px;
      margin: 0 auto;
      padding: 45px;
    }

    @media (max-width: 767px) {
      .markdown-body {
        padding: 15px;
      }
    }

    /* Headings */
    h1, h2, h3, h4, h5, h6 {
      margin-top: 24px;
      margin-bottom: 16px;
      font-weight: 600;
      line-height: 1.25;
      color: var(--mwe-heading);
    }

    h1 {
      font-size: 2em;
      padding-bottom: 0.3em;
      border-bottom: 1px solid var(--mwe-border);
    }

    h2 {
      font-size: 1.5em;
      padding-bottom: 0.3em;
      border-bottom: 1px solid var(--mwe-border);
    }

    h3 { font-size: 1.25em; }
    h4 { font-size: 1em; }
    h5 { font-size: 0.875em; }
    h6 { font-size: 0.85em; color: var(--mwe-muted-foreground); }

    /* Paragraphs */
    p {
      margin-top: 0;
      margin-bottom: 16px;
    }

    /* Links */
    a {
      color: var(--mwe-link);
      text-decoration: none;
    }

    a:hover {
      text-decoration: underline;
    }

    /* Lists */
    ul, ol {
      margin-top: 0;
      margin-bottom: 16px;
      padding-left: 2em;
    }

    li {
      margin-top: 0.25em;
    }

    li + li {
      margin-top: 0.25em;
    }

    /* Task lists: 中黒の代わりにチェックボックスを置く */
    ul > li.task-list-item {
      list-style-type: none;
    }

    ul > li.task-list-item > input[type="checkbox"],
    ul > li.task-list-item > p:first-child > input[type="checkbox"] {
      margin: 0 0.4em 0 -1.4em;
    }

    /* Blockquotes */
    blockquote {
      margin: 0 0 16px 0;
      padding: 0 1em;
      color: var(--mwe-muted-foreground);
      border-left: 0.25em solid var(--mwe-blockquote-border);
      background-color: var(--mwe-blockquote-background);
    }

    blockquote > :first-child {
      margin-top: 0;
    }

    blockquote > :last-child {
      margin-bottom: 0;
    }

    /* Code */
    code {
      padding: 0.2em 0.4em;
      margin: 0;
      font-size: 85%;
      background-color: var(--mwe-code-background);
      border-radius: 6px;
      font-family: ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, Liberation Mono, monospace;
    }

    pre {
      margin-top: 0;
      margin-bottom: 16px;
      padding: 16px;
      overflow: auto;
      font-size: 85%;
      line-height: 1.45;
      background-color: var(--mwe-code-background);
      border-radius: 6px;
    }

    pre code {
      padding: 0;
      margin: 0;
      font-size: 100%;
      background-color: transparent;
      border-radius: 0;
    }

    /* Tables */
    table {
      border-spacing: 0;
      border-collapse: collapse;
      margin-top: 0;
      margin-bottom: 16px;
      width: max-content;
      max-width: 100%;
      overflow: auto;
    }

    th, td {
      padding: 6px 13px;
      border: 1px solid var(--mwe-border);
    }

    /* 配置の指定がない見出しは、編集画面と同じく左寄せにする */
    th:not([align]) {
      text-align: left;
    }

    th {
      font-weight: 600;
      background-color: var(--mwe-table-header-background);
    }

    tr:nth-child(even) {
      background-color: var(--mwe-table-row-even-background);
    }

    /* Horizontal rules */
    hr {
      height: 0.25em;
      padding: 0;
      margin: 24px 0;
      background-color: var(--mwe-border);
      border: 0;
    }

    /* Images */
    img {
      max-width: 100%;
      height: auto;
      box-sizing: content-box;
    }

    /* Strong and emphasis */
    strong {
      font-weight: 600;
    }

    em {
      font-style: italic;
    }

    del {
      text-decoration: line-through;
    }

    /* Details/Summary */
    details {
      margin-bottom: 16px;
    }

    summary {
      cursor: pointer;
      font-weight: 600;
    }

    details[open] summary {
      margin-bottom: 8px;
    }

    /* Print styles */
    @media print {
      .markdown-body {
        max-width: none;
        padding: 20px;
      }
    }
${getExtensionStyles(theme)}`;
}

function getElementStyles(theme: ExportTheme): string {
  return `
    .markdown-body {
      max-width: 980px;
      margin: 0 auto;
      padding: 45px;
    }

    @media (max-width: 767px) {
      .markdown-body {
        padding: 15px;
      }
    }

    /* Headings */
    h1, h2, h3, h4, h5, h6 {
      margin-top: 24px;
      margin-bottom: 16px;
      font-weight: 600;
      line-height: 1.25;
      color: var(--mwe-heading);
    }

    h1 {
      font-size: 2em;
      padding-bottom: 0.3em;
      border-bottom: 1px solid var(--mwe-border);
    }

    h2 {
      font-size: 1.5em;
      padding-bottom: 0.3em;
      border-bottom: 1px solid var(--mwe-border);
    }

    h3 { font-size: 1.25em; }
    h4 { font-size: 1em; }
    h5 { font-size: 0.875em; }
    h6 { font-size: 0.85em; color: var(--mwe-muted-foreground); }

    /* Paragraphs */
    p {
      margin-top: 0;
      margin-bottom: 16px;
    }

    /* Links */
    a {
      color: var(--mwe-link);
      text-decoration: none;
    }

    a:hover {
      text-decoration: underline;
    }

    /* Lists */
    ul, ol {
      margin-top: 0;
      margin-bottom: 16px;
      padding-left: 2em;
    }

    li {
      margin-top: 0.25em;
    }

    li + li {
      margin-top: 0.25em;
    }

    /* Task lists: 中黒の代わりにチェックボックスを置く */
    ul > li.task-list-item {
      list-style-type: none;
    }

    ul > li.task-list-item > input[type="checkbox"],
    ul > li.task-list-item > p:first-child > input[type="checkbox"] {
      margin: 0 0.4em 0 -1.4em;
    }

    /* Blockquotes */
    blockquote {
      margin: 0 0 16px 0;
      padding: 0 1em;
      color: var(--mwe-muted-foreground);
      border-left: 0.25em solid var(--mwe-blockquote-border);
      background-color: var(--mwe-blockquote-background);
    }

    blockquote > :first-child {
      margin-top: 0;
    }

    blockquote > :last-child {
      margin-bottom: 0;
    }

    /* Code */
    code {
      padding: 0.2em 0.4em;
      margin: 0;
      font-size: 85%;
      background-color: var(--mwe-code-background);
      border-radius: 6px;
      font-family: ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, Liberation Mono, monospace;
    }

    pre {
      margin-top: 0;
      margin-bottom: 16px;
      padding: 16px;
      overflow: auto;
      font-size: 85%;
      line-height: 1.45;
      background-color: var(--mwe-code-background);
      border-radius: 6px;
    }

    pre code {
      padding: 0;
      margin: 0;
      font-size: 100%;
      background-color: transparent;
      border-radius: 0;
    }

    /* Tables */
    table {
      border-spacing: 0;
      border-collapse: collapse;
      margin-top: 0;
      margin-bottom: 16px;
      width: max-content;
      max-width: 100%;
      overflow: auto;
    }

    th, td {
      padding: 6px 13px;
      border: 1px solid var(--mwe-border);
    }

    /* 配置の指定がない見出しは、編集画面と同じく左寄せにする */
    th:not([align]) {
      text-align: left;
    }

    th {
      font-weight: 600;
      background-color: var(--mwe-table-header-background);
    }

    tr:nth-child(even) {
      background-color: var(--mwe-table-row-even-background);
    }

    /* Horizontal rules */
    hr {
      height: 0.25em;
      padding: 0;
      margin: 24px 0;
      background-color: var(--mwe-border);
      border: 0;
    }

    /* Images */
    img {
      max-width: 100%;
      height: auto;
      box-sizing: content-box;
    }

    /* Strong and emphasis */
    strong {
      font-weight: 600;
    }

    em {
      font-style: italic;
    }

    del {
      text-decoration: line-through;
    }

    /* Details/Summary */
    details {
      margin-bottom: 16px;
    }

    summary {
      cursor: pointer;
      font-weight: 600;
    }

    details[open] summary {
      margin-bottom: 8px;
    }

    /* Print styles */
    @media print {
      .markdown-body {
        max-width: none;
        padding: 20px;
      }
    }
${getExtensionStyles(theme)}`;
}

function getScopedStyles(theme: ExportTheme): string {
  const elementStyles = getElementStyles(theme);

  // .mwe-content 配下にすべてのセレクタをスコープ化
  const scopedElementStyles = scopeSelectors(elementStyles, ".mwe-content");

  return `${getThemeVariables(theme, ".mwe-content")}
    .mwe-content {
      all: initial;
      box-sizing: border-box;
      display: block;
      background-color: var(--mwe-background);
      color: var(--mwe-foreground);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji";
      font-size: 16px;
      line-height: 1.6;
    }

    .mwe-content *, .mwe-content *::before, .mwe-content *::after {
      box-sizing: border-box;
    }
${scopedElementStyles}`;
}

function getShadowDomStyles(theme: ExportTheme): string {
  const elementStyles = getElementStyles(theme);

  return `${getThemeVariables(theme, ":host")}
      :host {
        all: initial;
        display: block;
        box-sizing: border-box;
        background-color: var(--mwe-background);
        color: var(--mwe-foreground);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji";
        font-size: 16px;
        line-height: 1.6;
      }

      *, *::before, *::after {
        box-sizing: border-box;
      }
${elementStyles}`;
}

/**
 * CSSセレクタをスコープ化する。
 * 各ルールのセレクタに指定されたプレフィックスを付加する。
 * @mediaなどのat-ruleはそのままにして、中のセレクタをスコープ化する。
 */
function scopeSelectors(css: string, prefix: string): string {
  return css.replace(/([^{}/]+)\{/g, (match: string, selectors: string) => {
    if (selectors.trim().startsWith("@")) {
      return match;
    }
    const scoped = selectors
      .split(",")
      .map((selector) => {
        const trimmed = selector.trim();
        if (trimmed === "" || trimmed.startsWith("/*")) {
          return selector;
        }
        return `${prefix} ${trimmed}`;
      })
      .join(", ");
    return `${scoped} {`;
  });
}
