/**
 * コードの色分け・数式・脚注のスタイル。
 * CSSのスコープ化の対象にするため、セレクタに "/" を含めないこと。
 */

interface HighlightColors {
  text: string;
  keyword: string;
  string: string;
  comment: string;
  number: string;
  title: string;
  builtIn: string;
  tag: string;
}

const HIGHLIGHT_COLORS: Record<"light" | "dark", HighlightColors> = {
  light: {
    text: "#24292e",
    keyword: "#d73a49",
    string: "#032f62",
    comment: "#6a737d",
    number: "#005cc5",
    title: "#6f42c1",
    builtIn: "#e36209",
    tag: "#22863a",
  },
  dark: {
    text: "#d4d4d4",
    keyword: "#569cd6",
    string: "#ce9178",
    comment: "#6a9955",
    number: "#b5cea8",
    title: "#dcdcaa",
    builtIn: "#4ec9b0",
    tag: "#4fc1ff",
  },
};

function highlightStyles(colors: HighlightColors): string {
  return `
      pre code.hljs { color: ${colors.text}; }
      .hljs-keyword, .hljs-selector-tag, .hljs-literal, .hljs-doctag { color: ${colors.keyword}; }
      .hljs-string, .hljs-regexp, .hljs-addition { color: ${colors.string}; }
      .hljs-comment, .hljs-quote { color: ${colors.comment}; font-style: italic; }
      .hljs-number, .hljs-attr, .hljs-attribute, .hljs-variable, .hljs-template-variable, .hljs-meta, .hljs-symbol { color: ${colors.number}; }
      .hljs-title, .hljs-section { color: ${colors.title}; }
      .hljs-built_in, .hljs-type, .hljs-bullet { color: ${colors.builtIn}; }
      .hljs-name, .hljs-selector-id, .hljs-selector-class, .hljs-deletion { color: ${colors.tag}; }
      .hljs-emphasis { font-style: italic; }
      .hljs-strong { font-weight: 600; }`;
}

export function getExtensionStyles(theme: "light" | "dark"): string {
  return `
    /* Syntax highlight */
${highlightStyles(HIGHLIGHT_COLORS[theme])}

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

    /* 印刷ではコードの背景を明るくするため、色もlightにする */
    @media print {
${highlightStyles(HIGHLIGHT_COLORS.light)}
    }
  `;
}
