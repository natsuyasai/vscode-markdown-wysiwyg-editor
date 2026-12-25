import {
  type FrontmatterTable,
  getFrontmatterTable,
  getFrontmatterYaml,
} from "@/utilities/editFrontmatter";

/**
 * 行と要素の識別子。添字は削除でずれるため、入力中の内容を元の行に留めるのに使う
 */
export interface RowIds {
  id: string;
  itemIds: string[];
}

export interface FrontmatterModel {
  prefix: string;
  /** 直前の空でないprefix。空にした後に書き直すとき、直後の空行を引き継ぐ */
  basePrefix: string;
  yaml: string;
  table: FrontmatterTable;
  /** table.rows と同じ並び */
  rows: RowIds[];
}

export type StructureChange =
  { type: "remove-row"; row: number } | { type: "remove-item"; row: number; item: number };

let lastId = 0;

function newId(): string {
  lastId += 1;
  return `fm${String(lastId)}`;
}

function removeIds(rows: RowIds[], change: StructureChange | undefined): RowIds[] {
  if (change?.type === "remove-row") {
    return rows.filter((_row, index) => index !== change.row);
  }
  if (change?.type === "remove-item") {
    return rows.map((row, index) =>
      index === change.row
        ? { ...row, itemIds: row.itemIds.filter((_id, item) => item !== change.item) }
        : row
    );
  }
  return rows;
}

function build(prefix: string, basePrefix: string, previousRows: RowIds[]): FrontmatterModel {
  const yaml = getFrontmatterYaml(prefix);
  const table = getFrontmatterTable(yaml);
  const rows = table.rows.map((row, index) => {
    const previous = previousRows.at(index);
    const items = row.kind === "list" ? row.items : [];
    return {
      id: previous?.id ?? newId(),
      itemIds: items.map((_item, item) => previous?.itemIds.at(item) ?? newId()),
    };
  });
  return { prefix, basePrefix, yaml, table, rows };
}

/** 識別子は、前の内容があれば同じ位置のものを引き継ぐ（フォーカス中の入力欄を作り直さないため） */
export function createModel(prefix: string, previous?: FrontmatterModel): FrontmatterModel {
  return build(prefix, prefix, previous?.rows ?? []);
}

export function nextModel(
  model: FrontmatterModel,
  prefix: string,
  change?: StructureChange
): FrontmatterModel {
  return build(prefix, prefix || model.basePrefix, removeIds(model.rows, change));
}
