# CLAUDE.md

VSCode用のMarkdown WYSIWYGエディタ拡張機能。VSCode拡張機能（`src/`、esbuild）と、WebView UI（`webview-ui/`、React + Vite）で構成する。

## 基本ルール

- 必ず日本語で回答してください。
- 指示や仕様に疑問があれば作業を中断し、質問すること。
- `main` で直接実装せず、作業ブランチを切る。
- 実装はt-wadaの推奨するTDDで進める。
- 複数ファイルにまたがる変更や仕様判断を伴う変更は、`feature-development-flow` スキルのフローで進める。それ以外の小さな修正は直接実装してよい。
- 実装完了時に `check-creation` スキルの品質チェックを実行し、エラーや警告がない状態にする。
- UI・React開発の前に、Storybook MCPサーバーを呼び出して指示を確認する（`storybook-dev` スキル参照）。
- 同様のミスを複数回指摘されたら、一般化した再発防止ルールを本ファイルに追記し、ユーザーに伝える。

## アーキテクチャ

- `src/editor/editorProvider.ts`: CustomTextEditorProviderの実装。WebViewを生成する。
- `webview-ui/src/App.tsx`: エディタ本体。編集はMilkdown（Crepe）、Readonly表示はreact-markdownを使う。
- 両者は `postMessage` で通信する。メッセージの型は `src/message/messageTypeToWebview.ts`（Extension → WebView）と `src/message/messageTypeToExtention.ts`（WebView → Extension）にある。
- WebView → Extensionの `update` はTextDocumentへの反映だけで、保存はしない。`save` は反映してから保存する。
- WebViewから受け取るメッセージは `src/message/validateWebviewMessage.ts` が実行時に検証する。メッセージ種別を追加したり、payloadの必須項目を変えたりしたら、検証関数も更新すること。

- WebViewの編集（`origin`）と拡張機能からの更新（`state`）には番号を付け、行き違いは `src/editor/documentRevisions.ts` が取り込む。
- `formal/` に、同期・メッセージの順番・PlantUMLサーバーなどのQuint / Alloyのモデルがある。対応する動作を変えるときは、モデルも合わせて `formal/verify.sh` で検証する（通常のチェックとCIには含めない）。

## テスト

- webview-uiはVitestの4プロジェクト（`unit` / `storybook` / `gherkin` / `gherkin-browser`）で構成する。`pnpm run test:unit` と `test:story` だけではGherkinが実行されないため、全体の確認には `pnpm test` を使う。
- 拡張機能はvscode-test（mocha）で、`src/test/cucumber.test.ts` からcucumber-jsを起動する。step定義からは `vscode` APIを使える。

## Gherkinの規約

- webview-ui（jsdom）: `*.feature` + `*.steps.ts`。webview-ui（実ブラウザ）: `*.browser.feature` + `*.browser.steps.ts`。拡張機能: `src/test/features/**`（strictモード）。
- stepの名前空間は1つにまとまっている。stepが衝突（ambiguous）しないよう、ドメインごとに名前を付ける。
- featureは、対応するstep定義と一緒にコミットする（片方だけだとテストが失敗する）。
- 状態はシナリオ内で `world.data` に持たせる（quickpickle）。
- 未定義・保留中のstepと、シナリオが0件の場合は失敗になる。

## テストの落とし穴

- `webview-ui/.storybook/vitest.setup.ts` に `setProjectAnnotations` という文字列を書かない。コメント内でも、addon-vitestがpreviewの自動適用をスキップしStorybookテストがすべて失敗する。
- jsdomのstepでは `vi.mock` を使わず、`vi.spyOn` を使い、後で必ず復元する。
- ブラウザのstepでは `expect.element(..., { timeout: 1000 })` のようにtimeoutを明示する。指定しないと失敗が「Step timed out」としか表示されない。
- `out/` に古いコンパイル済みstepが残っていると、ambiguous stepのエラーになる。step定義を移動・改名したときは `out/` を削除してから `pnpm run compile-tests` をやり直す。
- `pnpm run test:extension` は `dist/` が必要。先に `node esbuild.js`（または `pnpm run compile`）でビルドする。
- Viteの依存再最適化によるリロードで、`Failed to fetch dynamically imported module` が一度だけ発生することがある。コードの問題ではないので、もう一度実行する。
