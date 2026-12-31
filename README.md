# VSCode Markdown WYSIWYG Editor

Visual Studio Code用のMarkdown WYSIWYGエディタ拡張機能です。

## 概要

Milkdown（Crepe）を使用したリッチなMarkdownエディタで、従来のテキストベースのMarkdown編集とは異なり、WYSIWYGスタイルでの直感的な編集が可能です。読み取り専用（Readonly）表示にはreact-markdownを使用します。

## 主要機能

- **WYSIWYG編集**: Milkdown（Crepe）を使用した直感的なMarkdown編集
- **表の挿入**: ツールバーの「表を挿入」か、行頭で「/」を入力すると出るメニューの「表」から、大きさを選んで空の表を挿入します。マス目をなぞってクリックするか（最大10行×10列）、行数と列数を入力します（2〜100行、1〜20列。行数には見出し行を含みます）。文字のある段落や、表・リスト・コードブロックの中では、その直後に挿入します
- **閲覧モード（Readonly）**: ツールバーのボタンで編集モードと読み取り専用の表示を切り替えます。閲覧モードの表示はreact-markdownで描画し、画像の貼り付けとドロップは無効になります。切り替えやテーマの変更の後も、読んでいた見出しの付近を表示します。数式（`$…$`、`$$…$$`、`latex` / `math` のコードブロック）はKaTeXで表示し、`$5 から $10` のような金額は数式にしません
- **アウトライン**: 見出しの一覧をサイドバーに表示し、クリックで該当の見出しへジャンプします（編集モード、閲覧モードの両方）。現在位置の見出しを強調し、Escで閉じます。モードとアウトラインの開閉は、ウィンドウの再読み込みやタブの復元後も引き継ぎます
- **フロントマター**: 文書先頭のYAMLフロントマターを、閲覧モードでは表の形で表示します。編集モードでは本文の上の「フロントマター」を開くと、表かYAMLで編集できます。表では値・配列の要素・キー名の変更と、行の追加・削除ができ、変えた箇所以外の書式やコメントはそのまま残ります。ネストした値などはYAMLで編集します（書式が正しくない間は文書に反映しません）。フロントマターのない文書では「フロントマターを追加」から作成できます
- **HTML**: 編集モードでも、HTMLを閲覧モードと同じ基準で無害化して描画します
  - ブロックのHTML（`<div>`、`<details>`、`<table>` など）は、「HTMLを編集」ボタンか、選択してEnterで、その場でソースを編集できます。Ctrl+Enter（macOSではCmd+Enter）か欄の外のクリックで確定し、Escで取り消します。行頭の「/」メニューの「HTML」で新しく挿入できます
  - 文中のHTML（`<kbd>`、`<sub>`、`<span style>`、`<br>`、`<img>` など）は、カーソルが触れている間だけタグを表示します。タグのクリックか、選択してEnterで編集できます。開始タグと終了タグは、名前の変更も削除も連動します
  - 本文に `<kbd>` のように文中のタグを入力すると、`>` を入力した時点でHTMLになります。直後のBackspaceで文字に戻せます
  - 途中に空行があって分かれた開始・終了タグや、`<mark>` など無害化で許可されないタグは、タグのまま表示します。コメント、`<script>`、`<iframe>` などはソースのまま表示します
- **エクスポート**: WYSIWYGエディタの右クリックメニュー、タイトルバーの「…」メニュー、コマンドパレットから実行します。未保存の編集も出力に反映され、エクスポートしても文書は保存されません。YAMLフロントマターは出力に含まれません
  - HTML
  - ブログ用HTML（`markdownWysiwygEditor.blogExport.useShadowDom` でShadow DOMによるスタイル分離を選べます）
  - PDF（印刷用のHTMLをブラウザで開き、ブラウザの印刷機能でPDFとして保存します）
  - どの形式でも、文書に書いたHTMLのうちスクリプトを実行するもの（`<script>`、`onclick` などのイベント属性、`javascript:` のリンク、`<object>` など）は出力から取り除きます。`<iframe>` による外部ページの埋め込み、`class`、`style` は残ります
