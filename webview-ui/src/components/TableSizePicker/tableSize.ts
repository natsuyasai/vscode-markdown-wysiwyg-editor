/** 表の大きさ。行数には見出し行を含む */
export interface TableSize {
  rows: number;
  columns: number;
}

/**
 * 挿入できる大きさの範囲
 *
 * 見出し行だけの表は、エディタの表の構造（見出し行と1行以上の本文行）に合わないため、2行からにする。
 */
export const TABLE_SIZE_LIMITS = {
  rows: { min: 2, max: 100 },
  columns: { min: 1, max: 20 },
} as const;

export const DEFAULT_TABLE_SIZE: TableSize = { rows: 3, columns: 3 };

/** マス目の縦横のマスの数 */
export const GRID_LENGTH = 10;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** 入力欄の文字列を数にする。範囲内の整数でなければ undefined */
export function parseCount(text: string, { min, max }: { min: number; max: number }) {
  if (!/^\d+$/.test(text)) {
    return undefined;
  }
  const count = Number(text);
  return count >= min && count <= max ? count : undefined;
}

/** 選んだマスに対応する大きさ（1行目のマスは、挿入できる最小の行数にする） */
export function gridSizeAt(row: number, column: number): TableSize {
  return {
    rows: clamp(row, TABLE_SIZE_LIMITS.rows.min, GRID_LENGTH),
    columns: clamp(column, TABLE_SIZE_LIMITS.columns.min, GRID_LENGTH),
  };
}

const ARROW_STEPS: Partial<Record<string, TableSize>> = {
  ArrowUp: { rows: -1, columns: 0 },
  ArrowDown: { rows: 1, columns: 0 },
  ArrowLeft: { rows: 0, columns: -1 },
  ArrowRight: { rows: 0, columns: 1 },
};

/** 矢印キーで隣のマスへ移ったときの大きさ。矢印キーでなければ undefined */
export function moveInGrid(size: TableSize, key: string): TableSize | undefined {
  const step = ARROW_STEPS[key];
  if (!step) {
    return undefined;
  }
  const current = gridSizeAt(size.rows, size.columns);
  return gridSizeAt(current.rows + step.rows, current.columns + step.columns);
}

export function formatTableSize({ rows, columns }: TableSize): string {
  return `${String(rows)}行 × ${String(columns)}列`;
}
