# language: ja
@html-edit
機能: 編集モードでの文中のHTMLの表示と編集
  文中のHTMLは、対応する開始・終了タグの間を描画し、タグは普段は隠す。カーソルか選択が触れている間だけタグを表示する。
  表示されたタグは、クリックか、選択してEnterで編集できる。組のタグは、名前も削除も連動する。

  シナリオ: 段落・見出し・表のセルの文中のHTMLを描画し、タグを隠す
    前提 HTMLを編集するため次の文書を開く:
      """
      段落の<kbd>Ctrl</kbd>と<span style="color: red">赤</span>

      ## 見出しの<sub>下付き</sub>

      | 表の<sup>上付き</sup> |
      | - |
      | 1行目<br>2行目 |
      """
    ならば 文中のHTMLとして次の要素が描画されている:
      | 要素 | 文字     |
      | kbd  | Ctrl     |
      | span | 赤       |
      | sub  | 下付き   |
      | sup  | 上付き   |
    かつ 見えているHTMLのタグはない
    かつ 表のセルの"1行目"は"2行目"より上に表示される

  シナリオ: カーソルが触れたタグだけを表示し、離れると隠す
    前提 HTMLを編集するため次の文書を開く:
      """
      前<kbd>Ctrl</kbd>後ろの文字と<sub>下</sub>

      別の段落
      """
    もし 文中のHTMLの文字"Ctrl"をクリックする
    ならば 見えているHTMLのタグは"<kbd>,</kbd>"である
    もし HTMLの編集中に段落"別の段落"をクリックする
    ならば 見えているHTMLのタグはない

  シナリオ: タグに触れていないときのクリックで、文字を選択してしまわない
    前提 HTMLを編集するため次の文書を開く:
      """
      前<span style="color: red">長めの赤い文字</span>後
      """
    もし 文中のHTMLの文字"長めの赤い文字"をクリックする
    ならば 編集領域で選択されている文字は""である

  シナリオ: 描画された文字の中と、間のMarkdownをふつうに編集できる
    前提 HTMLを編集するため次の文書を開く:
      """
      <u-x>未知</u-x>と<kbd>Ctrl</kbd>
      """
    もし 文中のHTMLの文字"Ctrl"をクリックする
    かつ HTMLの編集中に"{End}"と、間を空けて1つずつ入力する
    かつ HTMLの編集中に"{ArrowLeft}{ArrowLeft}"と、間を空けて1つずつ入力する
    かつ HTMLの編集中に"+C"とキー入力する
    ならば HTMLの編集後の文書は次のとおりになる:
      """
      <u-x>未知</u-x>と<kbd>Ctrl+C</kbd>
      """

  シナリオ: 矢印キーで、タグを1つずつ選択しながら通り抜ける
    前提 HTMLを編集するため次の文書を開く:
      """
      前<kbd>C</kbd>後
      """
    もし HTMLの編集中に段落"前C後"の先頭にカーソルを置く
    かつ HTMLの編集中に"{ArrowRight}"と、間を空けて1つずつ入力する
    ならば 見えているHTMLのタグは"<kbd>,</kbd>"である
    もし HTMLの編集中に"{ArrowRight}{ArrowRight}x{ArrowRight}{ArrowRight}{ArrowRight}y"と、間を空けて1つずつ入力する
    ならば HTMLの編集後の文書は次のとおりになる:
      """
      前<kbd>xC</kbd>y後
      """

  シナリオアウトライン: 片方のタグを消すと、もう片方も消えて中の文字が残る（<操作>）
    前提 HTMLを編集するため次の文書を開く:
      """
      前<kbd>Ctrl</kbd>後
      """
    もし HTMLの編集中に段落"前Ctrl後"の先頭にカーソルを置く
    かつ HTMLの編集中に"<キー>"と、間を空けて1つずつ入力する
    ならば HTMLの編集後の文書は次のとおりになる:
      """
      <結果>
      """

    例:
      | 操作                 | キー                                          | 結果     |
      | 開始タグをDelete     | {ArrowRight}{Delete}                          | 前Ctrl後 |
      | 終了タグをBackspace  | {End}{ArrowLeft}{Backspace}                   | 前Ctrl後 |
      | 選択してBackspace    | {ArrowRight}{ArrowRight}{Backspace}           | 前Ctrl後 |
      | 範囲を選択して入力   | {Shift>}{ArrowRight}{ArrowRight}{/Shift}x     | xCtrl後  |

  シナリオ: 隠れたタグをまたいで選択し、削除する
    前提 HTMLを編集するため次の文書を開く:
      """
      前<kbd>Ctrl</kbd>後
      """
    もし HTMLの編集中に段落"前Ctrl後"の先頭にカーソルを置く
    かつ HTMLの編集中に"{Shift>}{ArrowRight}{/Shift}{Shift>}{ArrowRight}{/Shift}{Shift>}{ArrowRight}{/Shift}"と、間を空けて1つずつ入力する
    ならば 見えているHTMLのタグは"<kbd>,</kbd>"である
    もし HTMLの編集中に"{Delete}"とキー入力する
    ならば HTMLの編集後の文書は次のとおりになる:
      """
      trl後
      """

  シナリオ: 選択したタグの上で文字を入力しても、タグは消えない
    前提 HTMLを編集するため次の文書を開く:
      """
      前<kbd>C</kbd>後
      """
    もし HTMLの編集中に段落"前C後"の先頭にカーソルを置く
    かつ HTMLの編集中に"{ArrowRight}{ArrowRight}x"と、間を空けて1つずつ入力する
    ならば HTMLの編集後の文書は次のとおりになる:
      """
      前<kbd>xC</kbd>後
      """

  シナリオ: 選択したHTMLブロックの上で文字を入力しても、ブロックは消えない
    前提 HTMLを編集するため次の文書を開く:
      """
      <div>文章</div>
      """
    もし HTMLブロックの文字"文章"をクリックする
    かつ HTMLの編集中に"xy"とキー入力する
    ならば HTMLの編集後の文書は次のとおりになる:
      """
      <div>文章</div>

      xy
      """

  シナリオ: 文中のHTMLを含む範囲をコピーして貼り付けると、書き方ごと複製される
    前提 HTMLを編集するため次の文書を開く:
      """
      前<kbd class="a">Ctrl</kbd>後

      末尾
      """
    もし HTMLの編集中に段落"前Ctrl後"の先頭にカーソルを置く
    かつ HTMLの編集中に"{Shift>}{End}{/Shift}{Control>}c{/Control}"と、間を空けて1つずつ入力する
    かつ HTMLの編集中に段落"末尾"をクリックする
    かつ HTMLの編集中に"{End}{Control>}v{/Control}"と、間を空けて1つずつ入力する
    ならば HTMLの編集後の文書は次のとおりになる:
      """
      前<kbd class="a">Ctrl</kbd>後

      末尾前<kbd class="a">Ctrl</kbd>後
      """

  シナリオアウトライン: 表示されたタグをクリックして編集すると、組のタグの名前も変わる（<タグ>）
    前提 HTMLを編集するため次の文書を開く:
      """
      前<kbd class="a">Ctrl</kbd>後
      """
    もし 文中のHTMLの文字"Ctrl"をクリックする
    かつ 見えているHTMLのタグ'<タグ>'をクリックする
    ならば HTMLの編集欄に次の内容が表示される:
      """
      <タグ>
      """
    もし HTMLの編集欄の内容を'<変更後>'にする
    かつ HTMLの編集中に"{Control>}{Enter}{/Control}"とキー入力する
    ならば HTMLの編集欄は閉じている
    かつ フォーカスは編集領域にある
    かつ HTMLの編集後の文書は次のとおりになる:
      """
      <結果>
      """

    例:
      | タグ            | 変更後          | 結果                           |
      | <kbd class="a"> | <sub title="b"> | 前<sub title="b">Ctrl</sub>後  |
      | </kbd>          | </sub>          | 前<sub class="a">Ctrl</sub>後  |
      | <kbd class="a"> | <kbd>           | 前<kbd>Ctrl</kbd>後            |
      | </kbd>          |                 | 前Ctrl後                       |

  シナリオ: タグを選択してEnterで編集し、Enterで確定、Escで取り消す
    前提 HTMLを編集するため次の文書を開く:
      """
      前<kbd>C</kbd>後
      """
    もし HTMLの編集中に段落"前C後"の先頭にカーソルを置く
    かつ HTMLの編集中に"{ArrowRight}{ArrowRight}{Enter}"と、間を空けて1つずつ入力する
    ならば HTMLの編集欄に次の内容が表示される:
      """
      <kbd>
      """
    もし HTMLの編集欄の内容を"<捨てる>"にする
    かつ HTMLの編集中に"{Escape}"とキー入力する
    ならば HTMLの編集欄は閉じている
    かつ HTMLの編集による文書の変更は送られない
    もし HTMLの編集中に"{Enter}"とキー入力する
    かつ HTMLの編集欄の内容を"<b>"にする
    かつ HTMLの編集中に"{Enter}"とキー入力する
    ならば HTMLの編集後の文書は次のとおりになる:
      """
      前<b>C</b>後
      """

  シナリオ: 編集中に保存すると組のタグも合わせて保存され、Escで両方が元に戻る
    前提 HTMLを編集するため次の文書を開く:
      """
      前<kbd>C</kbd>後
      """
    もし 文中のHTMLの文字"C"をクリックする
    かつ 見えているHTMLのタグ"<kbd>"をクリックする
    かつ HTMLの編集欄の内容を"<b>"にする
    かつ HTMLの編集中に"{Control>}s{/Control}"とキー入力する
    ならば 次の内容が保存される:
      """
      前<b>C</b>後
      """
    もし HTMLの編集中に"{Escape}"とキー入力する
    ならば HTMLの編集後の文書は次のとおりになる:
      """
      前<kbd>C</kbd>後
      """

  シナリオ: 閉じていないタグは名札で表示し、クリックして編集できる
    前提 HTMLを編集するため次の文書を開く:
      """
      閉じ忘れ<kbd>の文章

      別の段落
      """
    ならば 見えているHTMLのタグは"<kbd>"である
    もし 見えているHTMLのタグ"<kbd>"をクリックする
    かつ HTMLの編集欄の内容を"**太字**"にする
    かつ HTMLの編集中に段落"別の段落"をクリックする
    ならば HTMLの編集後の文書は次のとおりになる:
      """
      閉じ忘れ**太字**の文章

      別の段落
      """

  シナリオ: 1行だけの画像と文中の画像を描画し、編集できる
    前提 HTMLを編集するため次の文書を開く:
      """
      <img src="data:," width="300">

      <img src="https://base.example/a.png" width="120" alt="図">

      文中の<img src="https://base.example/b.png" alt="絵">です
      """
    ならば 文中のHTMLの画像は"https://base.example/a.png,https://base.example/b.png"である
    もし 1番目のHTMLブロックの「HTMLを編集」を押す
    かつ HTMLの編集欄の内容を"<img src='https://base.example/c.png'>"にする
    かつ HTMLの編集中に"{Control>}{Enter}{/Control}"とキー入力する
    ならば 文中のHTMLの画像は"https://base.example/c.png,https://base.example/b.png"である

  シナリオ: 外部で同じ段落のほかの文字が変わっても、タグの編集欄を保つ
    前提 HTMLを編集するため次の文書を開く:
      """
      前<kbd>C</kbd>後
      """
    もし 文中のHTMLの文字"C"をクリックする
    かつ 見えているHTMLのタグ"<kbd>"をクリックする
    かつ HTMLの編集欄の内容を"<b>"にする
    かつ HTMLの編集中に、文書の"後"が外部で"外部"に変わる
    かつ HTMLの編集中に"{Enter}"とキー入力する
    ならば HTMLの編集後の文書は次のとおりになる:
      """
      前<b>C</b>外部
      """