- **カスタムCSS**: `markdownWysiwygEditor.customCssPaths` で指定したCSSを、エディタ、プレビュー、HTML/PDFエクスポートに適用します
- **キーボードショートカット**: Ctrl+S（macOSではCmd+S）で保存、Undo、Redoなどの基本操作（閲覧モードでは、UndoとRedoは働きません）
- **画像サポート**:
  - ドラッグ&ドロップまたはペーストで画像を挿入
  - Markdownファイルと同じディレクトリに保存し、相対パスを自動生成（ファイルとして保存されていない文書では、先に文書を保存する必要があります）
  - ワークスペースフォルダまたは文書のディレクトリ内の画像は、相対パス・絶対パスのどちらでも表示できます
  - 画像の大きさを変えると、倍率を代替テキストの後ろに書きます（`![代替テキスト|0.50](image.png)`、代替テキストがなければ `![0.50](image.png)`）。等倍のときは書きません
- **ダイアグラムサポート**:
  - Mermaidのプレビュー表示・編集（HTML/ブログ用HTML/PDFのエクスポートでは画像として出力）
  - PlantUMLのプレビュー表示・編集（HTML/ブログ用HTML/PDFのエクスポートでは画像として出力。ローカルのPlantUMLサーバーで動作。JavaとPlantUMLのjarが必要です。後述の「PlantUMLの準備」を参照）
- **テーマ対応**: VSCodeのテーマに自動追従（light/dark）。設定で固定することもできます

## 開き方

- エクスプローラーやタブの右クリックメニュー、エディタタイトルのアイコン、コマンドパレットの「Markdown WYSIWYG: WYSIWYGエディタで開く」で開きます
- 対象は `.md` と `.markdown` のファイルです。「エディターを再度開く」や `workbench.editorAssociations` でも選べます
- 同じグループで同じ文書をテキストとして開いている場合は、そのタブを置き換えます。未保存の内容、タブの位置、固定は保たれます（古いVS Codeでは、未保存の文書に限りテキストのタブを残します）
- WYSIWYGエディタのタイトルのアイコンや「テキストエディタで開く」で、テキストエディタに戻ります
- 右クリックメニューには、VS Code標準の切り取り・コピー・貼り付けとエクスポートを表示します

## 保存の動作

- WebView上で編集すると、少し間を置いてVS Codeの文書に反映され、タブに未保存の印（●）が表示されます
- Ctrl+S（macOSではCmd+S）で保存します。メニューの「ファイル > 保存」でも保存できます。`files.autoSave` を有効にしている場合は、VS Codeの自動保存として動作します
- 未保存の変更があるタブを閉じようとすると、VS Codeが保存するかどうかを確認します
- メニューからの保存では、WebViewでの直前の編集を文書へ反映してから保存します
- 編集していない文書を保存しても、ファイルの内容は変化しません。改行コード（CRLF/LF）も文書に合わせて保たれます
- 文書が外部（別のエディタなど）で変更された場合は、未反映の編集と3-wayマージして取り込みます。競合した箇所は編集中の内容を優先し、ツールバー下のバナーで通知します。ただし、フロントマターとHTMLのソースの編集欄で確定していない入力は、同じ箇所が外部で変わると、外部の内容に置き換わります

## リンクの操作

- 編集モード: クリックはカーソルの移動だけです。Ctrl+クリック（macOSではCmd+クリック）でリンクを開きます
- 閲覧モード: クリックで開きます
- ローカルファイルへのリンクは、文書のディレクトリを基準に解決してVS Codeで開きます。`other.md#見出し` は、開いた先の見出しへ移動します（テキストエディタでは見出しの行を選択します）
- `#見出し` は文書内の見出しへ移動し、`http(s)` と `mailto` は既定の方法で開きます

## インストール

### 開発環境のセットアップ

