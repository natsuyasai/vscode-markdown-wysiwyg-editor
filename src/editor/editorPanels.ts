import { randomUUID } from "crypto";
import type * as vscode from "vscode";
import type { ExportFormat } from "../message/messageTypeToExtention";
import type { RequestExportMessage, RequestFlushMessage } from "../message/messageTypeToWebview";

/** WebViewの応答を待つ上限（ms）。読み込み中などで応答がないときに、操作を止めないため */
const FLUSH_TIMEOUT_MS = 1500;

/**
 * 保存の前に、WebViewの応答を待つ上限（ms）。
 * VS Codeが保存の前処理に許す時間（既定で1.5秒ほど）より短くする
 */
const SAVE_FLUSH_TIMEOUT_MS = 1000;

/** vscode.TextDocumentSaveReason.Manual（このファイルは vscode を実行時に読み込まないため、値で持つ） */
const MANUAL_SAVE_REASON = 1;

/**
 * VS Code側からの保存（メニューの「保存」・「すべて保存」・閉じるときの「保存」）の前に、
 * WebViewの未反映の編集を文書へ反映させる。
 *
 * WebViewは編集を少し遅らせて送るため、待たないと直前の編集が保存に含まれず、保存の直後に未保存へ戻る。
 * - 自動保存では待たない（入力欄で確定していない内容を、利用者の操作なしに確定させないため）
 * - WebViewの保存操作による保存では待たない（保存の処理が、応答の処理を止めているため）
 */
export function flushBeforeManualSave(
  event: Pick<vscode.TextDocumentWillSaveEvent, "reason" | "waitUntil">,
  panel: Pick<EditorPanel, "flushBeforeSave">,
  isOwnSave: boolean
): void {
  if ((event.reason as number) === MANUAL_SAVE_REASON && !isOwnSave) {
    event.waitUntil(panel.flushBeforeSave());
  }
}

/** 開いているWYSIWYGエディタのパネル */
export class EditorPanel {
  private readonly pendingFlushes = new Map<string, () => void>();
  /** WebViewが文書を受け取り、要求に応答できるようになったか */
  private ready = false;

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

  /** WebViewが文書を受け取った（これ以降、編集が起こりうる） */
  markReady(): void {
    this.ready = true;
  }

  /** 保存の前に、WebViewの未反映の編集が TextDocument に反映されるのを待つ */
  flushBeforeSave(): Promise<void> {
    // 文書を受け取る前のWebViewには編集がなく、応答もできない
    return this.ready ? this.flush(SAVE_FLUSH_TIMEOUT_MS) : Promise.resolve();
  }

  /** WebViewの未反映の編集が TextDocument に反映されるのを待つ */
  flush(timeoutMs = FLUSH_TIMEOUT_MS): Promise<void> {
    const requestId = randomUUID();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.completeFlush(requestId);
      }, timeoutMs);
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
