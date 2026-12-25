# language: ja
機能: 編集モードでのHTMLブロックの表示
  編集モードのHTMLブロックは、閲覧モードと同じ基準で描画した結果を表示する。
  表示だけを差し替えるため、編集していないHTMLは書かれたとおりに保存される。

  シナリオ: ブロックのHTMLは、タグではなく描画結果が表示される
    前提 編集モードで次のMarkdownを開く:
      """
      <p align="center">中央の<b>文章</b></p>
      """
    ならば HTMLブロックの描画結果に"中央の文章"が表示される
    かつ 編集領域に"<p"という文字は表示されない

  シナリオ: 相対パスの画像は、文書のディレクトリから読み込まれる
    前提 編集モードの文書のディレクトリが"https://base.example/dir"である
    かつ 編集モードで次のMarkdownを開く:
      """
      <p align="center"><img src="images/a.png" alt="図"></p>
      """
    ならば HTMLブロックの画像の参照先は"https://base.example/dir/images/a.png"になる

  シナリオ: 空行で分断された折りたたみは、タグが名札になり、間の本文を編集できる
    前提 編集モードで次のMarkdownを開く:
      """
      <details>
      <summary>見出し</summary>

      中身の文章

      </details>
      """
    ならば HTMLの名札は次の順に並んでいる:
      | text                               |
      | <details> <summary>見出し</summary> |
      | </details>                         |
    もし 編集領域の段落"中身の文章"の末尾に"を追記"と入力する
    ならば 最後の変更通知は、次の文字列で始まる:
      """
      <details>
      <summary>見出し</summary>

      中身の文章を追記

      </details>
      """

  シナリオ: 描画しても見えないHTMLは、ソースのまま表示される
    前提 編集モードで次のMarkdownを開く:
      """
      <!-- 覚え書き -->

      <iframe src="https://example.com"></iframe>
      """
    ならば 編集領域に"<!-- 覚え書き -->"という文字は表示されている
    かつ 編集領域に"<iframe src="という文字は表示されている

  シナリオ: 折りたたみの開閉とキー操作で、文書は変わらない
    前提 編集モードで次のMarkdownを開く:
      """
      <details>
      <summary>見出し</summary>
      隠れた中身
      </details>

      本文の段落
      """
    もし HTMLブロックの折りたたみの見出し"見出し"をクリックする
    ならば HTMLブロックの折りたたみは開いている
    もし HTMLブロックの折りたたみの見出しで"{Enter}"を入力する
    ならば HTMLブロックの折りたたみは閉じている
    もし HTMLブロックの折りたたみの見出しで"x{Backspace}{Delete}"を入力する
    ならば HTMLブロックの操作による変更通知は届かない

  シナリオ: 画面に固定する指定のあるHTMLも、ブロックの位置に表示される
    前提 編集モードで次のMarkdownを開く:
      """
      本文の段落

      <div style="position: fixed; top: 0; left: 0">固定された文章</div>
      """
    ならば HTMLブロックの"固定された文章"は、段落"本文の段落"より下に表示される

  シナリオ: HTMLを含む文書は、そのままの文字列で往復する
    前提 往復の確認のため、編集モードで次のMarkdownを末尾に改行を1つ付けて開く:
      """
      <DIV  class=note
        data-x='1'>本文 &amp; <br/>
      </DIV>

      <!-- 覚え書き

      続き -->

      <details>
      <summary>見出し</summary>

      中身

      </details>

      - 項目

        <table><tr><td>セル</table>
      """
    ならば 往復した読み込み完了の通知は、開いたMarkdownと完全に一致する
