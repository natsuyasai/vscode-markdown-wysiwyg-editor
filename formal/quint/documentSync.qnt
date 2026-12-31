/**
 * WebView（編集画面）と TextDocument（VS Code の文書）の同期。
 *
 * 対応するコード:
 * - src/editor/webviewDocumentSync.ts（反映・保存・行き違いの取り込み）
 * - src/editor/editorProvider.ts（変更イベントとメッセージ列）
 * - webview-ui/src/hooks/useMarkdownSync.ts（編集の送信と、外部の変更の取り込み）
 *
 * 文書は「変更の集合」で表す。変更は互いに別の箇所にあり、3-wayマージは必ず成功するとみなす。
 * （同じ箇所の競合の解決は mergeExternalChange のテストで確かめる）
 *
 * MERGE_STALE = false が v0.1.10 の動作、true が修正後の動作。
 */
module documentSync {
  const MERGE_STALE: bool
  /** 利用者の編集・外部の変更・元に戻す操作の回数の上限 */
  const MAX_USER: int
  const MAX_EXTERNAL: int
  const MAX_UNDO: int
  /** WebViewから送る回数の上限（状態の数を有限にする） */
  const MAX_SENT: int

  type Text = Set[int]
  type ToHost = { kind: str, text: Text, base: Text, revision: int, sequence: int }
  type ToWebview = { text: Text, revision: int, acknowledged: int }

  // ----- 拡張機能 -----
  var doc: Text
  var disk: Text
  /** 文書の版。変わると、反映の途中の編集は VS Code に拒否される */
  var version: int
  var history: List[Text]
  var hostRevision: int
  var acknowledged: int
  /** applyEdit の結果を待っている編集 */
  var applying: { active: bool, target: Text, version: int }

  // ----- 経路（どちらも順番どおりに届く） -----
  var toHost: List[ToHost]
  var toWebview: List[ToWebview]

  // ----- WebView -----
  var shown: Text
  /** 文書にあるとWebViewが認識している内容 */
  var known: Text
  var webRevision: int
  var sent: int

  // ----- 検証用 -----
  var userEdits: Text
  var externalEdits: Text
  var undone: Text
  var undoCount: int
  var savedWithoutEdit: bool

  pure def merge(base: Text, ours: Text, theirs: Text): Text =
    theirs.union(ours.exclude(base)).exclude(base.exclude(ours))

  val idle = { active: false, target: Set(), version: 0 }

  action init = all {
    doc' = Set(),
    disk' = Set(),
    version' = 0,
    history' = [],
    hostRevision' = 0,
    acknowledged' = 0,
    applying' = idle,
    toHost' = [],
    toWebview' = [],
    shown' = Set(),
    known' = Set(),
    webRevision' = 0,
    sent' = 0,
    userEdits' = Set(),
    externalEdits' = Set(),
    undone' = Set(),
    undoCount' = 0,
    savedWithoutEdit' = false,
  }

  action hostUnchanged = all {
    doc' = doc, disk' = disk, version' = version, history' = history,
    hostRevision' = hostRevision, acknowledged' = acknowledged, applying' = applying,
    savedWithoutEdit' = savedWithoutEdit, undone' = undone,
  }

  action webviewUnchanged = all {
    shown' = shown, known' = known, webRevision' = webRevision, sent' = sent,
  }

  /** 利用者がWebViewで入力する */
  action userEdit = all {
    size(userEdits) < MAX_USER,
    val edit = 1 + size(userEdits)
    all {
      shown' = shown.union(Set(edit)),
      userEdits' = userEdits.union(Set(edit)),
    },
    known' = known, webRevision' = webRevision, sent' = sent,
    toHost' = toHost, toWebview' = toWebview,
    externalEdits' = externalEdits, undoCount' = undoCount,
    hostUnchanged,
  }

