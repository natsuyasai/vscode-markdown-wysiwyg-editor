import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EDITOR_SETTLE_MS, useExtensionRequests } from "@/hooks/useExtensionRequests";
import { registerPendingEditsFlusher } from "@/utilities/pendingEditsFlusher";
import { vscode } from "@/utilities/vscode";

describe("useExtensionRequests", () => {
  const events: unknown[] = [];

  function receive(message: { type: string; payload?: unknown }) {
    window.dispatchEvent(new MessageEvent("message", { data: message }));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    events.length = 0;
    vi.spyOn(vscode, "postMessage").mockImplementation((message) => {
      events.push(message);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each(["exportHtml", "exportBlogHtml", "exportPdf"] as const)(
    "requestExportを受け取ると、直前の入力の反映を待ってから%sを実行すること",
    (format) => {
      const exportDocument = vi.fn();
      renderHook(() => {
        useExtensionRequests(exportDocument);
      });

      receive({ type: "requestExport", payload: format });
      expect(exportDocument).not.toHaveBeenCalled();
      vi.advanceTimersByTime(EDITOR_SETTLE_MS);

      expect(exportDocument).toHaveBeenCalledExactlyOnceWith(format);
    }
  );

  it("requestFlushを受け取ると、未反映の編集を送ってからflushedを返すこと", () => {
    const unregister = registerPendingEditsFlusher(() => {
      events.push("未反映の編集");
    });
    renderHook(() => {
      useExtensionRequests(vi.fn());
    });

    receive({ type: "requestFlush", payload: { requestId: "r1" } });
    vi.advanceTimersByTime(EDITOR_SETTLE_MS);

    expect(events).toEqual(["未反映の編集", { type: "flushed", payload: { requestId: "r1" } }]);
    unregister();
  });

  it("ほかのメッセージでは何もしないこと", () => {
    const exportDocument = vi.fn();
    renderHook(() => {
      useExtensionRequests(exportDocument);
    });

    receive({ type: "update", payload: "本文" });
    vi.advanceTimersByTime(EDITOR_SETTLE_MS);

    expect(exportDocument).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });
});
