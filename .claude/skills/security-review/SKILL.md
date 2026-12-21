---
description: "この拡張機能のセキュリティレビューを実施する（WebView, XSS, 依存関係脆弱性, パストラバーサル）"
user-invocable: true
allowed-tools: "Read, Glob, Grep, Bash"
---

# セキュリティレビュー

読み取りのみで行い、自動修正はしない。問題は深刻度（Critical/High/Medium/Low）・場所・推奨対応を付けて報告し、問題のなかった観点も示す。

一般的な観点に加えて、次の箇所を必ず確認する。

- **CSP**: `src/editor/webviewHtml.ts`
- **WebViewからのメッセージ検証**: `src/message/validateWebviewMessage.ts` と、処理側の `src/editor/MessageHandler.ts`
- **WebView側の受信**: `webview-ui/src/` の `addEventListener("message", ...)`
- **HTML・SVGの無害化**: `webview-ui/src/utilities/markdownViewerSanitizeSchema.ts`、`webview-ui/src/utilities/sanitizeDiagramSvg.ts`、`dangerouslySetInnerHTML` の使用箇所、`src/export/` のHTML生成
- **文書や設定に由来するパス**: `src/editor/imageStorage.ts`、`src/export/imageEmbedder.ts`、`src/util/customCssLoader.ts`、`src/plantuml/jarPath.ts`、`MessageHandler.ts` の `openFile`
- **外部プロセスとローカルサーバー**: `src/plantuml/`
- **依存関係**: ルートで `pnpm audit`（ワークスペース全体が対象）
