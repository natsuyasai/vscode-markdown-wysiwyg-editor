/**
 * PlantUMLサーバー（Javaのプロセス）の起動・停止・作り直し。
 *
 * 対応するコード: src/plantuml/plantUmlServer.ts
 *
 * 複数のパネルが同時に描画を求め、その間に設定が変わったり、ウィンドウが閉じられたりする。
 * ポートの番号は扱わない。readinessProbe は、起動したプロセスが生きていれば成功するとみなす。
 *
 * FIXED = false が v0.1.10 の動作、true が修正後の動作。
 */
module plantUmlServer {
  const FIXED: bool
  const PANELS: Set[str]
  const MAX_CONFIG_CHANGES: int

  type Render = { status: str, process: int, retried: bool }

  /** 起動したプロセスのうち、終了していないもの */
  var alive: Set[int]
  /** 停止を求めたプロセス */
  var killed: Set[int]
  var spawned: int

  /** 描画に使えるプロセス（0はなし）と、その起動に使った設定 */
  var running: int
  var runningConfig: int

  /** 起動の段階: idle / waitClose（前のプロセスの終了待ち）/ checkPort / probing */
  var phase: str
  var starting: int
  var startConfig: int
  var stopCountAtStart: int
  var stopCount: int

  var config: int
  var deactivated: bool
  var renders: str -> Render

  val ready = { status: "none", process: 0, retried: false }

  action init = all {
    alive' = Set(), killed' = Set(), spawned' = 0,
    running' = 0, runningConfig' = 0,
    phase' = "idle", starting' = 0, startConfig' = 0, stopCountAtStart' = 0, stopCount' = 0,
    config' = 0, deactivated' = false,
    renders' = PANELS.mapBy(_ => ready),
  }

  /** ensureStarted: 使えるサーバーを返すか、（作り直して）起動を待つ */
  action ensureStarted(panel: str, retried: bool): bool =
    if (FIXED and deactivated) all {
      renders' = renders.set(panel, { status: "refused", process: 0, retried: retried }),
      killed' = killed, running' = running, stopCount' = stopCount,
      phase' = phase, startConfig' = startConfig, stopCountAtStart' = stopCountAtStart,
    }
    else if (running != 0 and runningConfig == config) all {
      renders' = renders.set(panel, { status: "requesting", process: running, retried: retried }),
      killed' = killed, running' = running, stopCount' = stopCount,
      phase' = phase, startConfig' = startConfig, stopCountAtStart' = stopCountAtStart,
    }
    else all {
      renders' = renders.set(panel, { status: "waiting", process: 0, retried: retried }),
      killed' = if (running != 0) killed.union(Set(running)) else killed,
      running' = 0,
      stopCount' = if (running != 0) stopCount + 1 else stopCount,
      phase' = if (phase == "idle") "waitClose" else phase,
      startConfig' = startConfig,
      stopCountAtStart' = if (phase == "idle")
        (if (running != 0) stopCount + 1 else stopCount) else stopCountAtStart,
    }

  action requestRender(panel: str): bool = all {
    renders.get(panel).status == "none",
    ensureStarted(panel, false),
    alive' = alive, spawned' = spawned, runningConfig' = runningConfig, starting' = starting,
    config' = config, deactivated' = deactivated,
  }

  /** 前のプロセスの終了を待ち終える */
  action previousClosed = all {
    phase == "waitClose",
    killed.intersect(alive) == Set(),
    phase' = "checkPort",
    startConfig' = config,
    stopCountAtStart' = if (FIXED) stopCountAtStart else stopCount,
    alive' = alive, killed' = killed, spawned' = spawned, running' = running,
    runningConfig' = runningConfig, starting' = starting, stopCount' = stopCount,
    config' = config, deactivated' = deactivated, renders' = renders,
  }

  pure def settle(all_: str -> Render, status: str, process: int): str -> Render =
    all_.keys().mapBy(p =>
      if (all_.get(p).status == "waiting") { status: status, process: process, retried: all_.get(p).retried }
      else all_.get(p))

  action spawnProcess = all {
    phase == "checkPort",
    if (stopCountAtStart != stopCount) all {
      phase' = "idle", renders' = settle(renders, "aborted", 0),
      alive' = alive, spawned' = spawned, starting' = 0,
    }
    else all {
      phase' = "probing", renders' = renders,
      alive' = alive.union(Set(spawned + 1)), spawned' = spawned + 1, starting' = spawned + 1,
    },
    killed' = killed, running' = running, runningConfig' = runningConfig,
    startConfig' = startConfig, stopCountAtStart' = stopCountAtStart, stopCount' = stopCount,
    config' = config, deactivated' = deactivated,
  }

