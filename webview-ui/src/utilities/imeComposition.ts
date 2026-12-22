/**
 * IMEの変換中かどうかを調べる。
 *
 * 変換中にエディタの内容を外から変えると、変換が中断したり文字が重複したりする。
 * また、変換途中の文字を文書へ反映すると、元に戻す操作の履歴に残ってしまう。
 */

/** 確定した文字をエディタが文書へ取り込み終えるまでの時間（ms） */
const SETTLE_MS = 50;

let composingTarget: Node | null = null;
let endedAt = Number.NEGATIVE_INFINITY;

document.addEventListener(
  "compositionstart",
  (event) => {
    composingTarget = event.target instanceof Node ? event.target : null;
  },
  true
);
document.addEventListener(
  "compositionend",
  () => {
    composingTarget = null;
    endedAt = Date.now();
  },
  true
);

/** IMEの変換中か、確定した直後か */
export function isImeComposing(): boolean {
  // 変換中の要素が取り除かれると compositionend が届かないため、文書内にあるかも確かめる
  if (composingTarget?.isConnected) {
    return true;
  }
  const elapsed = Date.now() - endedAt;
  return elapsed >= 0 && elapsed < SETTLE_MS;
}
