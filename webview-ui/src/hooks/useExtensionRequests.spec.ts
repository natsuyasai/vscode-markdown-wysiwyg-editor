import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useExport } from "@/hooks/useExport";
import { useExtensionRequests } from "@/hooks/useExtensionRequests";
import * as mermaidToPng from "@/utilities/mermaidToPng";
import { registerPendingEditsFlusher } from "@/utilities/pendingEditsFlusher";
import { vscode } from "@/utilities/vscode";

describe("useExtensionRequests", () => {
  const events: unknown[] = [];

  function receive(message: { type: string; payload?: unknown }) {
    window.dispatchEvent(new MessageEvent("message", { data: message }));
  }

  beforeEach(() => {
    events.length = 0;
    vi.spyOn(vscode, "postMessage").mockImplementation((message) => {
      events.push(message);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(["exportHtml", "exportBlogHtml", "exportPdf"] as const)(
    "requestExportを受け取ると、%sを実行すること",
    (format) => {
      const exportDocument = vi.fn();
      renderHook(() => {
        useExtensionRequests(exportDocument);
      });

      receive({ type: "requestExport", payload: format });

      expect(exportDocument).toHaveBeenCalledExactlyOnceWith(format);
    }
  );

  it("直前に入力した図も、画像化してエクスポートすること", async () => {
    vi.spyOn(mermaidToPng, "renderMermaidToPng").mockImplementation((code) =>
      Promise.resolve(`data:${code}`)
    );
    let unregister: (() => void) | undefined;
    renderHook(() => {
      const [markdown, setMarkdown] = useState("```mermaid\n古い図\n```\n");
      unregister = registerPendingEditsFlusher(() => {
        setMarkdown("```mermaid\n入力した図\n```\n");
      });
      useExtensionRequests(useExport({ markdown, themeSetting: "auto", theme: "light" }));
    });

    // actの外で受け取る（実際の受信と同じく、stateの更新はすぐには描画されない）
    receive({ type: "requestExport", payload: "exportHtml" });
    await act(() => Promise.resolve());

    await vi.waitFor(() => {
      expect(events).toEqual([
        {
          type: "exportHtml",
          payload: { mermaidImages: [{ code: "入力した図", dataUri: "data:入力した図" }] },
        },
      ]);
    });
    unregister?.();
  });

  it("requestFlushを受け取ると、未反映の編集を送ってからflushedを返すこと", () => {
    const unregister = registerPendingEditsFlusher(() => {
      events.push("未反映の編集");
    });
    renderHook(() => {
      useExtensionRequests(vi.fn());
    });

    receive({ type: "requestFlush", payload: { requestId: "r1" } });

    expect(events).toEqual(["未反映の編集", { type: "flushed", payload: { requestId: "r1" } }]);
    unregister();
  });

  it("ほかのメッセージでは何もしないこと", () => {
    const exportDocument = vi.fn();
    renderHook(() => {
      useExtensionRequests(exportDocument);
    });

    receive({ type: "update", payload: "本文" });

    expect(exportDocument).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });
});
