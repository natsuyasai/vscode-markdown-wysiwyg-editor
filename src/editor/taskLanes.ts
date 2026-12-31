/**
 * 処理を列ごとに、追加した順で1つずつ実行する。別の列の処理は待たない。
 *
 * 時間のかかる処理（図の描画、保存先を選ぶ画面を開いたままのエクスポート）を別の列にして、
 * 編集の反映と保存を待たせないために使う（formal/quint/messageQueue.qnt で検証している）。
 */
export class TaskLanes {
  private readonly tails = new Map<string, Promise<void>>();

  /** @param onError 処理が失敗したときに呼ぶ（失敗しても、後の処理は続ける） */
  constructor(private readonly onError: (error: unknown) => void) {}

  run(lane: string, task: () => Promise<void>): void {
    const previous = this.tails.get(lane) ?? Promise.resolve();
    this.tails.set(lane, previous.then(task).catch(this.onError));
  }
}
