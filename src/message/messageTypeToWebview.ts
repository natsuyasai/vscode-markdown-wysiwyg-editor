import type { ExportFormat } from "./messageTypeToExtention";

export type MessageType =
  | "update"
  | "updateTheme"
  | "updateSettings"
  | "saveImageResult"
  | "documentInfo"
  | "plantUmlResult"
  | "exportResult"
  | "requestExport"
  | "requestFlush"
  | "revealAnchor";

export type ThemeKind = "light" | "dark";
export type ThemeSetting = "auto" | "light" | "dark";

export interface Message {
  type: MessageType;
  payload?: unknown;
}

/** 送った時点の文書の状態。編集と更新が行き違ったことを、互いに見分けるために使う */
export interface DocumentState {
  /** WebViewへ送った更新の通し番号 */
  revision: number;
  /** この内容に反映済みの、WebViewの編集の番号（EditOrigin の sequence）。まだなければ0 */
  acknowledged: number;
}

export interface UpdateMessage extends Message {
  type: "update";
  payload: string;
  /** 元に戻す・やり直しによる変更の場合に付ける（WebViewがカーソルを変更箇所へ移すため） */
  reason?: "undo" | "redo";
  state?: DocumentState;
  /** 行き違った編集と外部の変更が、同じ箇所で競合したか（編集を優先して取り込んである） */
  conflict?: boolean;
}

export interface UpdateTheameMessage extends Message {
  type: "updateTheme";
  payload: ThemeKind;
}

export interface SaveImageResultMessage extends Message {
  type: "saveImageResult";
  payload: {
    requestId: string; // リクエスト識別子（リクエストとのマッチングに使用）
    success: boolean;
    localPath?: string; // 相対パス
    markdownImage?: string; // ![alt](path)形式
    error?: string;
  };
}

export interface DocumentInfoMessage extends Message {
  type: "documentInfo";
  payload: {
    dirPath: string; // ドキュメントのディレクトリパス
    baseUri: string; // WebView URI形式のベースURI（画像パスの逆変換に使用）
  };
}

export interface PlantUmlResultMessage extends Message {
  type: "plantUmlResult";
  payload: {
    requestId: string;
    svg?: string;
    error?: string;
  };
}

export interface UpdateSettingsMessage extends Message {
  type: "updateSettings";
  payload: {
    themeSetting: ThemeSetting;
    customCss: string;
  };
}

export interface ExportResultMessage extends Message {
  type: "exportResult";
  payload: {
    success: boolean;
    message: string;
    filePath?: string;
  };
}

/** コマンドからのエクスポート要求（WebViewが図を画像化し、同じ種別のメッセージを返す） */
export interface RequestExportMessage extends Message {
  type: "requestExport";
  payload: ExportFormat;
}

/** 未反映の編集を送る要求（WebViewは update を送った後に、同じ requestId の flushed を返す） */
export interface RequestFlushMessage extends Message {
  type: "requestFlush";
  payload: { requestId: string };
}

export interface RevealAnchorMessage extends Message {
  type: "revealAnchor";
  payload: {
    anchor: string; // 移動先の見出しを指すアンカー（#section等）
  };
}