  action post(kind: str): bool = all {
    sent < MAX_SENT,
    toHost' = toHost.append({
      kind: kind, text: shown, base: known, revision: webRevision, sequence: sent + 1
    }),
    sent' = sent + 1,
    known' = shown,
    shown' = shown, webRevision' = webRevision,
    toWebview' = toWebview,
    userEdits' = userEdits, externalEdits' = externalEdits,
    hostUnchanged,
  }

  /** 編集が止まり、update を送る */
  action sendUpdate = all { shown != known, post("update"), undoCount' = undoCount }

  /** 保存操作（Ctrl+S） */
  action sendSave = all { shown != disk, length(toHost) < 2, post("save"), undoCount' = undoCount }

  /** 元に戻す。未反映の編集を先に送る（1つのメッセージにまとめて表す） */
  action sendUndo = all { undoCount < MAX_UNDO, post("undo"), undoCount' = undoCount + 1 }

  /** 別のエディタ、整形、Git、AIのツールなどが文書を変える */
  action externalChange = all {
    size(externalEdits) < MAX_EXTERNAL,
    val edit = 101 + size(externalEdits)
    val result = doc.union(Set(edit))
    all {
      externalEdits' = externalEdits.union(Set(edit)),
      doc' = result,
      history' = history.append(doc),
      toWebview' = toWebview.append({
        text: result, revision: hostRevision + 1, acknowledged: acknowledged
      }),
    },
    version' = version + 1,
    hostRevision' = hostRevision + 1,
    disk' = disk, acknowledged' = acknowledged, applying' = applying,
    savedWithoutEdit' = savedWithoutEdit, undone' = undone,
    toHost' = toHost, userEdits' = userEdits, undoCount' = undoCount,
    webviewUnchanged,
  }

  /** 先頭のメッセージの内容から、文書をどうするかを決めて applyEdit を呼ぶ */
  action beginApply = all {
    length(toHost) > 0,
    not(applying.active),
    val message = toHost.head()
    val stale = MERGE_STALE and message.revision < hostRevision
    applying' = {
      active: true,
      target: if (stale) merge(message.base, message.text, doc) else message.text,
      version: version,
    },
    doc' = doc, disk' = disk, version' = version, history' = history,
    hostRevision' = hostRevision, acknowledged' = acknowledged,
    savedWithoutEdit' = savedWithoutEdit, undone' = undone,
    toHost' = toHost, toWebview' = toWebview,
    userEdits' = userEdits, externalEdits' = externalEdits, undoCount' = undoCount,
    webviewUnchanged,
  }

  /** 反映の途中で文書が変わっていた: 計算し直す（修正前は、あきらめて次へ進む） */
  action rejectApply = all {
    applying.active,
    applying.version != version,
    applying' = idle,
    toHost' = if (MERGE_STALE) toHost else toHost.tail(),
    savedWithoutEdit' = savedWithoutEdit,
    doc' = doc, disk' = disk, version' = version, history' = history,
    hostRevision' = hostRevision, acknowledged' = acknowledged, undone' = undone,
    toWebview' = toWebview,
    userEdits' = userEdits, externalEdits' = externalEdits, undoCount' = undoCount,
    webviewUnchanged,
  }

  action finishApply = all {
    applying.active,
    applying.version == version,
    val message = toHost.head()
    val applied = applying.target
    val applyHistory = if (applied == doc) history else history.append(doc)
    val undoes = message.kind == "undo" and length(applyHistory) > 0
    val result = if (undoes) applyHistory[length(applyHistory) - 1] else applied
    val stale = MERGE_STALE and message.revision < hostRevision
    val notifies = undoes or stale
    all {
      doc' = result,
      version' = if (result == doc and applied == doc) version else version + 1,
      history' = if (undoes) applyHistory.slice(0, length(applyHistory) - 1) else applyHistory,
      undone' = undone.union(applied.exclude(result)),
      acknowledged' = message.sequence,
      hostRevision' = if (notifies) hostRevision + 1 else hostRevision,
      toWebview' = if (notifies)
        toWebview.append({ text: result, revision: hostRevision + 1, acknowledged: message.sequence })
      else toWebview,
      disk' = if (message.kind == "save") result else disk,
      savedWithoutEdit' = (savedWithoutEdit or
        (message.kind == "save" and not(
          message.text.filter(e => e < 100 and not(undone.contains(e))).subseteq(result)))),
    },
    applying' = idle,
    toHost' = toHost.tail(),
    userEdits' = userEdits, externalEdits' = externalEdits, undoCount' = undoCount,
    webviewUnchanged,
  }

  /** WebViewが外部の変更を受け取る */
  action receiveUpdate = all {
    length(toWebview) > 0,
    val message = toWebview.head()
    // 送った編集がまだ処理されていない時点の内容は使わない（処理された後の内容が必ず届く）
    val outdated = MERGE_STALE and message.acknowledged < sent
    if (outdated) all { webviewUnchanged, toHost' = toHost }
    else if (message.text == known) all {
      webRevision' = message.revision,
      shown' = shown, known' = known, sent' = sent, toHost' = toHost,
    }
    else {
      val merged = if (shown == known) message.text else merge(known, shown, message.text)
      all {
        shown' = merged,
        known' = merged,
        webRevision' = message.revision,
        sent' = if (merged == message.text) sent else sent + 1,
        toHost' = if (merged == message.text) toHost else toHost.append({
          kind: "update", text: merged, base: message.text,
          revision: message.revision, sequence: sent + 1
        }),
      }
    },
    toWebview' = toWebview.tail(),
    userEdits' = userEdits, externalEdits' = externalEdits, undoCount' = undoCount,
    hostUnchanged,
  }

  /** 続けて届いた更新は、最後の1つだけを取り込む */
  action coalesceUpdates = all {
    length(toWebview) > 1,
    toWebview' = toWebview.tail(),
    toHost' = toHost,
    userEdits' = userEdits, externalEdits' = externalEdits, undoCount' = undoCount,
    webviewUnchanged, hostUnchanged,
  }

  action step = any {
    userEdit, sendUpdate, sendSave, sendUndo, externalChange,
    beginApply, rejectApply, finishApply, receiveUpdate, coalesceUpdates,
  }

  // ===== 守るべき性質 =====

  /** 送受信がすべて終わり、WebViewに未送信の編集もない */
  val settled = and {
    length(toHost) == 0, length(toWebview) == 0, not(applying.active), shown == known,
  }

  /** 落ち着いたら、画面と文書は同じ内容になる */
  val screenMatchesDocument = settled implies shown == doc

  /** 落ち着いたら、元に戻したもの以外の編集は、どちらの変更も文書に残っている */
  val noEditIsLost = settled implies
    userEdits.union(externalEdits).exclude(undone).subseteq(doc)

  /** 保存操作までに入力した編集は、保存したファイルに入っている */
  val saveContainsEdits = not(savedWithoutEdit)

  /** 元に戻した編集が、行き違いで文書に復活しない */
  val undoneStaysUndone = settled implies doc.intersect(undone) == Set()

  val safety = and { screenMatchesDocument, noEditIsLost, saveContainsEdits, undoneStaysUndone }

  // ----- 検証が空振りしていないことの確認（違反が見つかるのが正しい） -----
  val neverSettlesAfterCrossing = not(settled and size(userEdits) == MAX_USER
    and size(externalEdits) == MAX_EXTERNAL and shown == doc and size(doc) == MAX_USER + MAX_EXTERNAL)
}

module documentSync_before {
  import documentSync(MERGE_STALE = false, MAX_USER = 2, MAX_EXTERNAL = 1, MAX_UNDO = 1, MAX_SENT = 3).*
}

module documentSync_after {
  import documentSync(MERGE_STALE = true, MAX_USER = 3, MAX_EXTERNAL = 2, MAX_UNDO = 1, MAX_SENT = 5).*
}
