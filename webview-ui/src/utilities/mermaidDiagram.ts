import mermaid from "mermaid";
import type { ThemeKind } from "../constants/themeColors";
import { adjustMermaidSvg } from "./adjustMermaidSvg";
import { requiredGanttWidth, type TickLabel } from "./ganttWidth";
import { initializeMermaid } from "./mermaidInitializer";
import { sanitizeDiagramSvg } from "./sanitizeDiagramSvg";

/** 表示幅を取得できない（非表示の間など）ときに使う幅 */
export const DEFAULT_DISPLAY_WIDTH = 800;

/** ガントチャートは左右に計150pxの余白を取るため、これより狭いと日付の部分がほとんど残らない */
const MIN_RENDER_WIDTH = 300;

/** ガントチャートを描く回数の上限。通常は2回以内で決まり、目盛りが極端に密なときだけ増える */
const MAX_GANTT_PASSES = 4;

interface MermaidDiagramRequest {
  code: string;
  /** SVGのidに使う文字列（描画のたびに連番を付けるため、重複してよい） */
  id: string;
  theme: ThemeKind;
  /** 図を表示する枠の内側の幅。描画の順番が来てから呼ぶ */
  getDisplayWidth: () => number;
  /** 中断すると、描画の結果は `null` になる */
  signal?: AbortSignal;
}

export interface MermaidDiagram {
  /** SVGのid */
  id: string;
  /** 原寸の幅を指定したSVG。DOMへ挿入する直前に sanitizeDiagramSvg を通すこと */
  svg: string;
  /** 表示幅が変わったときに描き直す必要があるか */
  followsWidth: boolean;
}

let lastSequence = 0;
let queue: Promise<unknown> = Promise.resolve();

/** viewBoxの幅。指定がなければ `null` */
function viewBoxWidth(svg: Element): number | null {
  const width = Number(
    svg
      .getAttribute("viewBox")
      ?.trim()
      .split(/[\s,]+/)[2]
  );
  return width > 0 ? width : null;
}

function measureGantt(svg: SVGSVGElement, width: number) {
  const axes = [...svg.querySelectorAll(".grid")].map((axis) =>
    [...axis.querySelectorAll(".tick text")].map((label): TickLabel => {
      const { left, right } = label.getBoundingClientRect();
      return { left, right };
    })
  );
  const gridWidth = svg.querySelector<SVGPathElement>(".grid .domain")?.getBBox().width ?? 0;
  return { width, gridWidth, axes };
}

async function draw(
  { code, id, theme, getDisplayWidth, signal }: MermaidDiagramRequest,
  container: HTMLElement
): Promise<MermaidDiagram | null> {
  const displayWidth = getDisplayWidth();
  let width = Math.max(
    MIN_RENDER_WIDTH,
    Math.floor(displayWidth > 0 ? displayWidth : DEFAULT_DISPLAY_WIDTH)
  );

  for (let pass = 1; ; pass++) {
    // mermaidは同じidの要素を文書から取り除くため、表示中の図とidを重ねない
    const svgId = `mermaid-${id}-${++lastSequence}`;
    // ガントチャートは、この要素の幅に合わせて描かれる
    container.style.width = `${width}px`;
    initializeMermaid(theme);
    const { svg, diagramType } = await mermaid.render(svgId, code, container);
    if (signal?.aborted) {
      return null;
    }

    container.innerHTML = sanitizeDiagramSvg(adjustMermaidSvg(svg, theme));
    const element = container.querySelector("svg");
    if (!element) {
      throw new Error("図を描画できませんでした");
    }
    const naturalWidth = viewBoxWidth(element);
    if (naturalWidth !== null) {
      // 枠に合わせて縮小すると文字が読めなくなるため、原寸で表示する
      element.style.width = `${naturalWidth}px`;
      element.style.maxWidth = "none";
    }

    // 渡した幅と違う幅で描かれるのは、図の定義で幅（gantt.useWidth）が指定されているとき
    const followsWidth = diagramType === "gantt" && naturalWidth === width;
    const requiredWidth = followsWidth ? requiredGanttWidth(measureGantt(element, width)) : width;
    if (requiredWidth === width || pass === MAX_GANTT_PASSES) {
      return { id: svgId, svg: element.outerHTML, followsWidth };
    }
    width = requiredWidth;
  }
}

/**
 * Mermaidの図を、表示幅に合わせて描画する。
 *
 * 複数回描く図があっても結果が要求の順に返るよう、1件ずつ処理する
 * （順序が入れ替わると、編集前の図が編集後の図を上書きする）。
 */
export function renderMermaidDiagram(
  request: MermaidDiagramRequest
): Promise<MermaidDiagram | null> {
  const result = queue.then(async () => {
    if (request.signal?.aborted) {
      return null;
    }
    // Mermaid v10+では一時的なコンテナをDOMに追加する必要がある
    const container = document.createElement("div");
    container.style.cssText = "position: absolute; left: -9999px; top: 0; visibility: hidden;";
    document.body.appendChild(container);
    try {
      return await draw(request, container);
    } finally {
      container.remove();
    }
  });
  queue = result.catch(() => {});
  return result;
}
