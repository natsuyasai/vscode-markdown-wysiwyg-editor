import { ExportFormat, FlushedMessage } from "@message/messageTypeToExtention";
import { Message, RequestExportMessage, RequestFlushMessage } from "@message/messageTypeToWebview";
import { useCallback } from "react";
import { flushSync } from "react-dom";
import { flushPendingEdits } from "../utilities/pendingEditsFlusher";
import { vscode } from "../utilities/vscode";
import { useEventListener } from "./useEventListener";

/**
 * コマンドの実行など、拡張機能からの要求に応えるカスタムフック
 */
export function useExtensionRequests(exportDocument: (format: ExportFormat) => unknown): void {
  const handleRequest = useCallback(
    (event: MessageEvent<Message>) => {
      const message = event.data;
      if (message.type === "requestExport") {
        // エクスポートはstateの本文から図を抽出するため、未反映の編集を描画まで済ませてから実行する
        flushSync(flushPendingEdits);
        exportDocument((message as RequestExportMessage).payload);
      } else if (message.type === "requestFlush") {
        const { requestId } = (message as RequestFlushMessage).payload;
        flushPendingEdits();
        vscode.postMessage({ type: "flushed", payload: { requestId } } satisfies FlushedMessage);
      }
    },
    [exportDocument]
  );

  useEventListener("message", handleRequest, window);
}
