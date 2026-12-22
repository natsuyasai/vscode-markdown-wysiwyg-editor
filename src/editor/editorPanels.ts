import { randomUUID } from "crypto";
import type * as vscode from "vscode";
import type { ExportFormat } from "../message/messageTypeToExtention";
import type { RequestExportMessage, RequestFlushMessage } from "../message/messageTypeToWebview";

/** WebViewの応答を待つ上限（ms）。読み込み中などで応答がないときに、操作を止めないため */
const FLUSH_TIMEOUT_MS = 1500;

/** 開いているWYSIWYGエディタのパネル */
export class EditorPanel {
  private readonly pendingFlushes = new Map<string, () => void>();

  constructor(
    readonly uri: vscode.Uri,
    private readonly panel: vscode.WebviewPanel,
    private readonly onDispose: (panel: EditorPanel) => void
  ) {}

  get active(): boolean {
    return this.panel.active;
  }

  /** WebViewに、図を画像化してエクスポートのメッセージを送るよう依頼する */
  requestExport(format: ExportFormat): void {
    void this.panel.webview.postMessage({
      type: "requestExport",
      payload: format,
    } satisfies RequestExportMessage);
  }

  /** WebViewの未反映の編集が TextDocument に反映されるのを待つ */
  flush(): Promise<void> {
    const requestId = randomUUID();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.completeFlush(requestId);
      }, FLUSH_TIMEOUT_MS);
      this.pendingFlushes.set(requestId, () => {
        clearTimeout(timer);
        resolve();
      });
      void this.panel.webview.postMessage({
        type: "requestFlush",
        payload: { requestId },
      } satisfies RequestFlushMessage);
    });
  }

  completeFlush(requestId: string): void {
    const complete = this.pendingFlushes.get(requestId);
    this.pendingFlushes.delete(requestId);
    complete?.();
  }

  dispose(): void {
    for (const requestId of [...this.pendingFlushes.keys()]) {
      this.completeFlush(requestId);
    }
    this.onDispose(this);
  }
}

/** 開いているWYSIWYGエディタのパネルの一覧。コマンドの対象を探すために使う */
export class EditorPanels {
  private readonly panels = new Set<EditorPanel>();

  /** @param onDidChange パネルが増減したときに、開いている文書のURIを受け取る */
  constructor(private readonly onDidChange: (uris: string[]) => void = () => undefined) {}

  add(uri: vscode.Uri, panel: vscode.WebviewPanel): EditorPanel {
    const editorPanel = new EditorPanel(uri, panel, (disposed) => {
      this.panels.delete(disposed);
      this.notifyChange();
    });
    this.panels.add(editorPanel);
    this.notifyChange();
    return editorPanel;
  }

  findByUri(uri: string): EditorPanel | undefined {
    return [...this.panels].find((panel) => panel.uri.toString() === uri);
  }

  findActive(): EditorPanel | undefined {
    return [...this.panels].find((panel) => panel.active);
  }

  private notifyChange(): void {
    this.onDidChange([...this.panels].map((panel) => panel.uri.toString()));
  }
}
