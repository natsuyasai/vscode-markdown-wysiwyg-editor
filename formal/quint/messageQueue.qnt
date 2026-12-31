/**
 * WebViewから届いたメッセージの処理の順番と、保存。
 *
 * 対応するコード:
 * - src/editor/editorProvider.ts（メッセージ列）
 * - src/editor/editorPanels.ts（flushBeforeManualSave: メニューの「保存」の前の問い合わせ）
 *
 * slow は時間のかかる処理（PlantUMLの描画、保存先を選ぶ画面を開いたままのエクスポート）。
 * それ以外の処理は、問い合わせの上限（1秒）より十分に早く終わるとみなす。
 * そのため、上限に達するのは、時間のかかる処理が文書の処理をせき止めているときだけとする。
 *
 * SEPARATE_LANES = false が v0.1.10 の動作（すべて1列）、
 * true が修正後の動作（時間のかかる処理は、始める順番だけを守り、終わるのを待たせない）。
 */
module messageQueue {
  const SEPARATE_LANES: bool
  const MAX_EDITS: int
  const MAX_SLOW: int
  const MAX_SAVES: int

  type Job = { kind: str, edits: Set[int] }

  /** 文書を読み書きする処理の列。先頭から1つずつ処理する */
  var queue: List[Job]
  /** 先頭の、時間のかかる処理が実行中か */
  var busy: bool
  var typed: Set[int]
  var sent: Set[int]
  var doc: Set[int]
  var disk: Set[int]
  /** VS Code側からの保存: 問い合わせの応答待ちか、保存を選んだ時点で入力済みの編集 */
  var menuSave: { waiting: bool, wanted: Set[int] }
  var slowCount: int
  var saveCount: int
  var incompleteSave: bool

  action init = all {
    queue' = [], busy' = false, typed' = Set(), sent' = Set(), doc' = Set(), disk' = Set(),
    menuSave' = { waiting: false, wanted: Set() },
    slowCount' = 0, saveCount' = 0, incompleteSave' = false,
  }

  action documentUnchanged = all {
    doc' = doc, disk' = disk, incompleteSave' = incompleteSave,
  }

  action typeText = all {
    size(typed) < MAX_EDITS,
    typed' = typed.union(Set(size(typed) + 1)),
    queue' = queue, busy' = busy, sent' = sent, menuSave' = menuSave,
    slowCount' = slowCount, saveCount' = saveCount, documentUnchanged,
  }

  /** 編集が止まって送る */
  action sendUpdate = all {
    sent != typed,
    queue' = queue.append({ kind: "update", edits: typed }),
    sent' = typed, busy' = busy, typed' = typed, menuSave' = menuSave,
    slowCount' = slowCount, saveCount' = saveCount, documentUnchanged,
  }

  /** WebViewの保存操作（Ctrl+S） */
  action pressSave = all {
    saveCount < MAX_SAVES,
    queue' = queue.append({ kind: "save", edits: typed }),
    sent' = typed, busy' = busy, typed' = typed, menuSave' = menuSave,
    slowCount' = slowCount, saveCount' = saveCount + 1, documentUnchanged,
  }

  action requestSlowWork = all {
    slowCount < MAX_SLOW,
    queue' = queue.append({ kind: "slow", edits: Set() }),
    slowCount' = slowCount + 1,
    sent' = sent, busy' = busy, typed' = typed, menuSave' = menuSave,
    saveCount' = saveCount, documentUnchanged,
  }

  /** メニューの「保存」: WebViewは、未反映の編集と応答を続けて送る */
  action chooseMenuSave = all {
    saveCount < MAX_SAVES,
    not(menuSave.waiting),
    menuSave' = { waiting: true, wanted: typed },
    queue' = queue.append({ kind: "update", edits: typed }).append({ kind: "flushed", edits: Set() }),
    sent' = typed, busy' = busy, typed' = typed,
    slowCount' = slowCount, saveCount' = saveCount + 1, documentUnchanged,
  }

  action writeMenuSave(content: Set[int]): bool = all {
    disk' = content,
    incompleteSave' = (incompleteSave or not(menuSave.wanted.subseteq(content))),
    menuSave' = { waiting: false, wanted: Set() },
  }

  /** 応答が上限までに届かず、そのまま保存する */
  action menuSaveTimeout = all {
    menuSave.waiting,
    busy,
    writeMenuSave(doc),
    doc' = doc, queue' = queue, busy' = busy, typed' = typed, sent' = sent,
    slowCount' = slowCount, saveCount' = saveCount,
  }

  action processHead = all {
    length(queue) > 0,
    not(busy),
    val job = queue.head()
    if (job.kind == "slow") all {
      // 別の列へ渡す場合は、始めたらすぐに次へ進む
      busy' = not(SEPARATE_LANES),
      queue' = if (SEPARATE_LANES) queue.tail() else queue,
      menuSave' = menuSave, documentUnchanged,
    }
    else if (job.kind == "flushed") all {
      queue' = queue.tail(), busy' = busy, doc' = doc,
      if (menuSave.waiting) writeMenuSave(doc)
      else all { disk' = disk, incompleteSave' = incompleteSave, menuSave' = menuSave },
    }
    else all {
      queue' = queue.tail(), busy' = busy, menuSave' = menuSave,
      doc' = job.edits,
      disk' = if (job.kind == "save") job.edits else disk,
      incompleteSave' = incompleteSave,
    },
    typed' = typed, sent' = sent, slowCount' = slowCount, saveCount' = saveCount,
  }

  action finishSlowWork = all {
    busy, busy' = false, queue' = queue.tail(),
    typed' = typed, sent' = sent, menuSave' = menuSave,
    slowCount' = slowCount, saveCount' = saveCount, documentUnchanged,
  }

  action step = any {
    typeText, sendUpdate, pressSave, requestSlowWork, chooseMenuSave,
    menuSaveTimeout, processHead, finishSlowWork,
  }

  // ===== 守るべき性質 =====

  /** メニューの「保存」を選ぶまでに入力した編集は、保存したファイルに入っている */
  val menuSaveIsComplete = not(incompleteSave)

  /** Ctrl+Sの保存は、図の描画や、開いたままの画面を待たない */
  val saveIsNotBlocked =
    not(busy and queue.tail().select(job => job.kind == "save").length() > 0)

  /** すべて処理し終えたら、文書は最後に送った内容になっている（順番が入れ替わらない） */
  val documentIsLatest = queue.length() == 0 implies doc == sent

  val safety = and { menuSaveIsComplete, saveIsNotBlocked, documentIsLatest }

  /** 空振りの確認（違反が見つかるのが正しい） */
  val neverSavesDuringSlowWork = not(slowCount > 0 and saveCount > 1 and disk == typed and size(typed) > 1)
}

module messageQueue_before {
  import messageQueue(SEPARATE_LANES = false, MAX_EDITS = 2, MAX_SLOW = 1, MAX_SAVES = 2).*
}

module messageQueue_after {
  import messageQueue(SEPARATE_LANES = true, MAX_EDITS = 3, MAX_SLOW = 2, MAX_SAVES = 3).*
}
