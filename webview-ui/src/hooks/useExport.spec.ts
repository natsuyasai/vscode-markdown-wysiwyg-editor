/* eslint-disable @typescript-eslint/unbound-method */
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useExport } from "@/hooks/useExport";

// vscodeモジュールをモック
vi.mock("@/utilities/vscode", () => ({
  vscode: {
    postMessage: vi.fn(),
  },
}));

// mermaidToPngをモック（実際のcanvas/mermaidレンダリングは行わない）
vi.mock("@/utilities/mermaidToPng", () => ({
  renderMermaidToPng: vi.fn(),
}));

// plantUmlToPngをモック（拡張機能への描画要求は行わない）
vi.mock("@/utilities/plantUmlToPng", () => ({
  renderPlantUmlToPng: vi.fn(),
}));

const NO_MERMAID_MARKDOWN = "# タイトル\n\n本文のみでMermaidブロックを含まない\n";

const SINGLE_MERMAID_MARKDOWN = ["# タイトル", "", "```mermaid", "graph TD;A-->B;", "```", ""].join(
  "\n"
);

const MULTI_MERMAID_MARKDOWN = [
  "# タイトル",
  "",
  "```mermaid",
  "graph TD;A-->B;",
  "```",
  "",
  "```mermaid",
  "graph TD;C-->D;",
  "```",
  "",
].join("\n");

