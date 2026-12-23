/** 図の座標（px）での、目盛りの文字の左右端 */
export interface TickLabel {
  left: number;
  right: number;
}

export interface GanttMeasurement {
  /** 図全体の幅 */
  width: number;
  /** 図の幅のうち、日付に応じて伸び縮みする部分の幅（左右の余白を除く） */
  gridWidth: number;
  /** 軸（下側と、指定があれば上側）ごとの目盛り */
  axes: TickLabel[][];
}

/** 工程の数が極端に多い図で、描画が重くなりすぎないようにする上限 */
export const MAX_GANTT_WIDTH = 20_000;

/** 広げるときに、隣り合う目盛りの文字の間に空ける幅 */
const TICK_GAP = 8;

/** 文字の間がこの幅より狭ければ、重なっているとみなす。描き直し後の座標の丸めで再び重なりと判定しないよう、TICK_GAPより小さくする */
const MIN_TICK_GAP = 4;

/** この間隔より狭いと、mermaidが目盛りの座標を整数に丸める誤差（1px未満）を無視できない */
const ROUNDING_SENSITIVE_SPACING = 10;

function requiredScale(current: TickLabel, next: TickLabel): number {
  const labelWidth = (current.right - current.left + next.right - next.left) / 2;
  const spacing = Math.abs(next.left + next.right - current.left - current.right) / 2;
  if (spacing >= labelWidth + MIN_TICK_GAP) {
    return 1;
  }
  // 誤差で広げすぎないよう大きめに見積もる。足りない分は描き直したあとの測定で補う
  const estimated = spacing < ROUNDING_SENSITIVE_SPACING ? spacing + 1 : spacing;
  return Math.max(1, (labelWidth + TICK_GAP) / estimated);
}

/**
 * 目盛りの文字が重ならずに並ぶ図の幅を求める。重なっていなければ、今の幅をそのまま返す。
 */
export function requiredGanttWidth({ width, gridWidth, axes }: GanttMeasurement): number {
  let scale = 1;
  for (const ticks of axes) {
    for (let i = 1; i < ticks.length; i++) {
      scale = Math.max(scale, requiredScale(ticks[i - 1], ticks[i]));
    }
  }
  if (scale === 1) {
    return width;
  }
  const padding = width - gridWidth;
  return Math.max(width, Math.min(MAX_GANTT_WIDTH, Math.ceil(padding + gridWidth * scale)));
}
