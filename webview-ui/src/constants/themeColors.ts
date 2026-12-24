/**
 * Mermaidダイアグラムのテーマカラー定義
 * diagramPreview.ts から抽出した定数
 */

export type ThemeKind = "light" | "dark";

/** Mermaidのテーマ名 */
export const MERMAID_THEME = {
  light: "default",
  dark: "dark",
} as const;

/** ダークテーマ用のMermaidカラー設定 */
export const MERMAID_DARK_COLORS = {
  // 基本色
  primaryTextColor: "#e0e0e0",
  textColor: "#e0e0e0",
  primaryColor: "#3d3d3d",
  primaryBorderColor: "#6a6a6a",
  lineColor: "#a0a0a0",
  secondaryColor: "#4a4a4a",
  tertiaryColor: "#2d2d2d",
  background: "#1e1e1e",
  mainBkg: "#3d3d3d",
  nodeBorder: "#6a6a6a",
  clusterBkg: "#2d2d2d",
  titleColor: "#e0e0e0",
  // シーケンス図用
  actorBkg: "#3d3d3d",
  actorBorder: "#6a6a6a",
  actorTextColor: "#e0e0e0",
  actorLineColor: "#a0a0a0",
  signalColor: "#a0a0a0",
  signalTextColor: "#e0e0e0",
  labelTextColor: "#e0e0e0",
  labelBoxBkgColor: "#3d3d3d",
  labelBoxBorderColor: "#6a6a6a",
  loopTextColor: "#e0e0e0",
  noteBkgColor: "#4a4a4a",
  noteTextColor: "#e0e0e0",
  noteBorderColor: "#6a6a6a",
  activationBkgColor: "#4a4a4a",
  activationBorderColor: "#6a6a6a",
  sequenceNumberColor: "#e0e0e0",
  // 円グラフ・マインドマップ・タイムライン・カンバンなどの系列用。
  // 既定値はほぼ黒の色を含むため、背景とも隣同士とも見分けられ、上の文字も読める色にする
  cScale0: "#274b70",
  cScale1: "#60301f",
  cScale2: "#28494d",
  cScale3: "#592f4c",
  cScale4: "#364a28",
  cScale5: "#3c3966",
  cScale6: "#5b3a0c",
  cScale7: "#1b4457",
  cScale8: "#67333c",
  cScale9: "#244a38",
  cScale10: "#51355e",
  cScale11: "#48421b",
  scaleLabelColor: "#e0e0e0",
  // 円グラフ用。透けると系列の色が背景に近づき、凡例の色とも食い違う
  pieOpacity: "1",
  // 円グラフは1番から使うため12番も要るが、Mermaidは11番までしか作らず、12個目が白くなる
  pie12: "#274b70",
  pieStrokeColor: "#1e1e1e",
  pieOuterStrokeColor: "#1e1e1e",
  // gitGraph用。未指定だと系列の色を明るくした色になり、ブランチ名が読みにくい
  git1: "#8e4931",
  git2: "#0f6d69",
  git3: "#8a4074",
  git4: "#456b2e",
  git5: "#59539f",
  git6: "#805506",
  git7: "#076985",
  gitBranchLabel1: "#e0e0e0",
  gitBranchLabel2: "#e0e0e0",
  gitBranchLabel3: "#e0e0e0",
  gitBranchLabel4: "#e0e0e0",
  gitBranchLabel5: "#e0e0e0",
  gitBranchLabel6: "#e0e0e0",
  gitBranchLabel7: "#e0e0e0",
} as const;

/** ライトテーマ用のMermaidカラー設定 */
export const MERMAID_LIGHT_COLORS = {
  primaryTextColor: "#333333",
  textColor: "#333333",
  primaryColor: "#ECECFF",
  primaryBorderColor: "#9370DB",
  lineColor: "#333333",
} as const;

/**
 * ダークテーマ用に、Mermaidのスタイルへ追加するCSS。
 *
 * ガントチャートの枠に収まらない作業名は枠の外に描かれるが、Mermaidは進行中とリンク付きの作業名を、
 * 枠の上に載せる前提の濃い色で塗るため、暗い背景に溶ける。
 * 枠の中の作業名と色の変数を共有しており、themeVariablesでは枠の外だけを変えられない。
 */
export const MERMAID_DARK_CSS = `
  [class*="activeText"]:is(.taskTextOutsideLeft, .taskTextOutsideRight):not(.vertText),
  [class*="activeCritText"]:is(.taskTextOutsideLeft, .taskTextOutsideRight):not(.vertText) {
    fill: ${MERMAID_DARK_COLORS.textColor} !important;
  }
  .clickable:is(.taskTextOutsideLeft, .taskTextOutsideRight):not(.vertText) {
    fill: #81b1db !important;
  }
`;

/**
 * テーマに応じたMermaidカラー設定を取得する
 */
export function getMermaidThemeColors(theme: ThemeKind) {
  return theme === "dark" ? MERMAID_DARK_COLORS : MERMAID_LIGHT_COLORS;
}

/** SVG内で置換するカラーマッピング（ダークテーマ用） */
export const SVG_COLOR_REPLACEMENTS = [
  { from: /fill="#eaeaea"/g, to: 'fill="#3d3d3d"' },
  { from: /fill="#EAEAEA"/g, to: 'fill="#3d3d3d"' },
  { from: /stroke="#666"/g, to: 'stroke="#6a6a6a"' },
] as const;