describe("useExport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("exportHtmlがpostMessageを呼び出すこと（Mermaidを含まない場合はpayload無し）", async () => {
    const { vscode } = await import("@/utilities/vscode");
    const { result } = renderHook(() =>
      useExport({ markdown: NO_MERMAID_MARKDOWN, themeSetting: "auto", theme: "light" })
    );

    await act(async () => {
      await result.current("exportHtml");
    });

    expect(vscode.postMessage).toHaveBeenCalledWith({
      type: "exportHtml",
    });
  });

  it("exportPdfがpostMessageを呼び出すこと（Mermaidを含まない場合はpayload無し）", async () => {
    const { vscode } = await import("@/utilities/vscode");
    const { result } = renderHook(() =>
      useExport({ markdown: NO_MERMAID_MARKDOWN, themeSetting: "auto", theme: "light" })
    );

    await act(async () => {
      await result.current("exportPdf");
    });

    expect(vscode.postMessage).toHaveBeenCalledWith({
      type: "exportPdf",
    });
  });

  it("exportBlogHtmlがpostMessageを呼び出すこと（Mermaidを含まない場合はpayload無し）", async () => {
    const { vscode } = await import("@/utilities/vscode");
    const { result } = renderHook(() =>
      useExport({ markdown: NO_MERMAID_MARKDOWN, themeSetting: "auto", theme: "light" })
    );

    await act(async () => {
      await result.current("exportBlogHtml");
    });

    expect(vscode.postMessage).toHaveBeenCalledWith({
      type: "exportBlogHtml",
    });
  });

  it("エクスポート関数が安定した参照を持つこと", () => {
    const { result, rerender } = renderHook(() =>
      useExport({ markdown: NO_MERMAID_MARKDOWN, themeSetting: "auto", theme: "light" })
    );

    const firstRef = result.current;
    rerender();
    const secondRef = result.current;

    expect(firstRef).toBe(secondRef);
  });

  it("Mermaidブロックを含む場合、exportHtmlはmermaidImages付きでpostMessageすること", async () => {
    const { vscode } = await import("@/utilities/vscode");
    const { renderMermaidToPng } = await import("@/utilities/mermaidToPng");
    vi.mocked(renderMermaidToPng).mockResolvedValue("data:image/png;base64,XXX");

    const { result } = renderHook(() =>
      useExport({ markdown: SINGLE_MERMAID_MARKDOWN, themeSetting: "auto", theme: "light" })
    );

    await act(async () => {
      await result.current("exportHtml");
    });

    expect(vscode.postMessage).toHaveBeenCalledWith({
      type: "exportHtml",
      payload: {
        mermaidImages: [{ code: "graph TD;A-->B;", dataUri: "data:image/png;base64,XXX" }],
      },
    });
  });

  it("renderMermaidToPngがnullを返すブロックはmermaidImagesから除外されること", async () => {
    const { vscode } = await import("@/utilities/vscode");
    const { renderMermaidToPng } = await import("@/utilities/mermaidToPng");
    vi.mocked(renderMermaidToPng)
      .mockResolvedValueOnce("data:image/png;base64,XXX")
      .mockResolvedValueOnce(null);

    const { result } = renderHook(() =>
      useExport({ markdown: MULTI_MERMAID_MARKDOWN, themeSetting: "auto", theme: "light" })
    );

    await act(async () => {
      await result.current("exportHtml");
    });

    expect(vscode.postMessage).toHaveBeenCalledWith({
      type: "exportHtml",
      payload: {
        mermaidImages: [{ code: "graph TD;A-->B;", dataUri: "data:image/png;base64,XXX" }],
      },
    });
  });

  it("Mermaidブロックが全て失敗した場合はpayload無しでpostMessageすること", async () => {
    const { vscode } = await import("@/utilities/vscode");
    const { renderMermaidToPng } = await import("@/utilities/mermaidToPng");
    vi.mocked(renderMermaidToPng).mockResolvedValue(null);

    const { result } = renderHook(() =>
      useExport({ markdown: SINGLE_MERMAID_MARKDOWN, themeSetting: "auto", theme: "light" })
    );

    await act(async () => {
      await result.current("exportHtml");
    });

    expect(vscode.postMessage).toHaveBeenCalledWith({
      type: "exportHtml",
    });
  });

  it("Mermaidブロックを含む場合、exportBlogHtmlはmermaidImages付きでpostMessageすること", async () => {
    const { vscode } = await import("@/utilities/vscode");
    const { renderMermaidToPng } = await import("@/utilities/mermaidToPng");
    vi.mocked(renderMermaidToPng).mockResolvedValue("data:image/png;base64,YYY");

    const { result } = renderHook(() =>
      useExport({ markdown: SINGLE_MERMAID_MARKDOWN, themeSetting: "auto", theme: "light" })
    );

    await act(async () => {
      await result.current("exportBlogHtml");
    });

    expect(vscode.postMessage).toHaveBeenCalledWith({
      type: "exportBlogHtml",
      payload: {
        mermaidImages: [{ code: "graph TD;A-->B;", dataUri: "data:image/png;base64,YYY" }],
      },
    });
  });

  it("Mermaidブロックを含む場合、exportPdfはmermaidImages付きでpostMessageすること", async () => {
    const { vscode } = await import("@/utilities/vscode");
    const { renderMermaidToPng } = await import("@/utilities/mermaidToPng");
    vi.mocked(renderMermaidToPng).mockResolvedValue("data:image/png;base64,PPP");

    const { result } = renderHook(() =>
      useExport({ markdown: SINGLE_MERMAID_MARKDOWN, themeSetting: "auto", theme: "light" })
    );

    await act(async () => {
      await result.current("exportPdf");
    });

    expect(vscode.postMessage).toHaveBeenCalledWith({
      type: "exportPdf",
      payload: {
        mermaidImages: [{ code: "graph TD;A-->B;", dataUri: "data:image/png;base64,PPP" }],
      },
    });
  });

  it("Mermaidブロックが全て失敗した場合、exportPdfはpayload無しでpostMessageすること", async () => {
    const { vscode } = await import("@/utilities/vscode");
    const { renderMermaidToPng } = await import("@/utilities/mermaidToPng");
    vi.mocked(renderMermaidToPng).mockResolvedValue(null);

    const { result } = renderHook(() =>
      useExport({ markdown: SINGLE_MERMAID_MARKDOWN, themeSetting: "auto", theme: "light" })
    );

    await act(async () => {
      await result.current("exportPdf");
    });

    expect(vscode.postMessage).toHaveBeenCalledWith({
      type: "exportPdf",
    });
  });

  it("themeSettingが'auto'かつtheme='dark'の場合、renderMermaidToPngが'dark'で呼ばれること", async () => {
    const { renderMermaidToPng } = await import("@/utilities/mermaidToPng");
    vi.mocked(renderMermaidToPng).mockResolvedValue("data:image/png;base64,ZZZ");

    const { result } = renderHook(() =>
      useExport({ markdown: SINGLE_MERMAID_MARKDOWN, themeSetting: "auto", theme: "dark" })
    );

    await act(async () => {
      await result.current("exportHtml");
    });

    expect(renderMermaidToPng).toHaveBeenCalledWith("graph TD;A-->B;", "dark");
  });

  describe("PlantUMLの画像化", () => {
    const PLANTUML_CODE = "@startuml\nA -> B\n@enduml";
    const PLANTUML_MARKDOWN = ["# タイトル", "", "```plantuml", PLANTUML_CODE, "```", ""].join(
      "\n"
    );
    const MIXED_MARKDOWN = [PLANTUML_MARKDOWN, "```mermaid", "graph TD;A-->B;", "```", ""].join(
      "\n"
    );

    it.each(["exportHtml", "exportBlogHtml", "exportPdf"] as const)(
      "%sがPlantUMLの画像をplantUmlImagesとして送ること",
      async (type) => {
        const { vscode } = await import("@/utilities/vscode");
        const { renderPlantUmlToPng } = await import("@/utilities/plantUmlToPng");
        vi.mocked(renderPlantUmlToPng).mockResolvedValue("data:image/png;base64,PUML");
        const { result } = renderHook(() =>
          useExport({ markdown: PLANTUML_MARKDOWN, themeSetting: "auto", theme: "light" })
        );

        await act(async () => {
          await result.current(type);
        });

        expect(renderPlantUmlToPng).toHaveBeenCalledWith(PLANTUML_CODE);
        expect(vscode.postMessage).toHaveBeenCalledWith({
          type,
          payload: {
            plantUmlImages: [{ code: PLANTUML_CODE, dataUri: "data:image/png;base64,PUML" }],
          },
        });
      }
    );

    it("MermaidとPlantUMLが混在する場合は両方を送ること", async () => {
      const { vscode } = await import("@/utilities/vscode");
      const { renderMermaidToPng } = await import("@/utilities/mermaidToPng");
      const { renderPlantUmlToPng } = await import("@/utilities/plantUmlToPng");
      vi.mocked(renderMermaidToPng).mockResolvedValue("data:image/png;base64,MMD");
      vi.mocked(renderPlantUmlToPng).mockResolvedValue("data:image/png;base64,PUML");
      const { result } = renderHook(() =>
        useExport({ markdown: MIXED_MARKDOWN, themeSetting: "auto", theme: "light" })
      );

      await act(async () => {
        await result.current("exportHtml");
      });

      expect(vscode.postMessage).toHaveBeenCalledWith({
        type: "exportHtml",
        payload: {
          mermaidImages: [{ code: "graph TD;A-->B;", dataUri: "data:image/png;base64,MMD" }],
          plantUmlImages: [{ code: PLANTUML_CODE, dataUri: "data:image/png;base64,PUML" }],
        },
      });
    });

    it("PlantUMLの画像化に失敗したブロックは除外し、全て失敗ならpayload無しで送ること", async () => {
      const { vscode } = await import("@/utilities/vscode");
      const { renderPlantUmlToPng } = await import("@/utilities/plantUmlToPng");
      vi.mocked(renderPlantUmlToPng).mockResolvedValue(null);
      const { result } = renderHook(() =>
        useExport({ markdown: PLANTUML_MARKDOWN, themeSetting: "auto", theme: "light" })
      );

      await act(async () => {
        await result.current("exportHtml");
      });

      expect(vscode.postMessage).toHaveBeenCalledWith({ type: "exportHtml" });
    });
  });
});
