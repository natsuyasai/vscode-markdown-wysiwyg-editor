# language: ja
機能: 編集画面のHTMLの無害化
  編集モードのHTMLブロックと文中のHTMLは、閲覧モードと同じ基準で無害化してから描画する。
  描画しても何も残らないものは、タグを文字列のまま表示し、要素にはしない。

  シナリオアウトライン: 危険な要素や属性は取り除いて描画される（<内容>）
    もし 編集画面で次のHTMLブロックを開く:
      """
      <HTML>
      """
    ならば 編集画面のHTMLブロックにスクリプトとして実行される要素や属性が含まれない
    かつ 編集画面のHTMLブロックの描画結果に"本文"が表示される

    例:
      | 内容                     | HTML                                                                    |
      | 要素の中のscript         | <div>本文<script>window.__htmlExecuted = true</script></div>            |
      | イベントハンドラ         | <div onclick="window.__htmlExecuted = true">本文</div>                  |
      | 画像のイベントハンドラ   | <p>本文<img src="x" onerror="window.__htmlExecuted = true"></p>         |
      | javascriptのリンク       | <p><a href="javascript:window.__htmlExecuted = true">本文</a></p>       |
      | 空白を挟んだjavascript   | <p><a href=" java&#10;script:window.__htmlExecuted = true">本文</a></p> |
      | 要素の中のiframe         | <div>本文<iframe src="https://example.com"></iframe></div>              |
      | SVGのイベントハンドラ    | <div>本文<svg onload="window.__htmlExecuted = true"></svg></div>        |
      | フォーム                 | <form action="https://example.com"><button>本文</button></form>         |

  シナリオアウトライン: 無害化で何も残らないものは、文字列として表示される（<内容>）
    もし 編集画面で次のHTMLブロックを開く:
      """
      <HTML>
      """
    ならば 編集画面のHTMLブロックにスクリプトとして実行される要素や属性が含まれない
    かつ 編集画面のHTMLブロックは描画されず、書かれたままの文字列で表示される

    例:
      | 内容     | HTML                                                      |
      | script   | <script>window.__htmlExecuted = true</script>             |
      | iframe   | <iframe src="javascript:window.__htmlExecuted = true"></iframe> |
      | コメント | <!-- <img src=x onerror=alert(1)> -->                     |

  シナリオ: 分断されたタグの名札も、要素にはならない
    もし 編集画面で次のHTMLブロックを開く:
      """
      <div onclick="window.__htmlExecuted = true">
      """
    ならば 編集画面のHTMLブロックにスクリプトとして実行される要素や属性が含まれない
    かつ 編集画面のHTMLブロックは描画されず、書かれたままの文字列で表示される

  シナリオアウトライン: 文中のHTMLも、危険な属性を取り除いて描画される（<内容>）
    もし 編集画面で次の文中のHTMLを開く:
      """
      前<HTML>後
      """
    ならば 編集画面の文書にスクリプトとして実行される要素や属性が含まれない
    かつ 編集画面の文書に"<描画>"の要素がある

    例:
      | 内容                   | HTML                                                          | 描画 |
      | イベントハンドラ       | <kbd onclick="window.__htmlExecuted = true">本文</kbd>        | kbd  |
      | javascriptのリンク     | <a href="javascript:window.__htmlExecuted = true">本文</a>    | a    |
      | 空白を挟んだjavascript | <a href=" java&#10;script:window.__htmlExecuted = true">本文</a> | a |
      | 画像                   | <img src="a.png" onerror="window.__htmlExecuted = true">      | img  |

  シナリオアウトライン: 許可されない文中のHTMLは、要素にならない（<内容>）
    もし 編集画面で次の文中のHTMLを開く:
      """
      前<HTML>後
      """
    ならば 編集画面の文書にスクリプトとして実行される要素や属性が含まれない
    かつ 編集画面の文書に'<HTML>'という文字が表示される

    例:
      | 内容     | HTML                                                        |
      | script   | <script>window.__htmlExecuted = true</script>               |
      | iframe   | <iframe src="https://example.com"></iframe>                 |
      | object   | <object data="https://example.com">本文</object>            |
      | SVG      | <svg onload="window.__htmlExecuted = true">本文</svg>       |
      | コメント | <!-- <img src=x onerror=alert(1)> -->                       |
