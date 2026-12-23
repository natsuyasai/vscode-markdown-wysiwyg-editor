import type { ThemeKind } from "../../constants/themeColors";
import { renderMermaidDiagram } from "../../utilities/mermaidDiagram";
import {
  PLANTUML_RESPONSE_TIMEOUT_MS,
  PLANTUML_TIMEOUT_MESSAGE,
  PlantUmlCallbackManager,
} from "../../utilities/plantUmlCallbackManager";
import { sanitizeDiagramSvg } from "../../utilities/sanitizeDiagramSvg";
import { vscode } from "../../utilities/vscode";
import { type GanttPreviewResizer, PREVIEW_PADDING_PX } from "./ganttPreviewResizer";

type ApplyPreview = (result: HTMLElement | null) => void;

// PlantUML結果のコールバック管理
const plantUmlCallbackManager = new PlantUmlCallbackManager<
  (svg: string | undefined, error: string | undefined) => void
>();

/**
 * 応答待ちのPlantUML描画要求（コード → 結果を反映する先）。
 * 同じコードの要求が応答前に重なった場合は、拡張機能への要求を1回にまとめる。
 */
const inFlightPlantUmlRequests = new Map<string, ApplyPreview[]>();

/** ダイアグラムコンテナのスタイル */
const DIAGRAM_CONTAINER_STYLE = `padding: ${PREVIEW_PADDING_PX}px; background: var(--crepe-color-surface);`;

/** エラー表示のスタイル */
const ERROR_STYLE = "color: var(--crepe-color-error, red); padding: 8px; white-space: pre-wrap;";

/**
 * エラー表示用のHTML要素を作成する
 */
function createErrorElement(type: string, message: string): HTMLDivElement {
  const errorDiv = document.createElement("div");
  errorDiv.textContent = `${type}の描画エラー: ${message}`;
  errorDiv.style.cssText = ERROR_STYLE;
  return errorDiv;
}

/**
 * ダイアグラムコンテナを作成する
 *
 * 挿入するSVGは、配色の置換などの加工後にここで無害化する（MermaidとPlantUMLの共通経路）。
 */
function createDiagramContainer(svgContent: string, additionalStyle = ""): HTMLDivElement {
  const container = document.createElement("div");
  container.innerHTML = sanitizeDiagramSvg(svgContent);
  container.style.cssText = DIAGRAM_CONTAINER_STYLE + additionalStyle;
  return container;
}

/**
 * Mermaidプレビューをレンダリングする
 *
 * @param resizer 表示幅の取得と、幅が変わったときの描き直しを行う。省略時は既定の幅で描く
 */
export function renderMermaidPreview(
  content: string,
  id: string,
  theme: ThemeKind,
  applyPreview: ApplyPreview,
  resizer?: GanttPreviewResizer
): void {
  let width = 0;
  const getDisplayWidth = () => {
    width = resizer?.getDisplayWidth() ?? 0;
    return width;
  };

  renderMermaidDiagram({ code: content, id, theme, getDisplayWidth })
    .then((diagram) => {
      if (!diagram) return;
      applyPreview(
        createDiagramContainer(
          diagram.svg,
          " width: 100%; min-width: 100%; overflow-x: auto; box-sizing: border-box;"
        )
      );
      resizer?.track(diagram, { content, theme, width });
    })
    .catch((err: Error) => {
      applyPreview(createErrorElement("Mermaid", err.message));
    });
}

/**
 * PlantUMLプレビューをレンダリングする（Extension経由）
 *
 * 応答は {@link handlePlantUmlResult} で受け取る。
 * 応答待ちの上限（既定60秒）を過ぎた場合は、タイムアウトのエラーを表示する。
 * 同じコードの要求が応答待ちであれば、新たに要求せず、その応答を共有する。
 */
export function renderPlantUmlPreview(
  content: string,
  requestId: string,
  applyPreview: ApplyPreview,
  timeoutMs: number = PLANTUML_RESPONSE_TIMEOUT_MS
): void {
  const waiting = inFlightPlantUmlRequests.get(content);
  if (waiting) {
    waiting.push(applyPreview);
    return;
  }

  const appliers = [applyPreview];
  inFlightPlantUmlRequests.set(content, appliers);
  const applyToAll = (createElement: () => HTMLElement): void => {
    inFlightPlantUmlRequests.delete(content);
    for (const apply of appliers) {
      apply(createElement());
    }
  };

  plantUmlCallbackManager.register(
    requestId,
    (svg, error) => {
      applyToAll(() =>
        svg
          ? createDiagramContainer(svg)
          : createErrorElement("PlantUML", error ?? "原因不明のエラー")
      );
    },
    {
      timeoutMs,
      onTimeout: () => {
        applyToAll(() => createErrorElement("PlantUML", PLANTUML_TIMEOUT_MESSAGE));
      },
    }
  );

  // Extension経由でレンダリングをリクエスト
  vscode.postMessage({
    type: "renderPlantUml",
    payload: { code: content, requestId },
  });
}

/**
 * PlantUML結果を処理する（メッセージハンドラから呼び出す）
 */
export function handlePlantUmlResult(requestId: string, svg?: string, error?: string): void {
  const callback = plantUmlCallbackManager.resolve(requestId);
  callback?.(svg, error);
}
