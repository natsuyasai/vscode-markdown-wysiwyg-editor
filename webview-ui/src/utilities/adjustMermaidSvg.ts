import {
  MERMAID_DARK_COLORS,
  SVG_COLOR_REPLACEMENTS,
  type ThemeKind,
} from "@/constants/themeColors";

/** MermaidがC4図の関係線・ラベル・境界に使う、テーマでは変えられない既定色 */
const C4_DEFAULT_COLOR = "#444444";

/** SVGを書き換え、変更したかどうかを返す処理 */
type SvgEdit = (root: Element) => boolean;

/**
 * SVG文字列をXMLとして解釈し、書き換えて文字列に戻す。
 * エクスポートでは画像として読み込まれるため、HTMLではなくXMLとして整形式な文字列を返す必要がある。
 */
function editSvg(svg: string, edit: SvgEdit): string {
  // Mermaidの出力はHTMLとして直列化されており、XMLにない実体参照はこれだけが現れる
  const xml = svg.replaceAll("&nbsp;", "&#160;");
  const parsed = new DOMParser().parseFromString(xml, "image/svg+xml");
  if (parsed.querySelector("parsererror") || !edit(parsed.documentElement)) {
    return svg;
  }
  return new XMLSerializer().serializeToString(parsed);
}

/** 帯の重ね方の乗算は、暗い背景では帯が背景に溶けるため、スクリーンに変える */
function lightenSankeyLinks(svg: string): string {
  return svg.replace(/mix-blend-mode:\s*multiply/g, "mix-blend-mode:screen");
}

/** C4図の既定色の線・文字と矢印を、暗い背景で読める色に変える。利用者が指定した色は変えない */
function recolorC4(root: Element): boolean {
  const { lineColor, textColor } = MERMAID_DARK_COLORS;

  for (const line of root.querySelectorAll(`[stroke="${C4_DEFAULT_COLOR}"]`)) {
    line.setAttribute("stroke", lineColor);
  }
  for (const text of root.querySelectorAll(`text[fill="${C4_DEFAULT_COLOR}"]`)) {
    // 境界を利用者が塗っている場合、文字を明るくすると読めなくなることがある
    const boundary = text.parentElement?.querySelector(":scope > rect");
    if ((boundary?.getAttribute("fill") ?? "none") === "none") {
      text.setAttribute("fill", textColor);
    }
  }
  for (const arrow of root.querySelectorAll("marker path")) {
    if (arrow.getAttribute("fill") !== "none") arrow.setAttribute("fill", lineColor);
    if (arrow.hasAttribute("stroke")) arrow.setAttribute("stroke", lineColor);
  }
  return true;
}

/**
 * 状態名を枠の中央に揃える。
 * Mermaidは状態名を枠の左端から並べるが、枠の幅は文字幅より広く取られるため左に寄って見える。
 */
function centerStateLabels(root: Element): boolean {
  let changed = false;
  for (const label of root.querySelectorAll(".statediagram-state > .label")) {
    // 見出しと補足に分かれた状態は、Mermaidが見出しを中央に置いている
    const texts = label.querySelectorAll("text");
    const y = /^translate\([^,\s]+[,\s]+([^)\s]+)\)$/.exec(
      label.getAttribute("transform") ?? ""
    )?.[1];
    if (texts.length !== 1 || y === undefined) continue;

    label.setAttribute("transform", `translate(0, ${y})`);
    texts[0].setAttribute("text-anchor", "middle");
    changed = true;
  }
  return changed;
}

/**
 * 枠の外に置かれた作業名を、枠の外用の色と揃え方にする。
 *
 * Mermaidは、位置を除外日（excludes）を除いた枠の終わりで決める一方、色と揃え方は除外日を含む終わりで決める。
 * そのため除外日の直前に終わる作業では、枠の中用の白い文字が枠からはみ出し、背景に溶けることがある。
 */
function fixGanttOutsideLabels(root: Element): boolean {
  const bars = new Map([...root.querySelectorAll("rect.task")].map((bar) => [bar.id, bar]));
  let changed = false;
  for (const label of root.querySelectorAll("text.taskText:not(.vertText)")) {
    const bar = bars.get(label.id.replace(/-text$/, ""));
    if (!bar) continue;

    const x = Number(label.getAttribute("x"));
    const left = Number(bar.getAttribute("x"));
    const right = left + Number(bar.getAttribute("width"));
    if (x >= left && x <= right) continue;

    const outside = x > right ? "taskTextOutsideRight" : "taskTextOutsideLeft";
    const classes = [...label.classList].map((name) =>
      name === "taskText" ? outside : name.replace(/^taskText(?=\d+$)/, "taskTextOutside")
    );
    label.setAttribute("class", classes.join(" "));
    changed = true;
  }
  return changed;
}

/**
 * `mermaid.render`が出力したSVG文字列の、テーマ設定では直せない見た目を整える。
 *
 * 画面表示では、このあと`sanitizeDiagramSvg`を通すこと。
 * 変更が不要な図と、SVGとして解釈できない文字列は、入力をそのまま返す。
 */
export function adjustMermaidSvg(svg: string, theme: ThemeKind): string {
  const diagramType = /^[^>]*\saria-roledescription="([^"]*)"/.exec(svg)?.[1] ?? "";

  if (diagramType.startsWith("state")) {
    svg = editSvg(svg, centerStateLabels);
  }
  if (diagramType === "gantt") {
    svg = editSvg(svg, fixGanttOutsideLabels);
  }
  if (theme !== "dark") {
    return svg;
  }

  for (const { from, to } of SVG_COLOR_REPLACEMENTS) {
    svg = svg.replace(from, to);
  }
  if (diagramType === "sankey") {
    return lightenSankeyLinks(svg);
  }
  return diagramType === "c4" ? editSvg(svg, recolorC4) : svg;
}
