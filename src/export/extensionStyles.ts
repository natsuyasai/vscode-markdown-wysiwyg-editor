import { THEME_PALETTES, type ExportTheme } from "./themeColors";

/**
 * コードの色分け・数式・脚注・図のスタイル。
 * CSSのスコープ化の対象にするため、セレクタに "/" を含めないこと。
 */

const HIGHLIGHT_STYLES = `
      pre code.hljs { color: var(--mwe-hljs-text); }
      .hljs-keyword, .hljs-selector-tag, .hljs-literal, .hljs-doctag { color: var(--mwe-hljs-keyword); }
      .hljs-string, .hljs-regexp, .hljs-addition { color: var(--mwe-hljs-string); }
      .hljs-comment, .hljs-quote { color: var(--mwe-hljs-comment); font-style: italic; }
      .hljs-number, .hljs-attr, .hljs-attribute, .hljs-variable, .hljs-template-variable, .hljs-meta, .hljs-symbol { color: var(--mwe-hljs-number); }
      .hljs-title, .hljs-section { color: var(--mwe-hljs-title); }
      .hljs-built_in, .hljs-type, .hljs-bullet { color: var(--mwe-hljs-built-in); }
      .hljs-name, .hljs-selector-id, .hljs-selector-class, .hljs-deletion { color: var(--mwe-hljs-tag); }
      .hljs-emphasis { font-style: italic; }
      .hljs-strong { font-weight: 600; }`;

/**
 * ダークテーマの図は文字や線が明るい色の画像のため、印刷しても暗い背景を残す
 * （画像の色は印刷時の配色に切り替えられない）
 */
const DARK_DIAGRAM_PRINT_STYLES = `
    @media print {
      .mermaid-diagram {
        background-color: ${THEME_PALETTES.dark.background};
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    }`;

export function getExtensionStyles(theme: ExportTheme): string {
  return `
    /* Syntax highlight */
${HIGHLIGHT_STYLES}

    /* Math */
    .math-display {
      margin-bottom: 16px;
      overflow-x: auto;
      overflow-y: hidden;
    }

    /* Footnotes */
    .footnotes {
      margin-top: 32px;
      border-top: 1px solid rgba(128, 128, 128, 0.4);
      font-size: 0.875em;
    }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
    }
${theme === "dark" ? DARK_DIAGRAM_PRINT_STYLES : ""}
  `;
}
