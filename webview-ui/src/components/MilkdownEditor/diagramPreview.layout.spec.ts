import { describe, expect, it } from "vitest";
import { renderPlantUmlPreview, handlePlantUmlResult } from "./diagramPreview";

describe("ダイアグラムのエラー表示", () => {
  it("複数行のエラーメッセージの改行を保持する", () => {
    let preview: HTMLElement | null = null;
    renderPlantUmlPreview("@startuml", "layout-1", (element) => {
      preview = element;
    });

    handlePlantUmlResult("layout-1", undefined, "line1\nline2");

    expect((preview as unknown as HTMLElement).style.whiteSpace).toBe("pre-wrap");
  });
});
