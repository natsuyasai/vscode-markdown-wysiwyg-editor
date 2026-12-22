# language: ja
@B1
機能: Markdownエディタでの元に戻す・やり直し
  編集の履歴はVS Codeの文書の履歴に一本化する。
  WebViewは、未反映の編集を更新メッセージで送ってから「元に戻す」「やり直し」を要求する。

  背景:
    前提 保存検証用の一時ディレクトリに、次の内容の文書"docs/undo.md"がある:
      """
      # 見出し

      本文
      """
    かつ ファイルの自動保存が無効である
    かつ 文書"docs/undo.md"をMarkdownエディタで開く

  シナリオ: 直前に反映した編集だけが元に戻り、やり直しで復元できる
    前提 WebView上で文書"docs/undo.md"を保存せずに次の内容へ編集した:
      """
      # 見出し

      本文A
      """
    かつ WebView上で文書"docs/undo.md"を保存せずに次の内容へ編集した:
      """
      # 見出し

      本文AB
      """
    もし アクティブなMarkdownエディタが文書"docs/undo.md"の履歴操作メッセージ"undo"を受け取る
    ならば 文書"docs/undo.md"のTextDocumentの内容は次のとおりである:
      """
      # 見出し

      本文A
      """
    もし アクティブなMarkdownエディタが文書"docs/undo.md"の履歴操作メッセージ"redo"を受け取る
    ならば 文書"docs/undo.md"のTextDocumentの内容は次のとおりである:
      """
      # 見出し

      本文AB
      """

  シナリオ: 最初の状態まで元に戻すと、未保存の状態ではなくなる
    前提 WebView上で文書"docs/undo.md"を保存せずに次の内容へ編集した:
      """
      # 見出し

      本文A
      """
    もし アクティブなMarkdownエディタが文書"docs/undo.md"の履歴操作メッセージ"undo"を受け取る
    ならば 文書"docs/undo.md"は未保存の状態ではない

  シナリオ: アクティブでないMarkdownエディタからの要求では、別のエディタの内容を元に戻さない
    前提 WebView上で文書"docs/undo.md"を保存せずに次の内容へ編集した:
      """
      # 見出し

      本文A
      """
    もし アクティブでないMarkdownエディタが文書"docs/undo.md"の履歴操作メッセージ"undo"を受け取る
    ならば 文書"docs/undo.md"のTextDocumentの内容は次のとおりである:
      """
      # 見出し

      本文A
      """
