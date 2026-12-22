import { computeScrollTop, type ReadingLayout, type ReadingPosition } from "./readingPosition";

/** 図や画像が遅れて描画される間、位置を合わせ直し続ける時間の上限（ms） */
const RESTORE_DURATION_MS = 10_000;
const RESTORE_INTERVAL_MS = 50;
/** 利用者がスクロール位置を変え始めたとみなす操作 */
const USER_EVENTS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

export interface Restoring {
  /** まだ一度も位置を戻せていない */
  isPending: () => boolean;
  cancel: () => void;
}

/**
 * 読んでいた位置へ戻し、描画でずれたら合わせ直す。利用者が操作を始めたらやめる。
 */
export function restoreReadingPosition(
  position: ReadingPosition,
  measure: () => ReadingLayout,
  scrollTo: (top: number) => void
): Restoring {
  let pending = true;
  /** 前回の補正後のスクロール位置と文書の高さ */
  let last: { scrollTop: number; scrollHeight: number } | undefined;

  const cancel = () => {
    clearInterval(interval);
    clearTimeout(timeout);
    for (const type of USER_EVENTS) {
      window.removeEventListener(type, cancel, true);
    }
  };

  const apply = () => {
    const layout = measure();
    // 高さが同じなのに位置が動いたのは、利用者の操作（スクロールバーのドラッグなど）
    if (
      last &&
      layout.scrollHeight === last.scrollHeight &&
      Math.abs(layout.scrollTop - last.scrollTop) > 1
    ) {
      cancel();
      return;
    }
    const target = computeScrollTop(position, layout);
    if (target === null) {
      last = undefined;
      return;
    }
    // 最初は差がなくても移動する（実行中のスムーズスクロールを止めるため）
    if (!last || Math.abs(layout.scrollTop - target) > 1) {
      scrollTo(target);
    }
    pending = false;
    last = { scrollTop: measure().scrollTop, scrollHeight: layout.scrollHeight };
  };

  const interval = setInterval(apply, RESTORE_INTERVAL_MS);
  const timeout = setTimeout(cancel, RESTORE_DURATION_MS);
  for (const type of USER_EVENTS) {
    window.addEventListener(type, cancel, true);
  }

  return { isPending: () => pending, cancel };
}
