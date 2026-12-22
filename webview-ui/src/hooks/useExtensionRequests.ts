import { ExportFormat, FlushedMessage } from "@message/messageTypeToExtention";
import { Message, RequestExportMessage, RequestFlushMessage } from "@message/messageTypeToWebview";
import { useCallback } from "react";
import { flushPendingEdits } from "../utilities/pendingEditsFlusher";
import { vscode } from "../utilities/vscode";
import { useEventListener } from "./useEventListener";

/**
 * 直前の入力がmarkdownに反映されるのを待つ時間（ms）。
 * Milkdownのlistenerは、入力から200ms後にmarkdownの変更を通知する。
 */
export const EDITOR_SETTLE_MS = 250;

/**
 * コマンドの実行など、拡張機能からの要求に応えるカスタムフック
 */
export function useExtensionRequests(exportDocument: (format: ExportFormat) => unknown): void {
  const handleRequest = useCallback(
    (event: MessageEvent<Message>) => {
      const message = event.data;
      if (message.type === "requestExport") {
        const format = (message as RequestExportMessage).payload;
        setTimeout(() => {
          exportDocument(format);
        }, EDITOR_SETTLE_MS);
      } else if (message.type === "requestFlush") {
        const { requestId } = (message as RequestFlushMessage).payload;
        setTimeout(() => {
          flushPendingEdits();
          vscode.postMessage({ type: "flushed", payload: { requestId } } satisfies FlushedMessage);
        }, EDITOR_SETTLE_MS);
      }
    },
    [exportDocument]
  );

  useEventListener("message", handleRequest, window);
}
