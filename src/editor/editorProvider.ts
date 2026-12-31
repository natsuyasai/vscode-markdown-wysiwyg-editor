// WebViewの内容を表示するためのクラス
import * as vscode from "vscode";
import {
  DocumentInfoMessage,
  ThemeKind,
  ThemeSetting,
  UpdateMessage,
  UpdateSettingsMessage,
  UpdateTheameMessage,
  RevealAnchorMessage,
} from "../message/messageTypeToWebview";
import { Message } from "../message/messageTypeToExtention";
import { getUri } from "../util/getUri";
import { getNonce } from "../util/util";
import {
  convertPathsForDisplay,
  DisplayPathRegistry,
  type PathConversionEnv,
  restorePathsFromDisplay,
} from "../util/imagePathConverter";
import { handleMessage } from "./MessageHandler";
import { getCustomCssWatchTarget, loadCustomCss } from "../util/customCssLoader";
import {
  computeImageRoots,
  computeLocalResourceRoots,
  getLocalWorkspaceFolderPaths,
} from "../util/localResourceRoots";
import { anchorReveal } from "./anchorReveal";
import { getCustomCssBaseDir, reportCustomCssErrorsOnce } from "./customCssWarnings";
import { registerEditorCommands } from "./editorCommands";
import { EditorPanels, flushBeforeManualSave } from "./editorPanels";
import { EDITOR_VIEW_TYPE } from "./openLocalFile";
import { TaskLanes } from "./taskLanes";
import { defaultDocumentSyncOperations, WebviewDocumentSync } from "./webviewDocumentSync";
import { buildWebviewHtml } from "./webviewHtml";
import * as fs from "fs";
import * as path from "path";

function toUpdateReason(
  reason: vscode.TextDocumentChangeReason | undefined
): UpdateMessage["reason"] {
  switch (reason) {
    case vscode.TextDocumentChangeReason.Undo:
      return "undo";
    case vscode.TextDocumentChangeReason.Redo:
      return "redo";
    default:
      return undefined;
  }
}

/**
 * エディタの登録に使う VS Code API（テストで記録用の実装に差し替えられるようにする）
 */
export interface EditorRegistrationApi {
  registerCommand(command: string, callback: (...args: unknown[]) => unknown): vscode.Disposable;
  registerCustomEditorProvider(
    viewType: string,
    provider: vscode.CustomTextEditorProvider,
    options: {
      readonly webviewOptions?: vscode.WebviewPanelOptions;
      readonly supportsMultipleEditorsPerDocument?: boolean;
    }
  ): vscode.Disposable;
}

const defaultEditorRegistrationApi: EditorRegistrationApi = {
  registerCommand: (command, callback) => vscode.commands.registerCommand(command, callback),
  registerCustomEditorProvider: (viewType, provider, options) =>
    vscode.window.registerCustomEditorProvider(viewType, provider, options),
};

export class EditorProvider implements vscode.CustomTextEditorProvider {
  /**
   * Register the editor provider.
   *
   * @param context The extension context.
   * @returns A disposable that unregisters the editor provider.
   */
  public static register(
    context: vscode.ExtensionContext,
    api: EditorRegistrationApi = defaultEditorRegistrationApi
  ): vscode.Disposable {
    const panels = new EditorPanels((uris) => {
      // タブの右クリックメニューで、WYSIWYGで開いている文書かどうかを判定するために使う
      void vscode.commands.executeCommand(
        "setContext",
        "markdown-wysiwyg-editor.openResources",
        uris
      );
    });
    const commands = registerEditorCommands(api, EditorProvider.viewType, panels);

    const customEditorProvider = api.registerCustomEditorProvider(
      EditorProvider.viewType,
      new EditorProvider(context, panels),
      {
        webviewOptions: {
          enableFindWidget: true,
          retainContextWhenHidden: true,
        },
        supportsMultipleEditorsPerDocument: false, // 同一ドキュメントに対して複数のエディタをサポートするかどうか
      }
    );

    // 呼び出し側（activate）が subscriptions に追加し、拡張機能の破棄時にまとめて解除する
    return vscode.Disposable.from(commands, customEditorProvider);
  }

  // package.jsonのviewTypeと一致させる
  private static readonly viewType = EDITOR_VIEW_TYPE;
  private readonly context: vscode.ExtensionContext;

  private readonly panels: EditorPanels;

  constructor(context: vscode.ExtensionContext, panels = new EditorPanels()) {
    this.context = context;
    this.panels = panels;
  }