  action becomeReady = all {
    phase == "probing",
    phase' = "idle",
    starting' = 0,
    if (stopCountAtStart != stopCount) all {
      renders' = settle(renders, "aborted", 0),
      running' = running, runningConfig' = runningConfig,
    }
    else all {
      renders' = settle(renders, "requesting", starting),
      running' = starting, runningConfig' = startConfig,
    },
    alive' = alive, killed' = killed, spawned' = spawned,
    startConfig' = startConfig, stopCountAtStart' = stopCountAtStart, stopCount' = stopCount,
    config' = config, deactivated' = deactivated,
  }

  /** 停止を求めたプロセスが終了する */
  action processExits = all {
    nondet process = killed.intersect(alive).oneOf()
    alive' = alive.exclude(Set(process)),
    killed' = killed, spawned' = spawned, running' = running, runningConfig' = runningConfig,
    phase' = phase, starting' = starting, startConfig' = startConfig,
    stopCountAtStart' = stopCountAtStart, stopCount' = stopCount,
    config' = config, deactivated' = deactivated, renders' = renders,
  }

  action respond(panel: str): bool = all {
    renders.get(panel).status == "requesting",
    val render = renders.get(panel)
    if (not(killed.contains(render.process))) all {
      renders' = renders.set(panel, { status: "drawn", process: render.process, retried: render.retried }),
      killed' = killed, running' = running, stopCount' = stopCount,
      phase' = phase, startConfig' = startConfig, stopCountAtStart' = stopCountAtStart,
    }
    else if (FIXED) ensureStarted(panel, true)
    else all {
      renders' = renders.set(panel, { status: "failed", process: render.process, retried: render.retried }),
      killed' = killed, running' = running, stopCount' = stopCount,
      phase' = phase, startConfig' = startConfig, stopCountAtStart' = stopCountAtStart,
    },
    alive' = alive, spawned' = spawned, runningConfig' = runningConfig, starting' = starting,
    config' = config, deactivated' = deactivated,
  }

  action changeConfig = all {
    config < MAX_CONFIG_CHANGES,
    config' = config + 1,
    alive' = alive, killed' = killed, spawned' = spawned, running' = running,
    runningConfig' = runningConfig, phase' = phase, starting' = starting,
    startConfig' = startConfig, stopCountAtStart' = stopCountAtStart, stopCount' = stopCount,
    deactivated' = deactivated, renders' = renders,
  }

  /** ウィンドウを閉じる（disposePlantUmlServer） */
  action deactivate = all {
    not(deactivated),
    deactivated' = true,
    killed' = killed.union(Set(running, starting).exclude(Set(0))),
    running' = 0, starting' = 0,
    stopCount' = stopCount + 1,
    alive' = alive, spawned' = spawned, runningConfig' = runningConfig, phase' = phase,
    startConfig' = startConfig, stopCountAtStart' = stopCountAtStart,
    config' = config, renders' = renders,
  }

  action step = any {
    { nondet panel = PANELS.oneOf() any { requestRender(panel), respond(panel) } },
    previousClosed, spawnProcess, becomeReady, processExits, changeConfig, deactivate,
  }

  // ===== 守るべき性質 =====

  /** ウィンドウを閉じた後、起動の処理が落ち着いたら、停止を求めていないJavaは残らない */
  val noOrphanProcess =
    (deactivated and phase == "idle") implies alive.subseteq(killed)

  /** ウィンドウを閉じていないのに、自分でサーバーを止めたせいで描画が失敗しない */
  val noSelfInflictedFailure =
    PANELS.forall(p => renders.get(p).status == "failed" implies deactivated)

  /** 使えるサーバーとして扱っているプロセスは、停止を求めたものではない */
  val runningIsNotKilled = running == 0 or not(killed.contains(running))

  /** 自分が起動して使っていないプロセスは、停止を求めてある（二重に起動しない） */
  val atMostOneServer = alive.exclude(killed).size() <= 1

  val safety = and { noOrphanProcess, noSelfInflictedFailure, runningIsNotKilled, atMostOneServer }

  // ----- 空振りの確認（違反が見つかるのが正しい） -----
  val neverDrawsAfterRetry =
    PANELS.forall(p => not(renders.get(p).status == "drawn" and renders.get(p).retried))
}

module plantUmlServer_before {
  import plantUmlServer(FIXED = false, PANELS = Set("a", "b", "c"), MAX_CONFIG_CHANGES = 1).*
}

module plantUmlServer_after {
  import plantUmlServer(FIXED = true, PANELS = Set("a", "b", "c"), MAX_CONFIG_CHANGES = 2).*
}
