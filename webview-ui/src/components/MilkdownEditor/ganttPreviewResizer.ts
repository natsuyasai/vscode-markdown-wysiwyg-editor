import type { ThemeKind } from "../../constants/themeColors";
import { contentWidth, horizontalPadding, observeWidth } from "../../utilities/elementWidth";
import { type MermaidDiagram, renderMermaidDiagram } from "../../utilities/mermaidDiagram";
import { sanitizeDiagramSvg } from "../../utilities/sanitizeDiagramSvg";

/** 図のプレビューの枠（diagramPreview.tsのコンテナ）の内側の余白 */
export const PREVIEW_PADDING_PX = 16;

interface GanttPreview {
  content: string;
  theme: ThemeKind;
  /** 描いたときの表示幅 */
  width: number;
}

export interface GanttPreviewResizer {
  /** 図のプレビューを表示できる幅。求められないときは0 */
  getDisplayWidth: () => number;
  /** プレビューへ渡した図を、表示幅の変更に合わせて描き直す対象にする */
  track: (diagram: MermaidDiagram, preview: GanttPreview) => void;
  dispose: () => void;
}

/**
 * 編集画面の幅が変わったときに、ガントチャートのプレビューを描き直す。
 *
 * Crepeは渡した要素を複製して表示するため、要素の参照ではなくSVGのidで探して差し替える。
 * 編集や画面外への移動でなくなった図はidが見つからないので、古い内容で上書きすることはない。
 */
export function createGanttPreviewResizer(root: HTMLElement): GanttPreviewResizer {
  const previews = new Map<string, GanttPreview>();
  let redrawing: AbortController | null = null;
  let disposed = false;

  const findSvg = (id: string) => root.querySelector<SVGSVGElement>(`svg[id="${id}"]`);
  const frameWidth = (svg: SVGSVGElement) =>
    svg.parentElement ? Math.floor(contentWidth(svg.parentElement)) : 0;

  const redraw = async () => {
    redrawing?.abort();
    const controller = new AbortController();
    redrawing = controller;
    for (const [id, preview] of [...previews]) {
      const svg = findSvg(id);
      if (!svg) {
        previews.delete(id);
        continue;
      }
      const width = frameWidth(svg);
      if (width <= 0 || width === preview.width) {
        continue;
      }
      const diagram = await renderMermaidDiagram({
        code: preview.content,
        id: "resized",
        theme: preview.theme,
        getDisplayWidth: () => width,
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        return;
      }
      // 描いている間に編集されていれば、もう見つからない
      const current = findSvg(id);
      if (!diagram || !current) {
        continue;
      }
      const holder = document.createElement("div");
      holder.innerHTML = sanitizeDiagramSvg(diagram.svg);
      current.replaceWith(...holder.childNodes);
      previews.delete(id);
      previews.set(diagram.id, { ...preview, width });
    }
  };
  const startRedraw = () => {
    redraw().catch(console.error);
  };

  const stopObserving = observeWidth(root, startRedraw);

  return {
    getDisplayWidth: () => {
      const body = root.querySelector(".ProseMirror");
      const block = root.querySelector(".milkdown-code-block");
      if (!body || !block) {
        return 0;
      }
      return Math.floor(contentWidth(body) - horizontalPadding(block) - PREVIEW_PADDING_PX * 2);
    },
    track: (diagram, preview) => {
      if (!diagram.followsWidth) {
        return;
      }
      // Crepeがプレビューを画面に反映したあとに確認する
      setTimeout(() => {
        if (disposed) {
          return;
        }
        for (const id of previews.keys()) {
          if (!findSvg(id)) {
            previews.delete(id);
          }
        }
        const svg = findSvg(diagram.id);
        if (!svg) {
          return;
        }
        previews.set(diagram.id, preview);
        // リストの中などで枠が本文より狭いときや、描いている間に幅が変わったとき
        if (frameWidth(svg) !== preview.width) {
          startRedraw();
        }
      }, 0);
    },
    dispose: () => {
      disposed = true;
      stopObserving();
      redrawing?.abort();
      previews.clear();
    },
  };
}