  /**
   * Called when our custom editor is opened.
   * 登録している拡張子のファイルを開いたときに呼ばれる
   * コマンドで表示を行った場合もvscode.openWithで実行しているのでこちらが呼ばれる
   *
   */
  public resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): void {
    // ドキュメントのディレクトリを取得
    const documentDir = vscode.Uri.file(path.dirname(document.uri.fsPath));
    // 画像の読み込みを許可するディレクトリ（文書のディレクトリとワークスペースフォルダ）
    const imageRoots = computeImageRoots(documentDir.fsPath, getLocalWorkspaceFolderPaths());

    // Setup initial content for the webview
    webviewPanel.webview.options = {
      enableScripts: true,
      // ローカル画像ファイルへのアクセスを許可
      localResourceRoots: computeLocalResourceRoots(this.context.extensionUri, imageRoots),
    };
    webviewPanel.webview.html = this.getHtmlForWebview(webviewPanel.webview, document);

    const editorPanel = this.panels.add(document.uri, webviewPanel);

    function updateTheme() {
      webviewPanel.webview.postMessage({
        type: "updateTheme",
        payload: EditorProvider.getThemeKind(),
      } satisfies UpdateTheameMessage);
    }

    function sendDocumentInfo() {
      const dirPath = path.dirname(document.uri.fsPath);
      // WebView URI形式のベースURIを作成（WebView側で逆変換に使用）
      const baseUri = webviewPanel.webview.asWebviewUri(documentDir).toString();
      webviewPanel.webview.postMessage({
        type: "documentInfo",
        payload: { dirPath, baseUri },
      } satisfies DocumentInfoMessage);
    }

    function getThemeSetting(): ThemeSetting {
      const config = vscode.workspace.getConfiguration("markdownWysiwygEditor");
      return config.get<ThemeSetting>("theme", "auto");
    }

    function getCustomCssPaths(): string[] {
      const config = vscode.workspace.getConfiguration("markdownWysiwygEditor");
      return config.get<string[]>("customCssPaths", []);
    }

    function sendSettings() {
      const cssPaths = getCustomCssPaths();
      const { css, errors } = loadCustomCss(cssPaths, { baseDir: getCustomCssBaseDir(document) });
      reportCustomCssErrorsOnce(errors);
      webviewPanel.webview.postMessage({
        type: "updateSettings",
        payload: { themeSetting: getThemeSetting(), customCss: css },
      } satisfies UpdateSettingsMessage);
    }

    const themeChangeSubscription = vscode.window.onDidChangeActiveColorTheme(() => {
      updateTheme();
    });

    const configChangeSubscription = vscode.workspace.onDidChangeConfiguration((e) => {
      if (
        e.affectsConfiguration("markdownWysiwygEditor.theme") ||
        e.affectsConfiguration("markdownWysiwygEditor.customCssPaths")
      ) {
        if (e.affectsConfiguration("markdownWysiwygEditor.customCssPaths")) {
          updateCssWatchers();
        }
        sendSettings();
        // テーマ設定がauto以外からautoに変わった場合などを考慮してupdateThemeも呼ぶ
        if (e.affectsConfiguration("markdownWysiwygEditor.theme")) {
          updateTheme();
        }
      }
    });

    // 表示用URI → 元の表記の対応表（パネルごとに保持し、保存時に元の表記へ正確に戻す）
    const pathRegistry = new DisplayPathRegistry();
    const pathEnv: PathConversionEnv = {
      documentDir: documentDir.fsPath,
      allowedRoots: imageRoots,
      toWebviewUri: (fsPath) =>
        webviewPanel.webview.asWebviewUri(vscode.Uri.file(fsPath)).toString(),
      exists: (fsPath) => fs.existsSync(fsPath),
    };

    function updateWebview(reason?: UpdateMessage["reason"], conflict = false) {
      // WebViewは常にLFで扱う。ローカル画像パスとリンクパスを表示用URIに変換して送る
      const lfText = document.getText().replace(/\r\n/g, "\n");
      webviewPanel.webview.postMessage({
        type: "update",
        payload: convertPathsForDisplay(lfText, pathEnv, pathRegistry),
        ...(reason !== undefined && { reason }),
        state: documentSync.nextState(),
        ...(conflict && { conflict }),
      } satisfies UpdateMessage);
    }
    // WebViewの内容を TextDocument に反映・保存する（表示用URIは元の表記に戻す）
    const documentSync = new WebviewDocumentSync(
      document,
      (text) => restorePathsFromDisplay(text, pathEnv, pathRegistry),
      {
        ...defaultDocumentSyncOperations,
        sendDocument: (conflict) => {
          updateWebview(undefined, conflict);
        },
      }
    );

    // Update the webview when the document changes
    const changeDocumentSubscription = vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() !== document.uri.toString()) {
        return;
      }
      // 自分の反映のエコーや、内容の変わらない状態変化（未保存状態の変化など）は送らない
      if (documentSync.isOwnChange(e)) {
        return;
      }
      updateWebview(toUpdateReason(e.reason));
    });

    // VS Code側からの保存（メニューの「保存」など）の前に、WebViewの未反映の編集を反映させる
    const willSaveSubscription = vscode.workspace.onWillSaveTextDocument((e) => {
      if (e.document.uri.toString() === document.uri.toString()) {
        flushBeforeManualSave(e, editorPanel, documentSync.isSaving);
      }
    });

    // Receive message from the webview.
    // メッセージは届いた順に1つずつ処理する（反映の途中で保存やエクスポートが割り込まないようにする）
    const lanes = new TaskLanes((error) => {
      console.error("Markdown WYSIWYG Editor: failed to handle a webview message", error);
    });
    const webviewReceiveMessageSubscription = webviewPanel.webview.onDidReceiveMessage(
      (e: Message) => {
        lanes.run("document", () =>
          handleMessage(e, {
            document,
            webviewPanel,
            extensionPath: this.context.extensionPath,
            applyWebviewText: (text, origin) => documentSync.apply(text, origin),
            saveWebviewText: (text, origin) => documentSync.save(text, origin),
            runInBackground: (lane, task) => {
              lanes.run(lane, task);
            },
            onWebviewStarted: () => {
              documentSync.restart();
            },
            updateWebview: () => {
              updateWebview();
            },
            updateTheme,
            sendDocumentInfo,
            sendSettings,
            getThemeKind: () => EditorProvider.getThemeKind(),
            completeFlush: (requestId) => {
              editorPanel.completeFlush(requestId);
            },
            onInitialized: () => {
              editorPanel.markReady();
              anchorReveal.ready(document.uri.toString(), (anchor) => {
                void webviewPanel.webview.postMessage({
                  type: "revealAnchor",
                  payload: { anchor },
                } satisfies RevealAnchorMessage);
              });
            },
          })
        );
      }
    );

    // CSSファイルの変更を監視
    const cssWatchers: vscode.FileSystemWatcher[] = [];
    function updateCssWatchers() {
      // 既存のウォッチャーを破棄
      for (const watcher of cssWatchers) {
        watcher.dispose();
      }
      cssWatchers.length = 0;

      const cssPaths = getCustomCssPaths();
      for (const cssPath of cssPaths) {
        // 読み込みと同じ規則で解決したパスを監視する
        const target = getCustomCssWatchTarget(cssPath, { baseDir: getCustomCssBaseDir(document) });
        if (target === undefined) continue;
        const watcher = vscode.workspace.createFileSystemWatcher(
          new vscode.RelativePattern(vscode.Uri.file(target.baseDir), target.fileName)
        );
        watcher.onDidChange(() => {
          sendSettings();
        });
        watcher.onDidCreate(() => {
          sendSettings();
        });
        watcher.onDidDelete(() => {
          sendSettings();
        });
        cssWatchers.push(watcher);
      }
    }
    updateCssWatchers();

    // Make sure we get rid of the listener when our editor is closed.
    webviewPanel.onDidDispose(() => {
      editorPanel.dispose();
      anchorReveal.close(document.uri.toString());
      themeChangeSubscription.dispose();
      changeDocumentSubscription.dispose();
      willSaveSubscription.dispose();
      webviewReceiveMessageSubscription.dispose();
      configChangeSubscription.dispose();
      for (const watcher of cssWatchers) {
        watcher.dispose();
      }
    });
  }

  private static getThemeKind(): ThemeKind {
    switch (vscode.window.activeColorTheme.kind) {
      case vscode.ColorThemeKind.Light:
      case vscode.ColorThemeKind.HighContrastLight:
        return "light";
      case vscode.ColorThemeKind.Dark:
      case vscode.ColorThemeKind.HighContrast:
        return "dark";
      default:
        return "light"; // Default to light if unknown
    }
  }

  /**
   * Get the static HTML used for in our editor's webviews.
   */
  private getHtmlForWebview(webview: vscode.Webview, document: vscode.TextDocument): string {
    const extensionUri = this.context.extensionUri;
    // The CSS file from the React build output
    const stylesUri = getUri(webview, extensionUri, ["webview-ui", "build", "assets", "index.css"]);
    // The JS file from the React build output
    const scriptUri = getUri(webview, extensionUri, ["webview-ui", "build", "assets", "index.js"]);

    // Use a nonce to whitelist which scripts can be run
    return buildWebviewHtml({
      cspSource: webview.cspSource,
      stylesUri: stylesUri.toString(),
      scriptUri: scriptUri.toString(),
      nonce: getNonce(),
      lang: vscode.env.language,
      documentUri: document.uri.toString(),
    });
  }
}
