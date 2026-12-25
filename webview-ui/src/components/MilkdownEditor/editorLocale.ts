import { Crepe, type CrepeConfig } from "@milkdown/crepe";

/** 「/」メニューに追加するHTMLの項目 */
export const htmlMenuLabel = "HTML";

/** エディタ（Crepe）が表示する文言の日本語訳 */
export const editorLocale = {
  [Crepe.Feature.CodeMirror]: {
    previewToggleText: (previewOnly: boolean) =>
      previewOnly ? "ソースを表示" : "プレビューを表示",
    previewLabel: "プレビュー",
    previewLoading: "読み込み中...",
    copyText: "コピー",
    searchPlaceholder: "言語を検索",
    noResultText: "該当する言語がありません",
  },
  [Crepe.Feature.Placeholder]: {
    text: "入力してください（/ でメニュー）",
  },
  [Crepe.Feature.BlockEdit]: {
    textGroup: {
      label: "テキスト",
      text: { label: "段落" },
      h1: { label: "見出し1" },
      h2: { label: "見出し2" },
      h3: { label: "見出し3" },
      h4: { label: "見出し4" },
      h5: { label: "見出し5" },
      h6: { label: "見出し6" },
      quote: { label: "引用" },
      divider: { label: "区切り線" },
    },
    listGroup: {
      label: "リスト",
      bulletList: { label: "箇条書きリスト" },
      orderedList: { label: "番号付きリスト" },
      taskList: { label: "タスクリスト" },
    },
    advancedGroup: {
      label: "その他",
      image: { label: "画像" },
      codeBlock: { label: "コードブロック" },
      table: { label: "表" },
      math: { label: "数式" },
    },
  },
  [Crepe.Feature.Toolbar]: {
    boldLabel: "太字",
    italicLabel: "斜体",
    strikethroughLabel: "取り消し線",
    codeLabel: "インラインコード",
    linkLabel: "リンク",
    latexLabel: "数式",
  },
  [Crepe.Feature.LinkTooltip]: {
    inputPlaceholder: "リンクを貼り付け...",
  },
  [Crepe.Feature.ImageBlock]: {
    inlineUploadButton: "アップロード",
    inlineUploadPlaceholderText: "またはリンクを貼り付け",
    blockUploadButton: "ファイルをアップロード",
    blockUploadPlaceholderText: "または画像のリンクを貼り付け",
    blockCaptionPlaceholderText: "画像の説明を入力",
  },
} satisfies CrepeConfig["featureConfigs"];
