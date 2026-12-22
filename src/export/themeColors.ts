/*
 * エクスポートするHTMLの配色。スタイルは var(--mwe-…) で参照し、印刷時は変数をlightの値に切り替える。
 */

export type ExportTheme = "light" | "dark";

const LIGHT = {
  "background": "#ffffff",
  "foreground": "#24292e",
  "muted-foreground": "#6a737d",
  "border": "#e1e4e8",
  "code-background": "#f6f8fa",
  "blockquote-background": "#f6f8fa",
  "blockquote-border": "#0366d6",
  "link": "#0366d6",
  "heading": "#24292e",
  "table-header-background": "#f6f8fa",
  "table-row-even-background": "#f6f8fa",
  "hljs-text": "#24292e",
  "hljs-keyword": "#d73a49",
  "hljs-string": "#032f62",
  "hljs-comment": "#6a737d",
  "hljs-number": "#005cc5",
  "hljs-title": "#6f42c1",
  "hljs-built-in": "#e36209",
  "hljs-tag": "#22863a",
};

export const THEME_PALETTES: Record<ExportTheme, typeof LIGHT> = {
  light: LIGHT,
  dark: {
    "background": "#1e1e1e",
    "foreground": "#d4d4d4",
    "muted-foreground": "#808080",
    "border": "#3c3c3c",
    "code-background": "#2d2d2d",
    "blockquote-background": "#252526",
    "blockquote-border": "#007acc",
    "link": "#3794ff",
    "heading": "#ffffff",
    "table-header-background": "#2d2d2d",
    "table-row-even-background": "#252526",
    "hljs-text": "#d4d4d4",
    "hljs-keyword": "#569cd6",
    "hljs-string": "#ce9178",
    "hljs-comment": "#6a9955",
    "hljs-number": "#b5cea8",
    "hljs-title": "#dcdcaa",
    "hljs-built-in": "#4ec9b0",
    "hljs-tag": "#4fc1ff",
  },
};

function declarations(theme: ExportTheme): string {
  return Object.entries(THEME_PALETTES[theme])
    .map(([name, color]) => `      --mwe-${name}: ${color};`)
    .join("\n");
}

/** rootに配色の変数を定義する。ダークテーマでも、印刷時はlightの値にする */
export function getThemeVariables(theme: ExportTheme, root: string): string {
  return `
    ${root} {
${declarations(theme)}
    }

    @media print {
      ${root} {
${declarations("light")}
      }
    }
`;
}