Node.js 24と[pnpm](https://pnpm.io/ja/)を使用します。pnpmのバージョンは `package.json` の `packageManager` で固定しています。

```bash
# すべての依存関係をインストール（ルート + webview-ui のpnpmワークスペース）
pnpm install
```

### ビルド

```bash
# 開発ビルド
pnpm run compile

# 本番ビルド（VSIXパッケージ作成用）
pnpm run package

# VSIXパッケージの作成
pnpm exec vsce package --no-dependencies
```

## 開発

### ウォッチモード

```bash
# 拡張機能とWebView UIの自動ビルド
pnpm run watch
```

### デバッグ

1. VSCodeで本プロジェクトを開く
2. F5キーを押してExtension Development Hostを起動
3. `.md`ファイルを開き、エディタタイトルのアイコンから「WYSIWYGエディタで開く」を選択

## コマンド一覧

### ルートディレクトリ（VSCode拡張機能）

```bash
pnpm run install:all     # ルートとwebview-uiの両方の依存関係をインストール
pnpm run compile         # 型チェック、lint、ビルドを実行
pnpm run watch           # 開発時のウォッチモード（esbuildとtsc）
pnpm run package         # 本番ビルド（webview-uiのビルドも含む）
pnpm run check-types     # TypeScriptの型チェック
pnpm run lint            # ESLintの実行
pnpm run test            # vscode-testでテスト実行
pnpm run format          # Prettierでフォーマット
```

### webview-ui ディレクトリ（React UI）

```bash
cd webview-ui

pnpm run start           # Vite開発サーバー起動
pnpm run build           # 本番ビルド
pnpm run test            # 全テスト実行（unit + storybook）
pnpm run test:unit       # ユニットテストのみ
pnpm run test:story      # Storybookテストのみ
pnpm run test:property   # プロパティベーステスト
pnpm run storybook       # Storybook開発サーバー（ポート6006）
pnpm run check-types     # TypeScriptの型チェック
pnpm run lint            # ESLint + Markuplintの実行
pnpm run format          # Prettierでフォーマット
```

## テスト

### 品質チェック（実装完了時に実行）

```bash
# ルートディレクトリ
pnpm run check-types && pnpm run lint && pnpm test

# webview-uiディレクトリ
cd webview-ui
pnpm run check-types && pnpm run lint && pnpm test
```

### テスト構成

webview-ui（Vitest）では次のテストプロジェクトを構成しています：
- `unit`: jsdom環境でのユニットテスト（`src/**/*.{test,spec}.*`）。fast-checkによるプロパティベーステストを含む
- `storybook`: Playwrightを使用したStorybookコンポーネントテスト
- `gherkin`: jsdom環境で実行するGherkin（`*.feature` + `*.steps.ts`）
- `gherkin-browser`: 実ブラウザで実行するGherkin（`*.browser.feature` + `*.browser.steps.ts`）

拡張機能側は、vscode-test（mocha）の中でcucumber-jsを実行します（`src/test/features/**`）。
`pnpm run test:extension` を実行する前に、`pnpm run compile-tests` と `node esbuild.js` で `out/` と `dist/` を用意してください（`pnpm test` の `pretest` が実施します）。

## アーキテクチャ

### プロジェクト構造

本プロジェクトは2つの主要コンポーネントで構成されています：

1. **VSCode拡張機能**（`src/`）- esbuildでバンドル
2. **WebView UI**（`webview-ui/`）- ReactアプリケーションをViteでビルド

### 拡張機能とWebView間の通信

`postMessage` APIを使用した双方向メッセージング：

**Extension → WebView**（`src/message/messageTypeToWebview.ts`）
- `update`: Markdownテキストの更新
- `updateTheme`: テーマ（light/dark）の変更
- `updateSettings`: テーマ設定とカスタムCSSの更新
- `saveImageResult`: 画像保存の結果
- `documentInfo`: 文書のディレクトリとベースURI
- `plantUmlResult`: PlantUMLの描画結果（SVGまたはエラー）
- `exportResult`: エクスポートの結果
- `revealAnchor`: 開いた文書の見出しへの移動要求

**WebView → Extension**（`src/message/messageTypeToExtention.ts`）
- `init`: 初期化リクエスト
- `update`: 編集内容を文書へ反映（保存はしない）
- `save`: 編集内容を反映して保存
- `reload`: 再読み込みリクエスト
- `saveImage`: 画像の保存
- `renderPlantUml`: PlantUMLの描画要求
- `saveSettings`: テーマ設定の保存
- `openFile`: リンク先ファイルを開く
- `exportHtml` / `exportBlogHtml` / `exportPdf`: エクスポート

編集（`update` / `save`）と更新（`update`）には通し番号を付け、行き違ったときは編集した部分だけを取り込みます。PlantUMLの描画とエクスポートは、編集の反映と保存を待たせないように別の順番待ちで処理します。これらの動作は `formal/` のQuintとAlloyのモデルで検証しています（[使い方](formal/README.md)）。

WebViewから受け取るメッセージは、拡張機能側で実行時に形式を検証します。不正な形式のメッセージは無視されます。

### 主要コンポーネント

- **EditorProvider**（`src/editor/editorProvider.ts`）: CustomTextEditorProviderの実装。WebViewの生成とメッセージハンドリング
- **App**（`webview-ui/src/App.tsx`）: WYSIWYGエディタのReactコンポーネント。Milkdown（Crepe）を使用

### パスエイリアス

- `@/`: `src/`（拡張機能）
- `@message/`: `src/message/`（webview-ui）

## 設定

設定のキーはすべて `markdownWysiwygEditor.` で始まります。

| 設定 | 既定値 | 説明 |
|---|---|---|
| `plantumlJarPath` | `""` | PlantUMLのjar（`plantuml.jar`）の絶対パス。先頭の `~` はホームディレクトリに展開します。PlantUMLのプレビューに必要です。スコープはmachineです |
| `javaPath` | `""` | Java実行ファイルのパス。未設定の場合は `JAVA_HOME` または `PATH` から検出します。スコープはmachineです |
| `plantumlServerPort` | `8888` | ローカルのPlantUMLサーバーのポート番号。変更は反映されます。指定したポートを他のプロセス（別のVS Codeのウィンドウなど）が使っているときは、空いている別のポートで起動します |
| `theme` | `"auto"` | `auto`（VS Codeのテーマに追従）/ `light` / `dark`。ツールバーから変更した場合、ワークスペース設定に値があればワークスペース設定へ、なければユーザー設定へ保存します |
| `customCssPaths` | `[]` | カスタムCSSファイルのパス（複数指定可）。エディタ、プレビュー、HTML/PDFエクスポートに適用します。相対パスは、文書が属するワークスペースフォルダを基準に解決します。先頭の `~` はホームディレクトリに展開します。どのワークスペースフォルダにも属さない文書では、相対パスは使えません |
| `blogExport.useShadowDom` | `false` | ブログ用HTMLのエクスポートで、Shadow DOMを使ってスタイルを完全に分離します。ブログプラットフォームがJavaScriptを許可している場合に有効です |

```json
{
  "markdownWysiwygEditor.plantumlJarPath": "~/tools/plantuml.jar",
  "markdownWysiwygEditor.javaPath": "/path/to/java",
  "markdownWysiwygEditor.plantumlServerPort": 8888,
  "markdownWysiwygEditor.theme": "auto", // "auto" | "light" | "dark"
  "markdownWysiwygEditor.customCssPaths": ["styles/custom.css"],
  "markdownWysiwygEditor.blogExport.useShadowDom": false
}
```

### PlantUMLの準備

PlantUMLのjarは拡張機能に同梱していません。https://plantuml.com/download から `plantuml.jar` をダウンロードし、`plantumlJarPath` に絶対パスを指定してください。あわせて、Javaが実行できる必要があります。

`plantumlJarPath` が未設定、またはファイルが存在しない場合、PlantUMLのプレビューは描画されず、設定エラーが通知されます（「設定を開く」ボタン付き。通知は1回だけ表示されます）。PlantUMLの描画要求には応答待ちの上限（既定60秒）があり、超えるとエラーを表示します。

### 制限モード（信頼されていないワークスペース）

`javaPath` と `plantumlJarPath` はmachineスコープの設定で、実行ファイルのパスを指すため、ワークスペース側の設定では上書きできません。また、信頼されていないワークスペース（制限モード）では、これらの設定は使用されません。PlantUMLを使う場合は、ワークスペースを信頼するか、ユーザー設定で指定してください。

## ライセンス

このプロジェクトのライセンス情報については、リポジトリを参照してください。

## リポジトリ

https://github.com/natsuyasai/vscode-markdown-wysiwyg-editor