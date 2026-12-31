export type MessageType =
  | "init"
  | "update"
  | "reload"
  | "save"
  | "undo"
  | "redo"
  | "saveImage"
  | "renderPlantUml"
  | "saveSettings"
  | "openFile"
  | "exportHtml"
  | "exportPdf"
  | "exportBlogHtml"
  | "flushed";

/** エクスポートの形式（同名のメッセージ種別で要求する） */
export type ExportFormat = "exportHtml" | "exportBlogHtml" | "exportPdf";

export interface Message {
  type: MessageType;
  payload?: unknown;
}

/**
 * WebViewが、どの内容をもとに編集したか。
 * 送る間に文書が外部で変わっていた場合に、拡張機能が編集だけを取り込むために使う。
 */
export interface EditOrigin {
  /** 最後に取り込んだ更新の番号（DocumentState の revision） */
  revision: number;
  /** WebViewが送った編集の通し番号（1始まり） */
  sequence: number;
  /** 編集する前に、文書にあるとWebViewが認識していた内容 */
  base: string;
}

export interface UpdateMessage extends Message {
  type: "update";
  payload: string;
  origin?: EditOrigin;
}

export interface ReloadMessage extends Message {
  type: "reload";
  payload: string;
}

export interface SaveMessage extends Message {
  type: "save";
  payload: string;
  origin?: EditOrigin;
}

/** 文書を元に戻す・やり直す要求（未反映の編集は、先に update で送っておくこと） */
export interface HistoryMessage extends Message {
  type: "undo" | "redo";
}

export interface InitMessage extends Message {
  type: "init";
}

export interface SaveImageMessage extends Message {
  type: "saveImage";
  payload: {
    requestId: string; // リクエスト識別子（結果のマッチングに使用）
    imageData: string; // Base64エンコードされた画像データ
    fileName: string; // ファイル名
    mimeType: string; // image/png, image/jpeg等
  };
}

export interface RenderPlantUmlMessage extends Message {
  type: "renderPlantUml";
  payload: {
    code: string;
    requestId: string;
  };
}

export type ThemeSetting = "auto" | "light" | "dark";

export interface SaveSettingsMessage extends Message {
  type: "saveSettings";
  payload: {
    themeSetting: ThemeSetting;
  };
}

export interface OpenFileMessage extends Message {
  type: "openFile";
  payload: {
    filePath: string; // 開くファイルのパス（Markdownに書かれた表記。相対パスは文書のディレクトリが基準）
    anchor?: string; // アンカー（#section等）
  };
}

export interface MermaidImagePayload {
  code: string;
  dataUri: string;
}

/** 図の画像（Mermaid / PlantUML 共通の形） */
export type PlantUmlImagePayload = MermaidImagePayload;

/** エクスポート時にWebViewで画像化した図 */
export interface ExportDiagramImages {
  mermaidImages?: MermaidImagePayload[];
  plantUmlImages?: PlantUmlImagePayload[];
}

export interface ExportHtmlMessage extends Message {
  type: "exportHtml";
  payload?: ExportDiagramImages;
}

export interface ExportPdfMessage extends Message {
  type: "exportPdf";
  payload?: ExportDiagramImages;
}

export interface ExportBlogHtmlMessage extends Message {
  type: "exportBlogHtml";
  payload?: ExportDiagramImages;
}

/** requestFlush への応答（未反映の編集は、先に update で送ってある） */
export interface FlushedMessage extends Message {
  type: "flushed";
  payload: { requestId: string };
}
