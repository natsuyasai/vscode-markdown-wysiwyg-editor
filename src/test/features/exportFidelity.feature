# language: ja
機能: エクスポートしたHTMLが編集画面の内容を再現する
  見出しへのリンク・脚注・数式・コードの色分けは、HTML・ブログ用HTML・PDFのどれでも使える。

  背景:
    前提 次のMarkdown:
      """
      [移動](#表)

      ## 表

      脚注[^1]と数式 $x^2$

      ```js
      const a = 1;
      ```

      [^1]: 脚注の内容
      """

  シナリオ: HTMLファイル
    もし HTMLファイルとしてエクスポートする
    ならば HTMLに"<h2 id=\"表\">"が含まれる
    かつ HTMLに"id=\"fn:1\""が含まれる
    かつ HTMLに"<math"が含まれる
    かつ HTMLに"hljs-keyword"が含まれる

  シナリオ: PDF用のHTML
    もし PDF用のHTMLを生成する
    ならば HTMLに"<h2 id=\"表\">"が含まれる
    かつ HTMLに"id=\"fn:1\""が含まれる
    かつ HTMLに"<math"が含まれる
    かつ HTMLに"hljs-keyword"が含まれる

  シナリオ: ブログ用HTMLのidは、埋め込み先のページのidと重ならないよう接頭辞を持つ
    もし ブログ用HTMLファイルとしてエクスポートする
    ならば HTMLに"<h2 id=\"mwe-表\">"が含まれる
    かつ HTMLに"href=\"#mwe-%E8%A1%A8\""が含まれる
    かつ HTMLに"id=\"mwe-fn:1\""が含まれる

  シナリオ: Shadow DOMのブログ用HTMLは、ページ内リンクをスクリプトで移動する
    もし Shadow DOMのブログ用HTMLファイルとしてエクスポートする
    ならば HTMLに"<h2 id=\"表\">"が含まれる
    かつ HTMLに"shadow.getElementById"が含まれる

  シナリオ: ダークテーマの印刷用HTMLは、印刷時にlightの配色へ切り替える
    もし ダークテーマでPDF用のHTMLを生成する
    ならば HTMLに"--mwe-heading: #ffffff;"が含まれる
    かつ HTMLの印刷時の指定に"--mwe-heading: #24292e;"が含まれる
    かつ HTMLの印刷時の指定に"--mwe-table-header-background: #f6f8fa;"が含まれる

  シナリオ: タスクの項目は中黒なしで出力される
    前提 次のMarkdown:
      """
      - [x] 済
      - 通常
      """
    もし ブログ用HTMLファイルとしてエクスポートする
    ならば HTMLに"<li class=\"task-list-item\">"が含まれる
    かつ HTMLに"<li>通常</li>"が含まれる
