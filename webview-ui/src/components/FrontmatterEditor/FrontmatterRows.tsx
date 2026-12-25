import { type FC, useState } from "react";
import {
  addFrontmatterItem,
  addFrontmatterRow,
  type FrontmatterEditFailure,
  type FrontmatterEditResult,
  type FrontmatterRow,
  removeFrontmatterItem,
  removeFrontmatterRow,
  renameFrontmatterKey,
  setFrontmatterItem,
  setFrontmatterValue,
} from "@/utilities/editFrontmatter";
import { EditableField } from "./EditableField";
import { useFieldSession } from "./fieldSession";
import styles from "./FrontmatterEditor.module.scss";
import { EDIT_FAILURE_MESSAGES } from "./frontmatterMessages";
import type { FrontmatterModel, RowIds, StructureChange } from "./frontmatterModel";
import { NewRow } from "./NewRow";

export interface EditOptions {
  change?: StructureChange;
  /** 反映した後にフォーカスを移す先（FieldSession.requestFocus） */
  focus?: (model: FrontmatterModel) => string[];
}

export type EditYaml = (
  edit: (yaml: string) => FrontmatterEditResult,
  options?: EditOptions
) => FrontmatterEditFailure | null;

interface FrontmatterRowsProps {
  model: FrontmatterModel;
  /** 最新のモデル。確定の直後は、描画済みのmodelより新しいことがある */
  getLatest: () => FrontmatterModel;
  editYaml: EditYaml;
  /** ほかの欄の未確定の入力を確定する */
  commitPending: () => void;
  isAdding: boolean;
  onAddStart: () => void;
  onAddEnd: (reason: "added" | "cancelled" | "left", hadFocus: boolean) => void;
  onEditAsYaml: () => void;
}

const removeRowId = (id: string) => `remove-${id}`;
const addItemId = (id: string) => `add-item-${id}`;
export const ADD_ROW_ID = "add-row";

/** 消した位置に来たもの、なければその前のもの */
function neighborIds(ids: string[], removed: number): string[] {
  return [ids.at(removed), ...ids.slice(0, removed).reverse()].filter((id) => id !== undefined);
}

function messageOf(failure: FrontmatterEditFailure | null): string | null {
  return failure && EDIT_FAILURE_MESSAGES[failure];
}

export const FrontmatterRows: FC<FrontmatterRowsProps> = ({
  model,
  getLatest,
  editYaml,
  commitPending,
  isAdding,
  onAddStart,
  onAddEnd,
  onEditAsYaml,
}) => {
  const { rows, canAddRow } = model.table;

  const removeRow = (id: string) => {
    commitPending();
    const row = getLatest().rows.findIndex((ids) => ids.id === id);
    editYaml((yaml) => removeFrontmatterRow(yaml, row), {
      change: { type: "remove-row", row },
      focus: (next) => [
        ...neighborIds(
          next.rows.map((ids) => ids.id),
          row
        ).map(removeRowId),
        ADD_ROW_ID,
      ],
    });
  };

  return (
    <>
      <div className={styles.tableScroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">キー</th>
              <th scope="col">値</th>
              <th scope="col">
                <span className={styles.visuallyHidden}>操作</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const ids = model.rows[index];
              return (
                <tr key={ids.id}>
                  <td>
                    <KeyCell row={row} rowId={ids.id} getLatest={getLatest} editYaml={editYaml} />
                  </td>
                  <td>
                    <ValueCell
                      row={row}
                      ids={ids}
                      getLatest={getLatest}
                      editYaml={editYaml}
                      commitPending={commitPending}
                      onEditAsYaml={onEditAsYaml}
                    />
                  </td>
                  <td className={styles.actions}>
                    <button
                      type="button"
                      data-focus-id={removeRowId(ids.id)}
                      disabled={!row.canRemove}
                      aria-label={`${row.key} を削除`}
                      title={
                        row.canRemove
                          ? "この行を削除"
                          : "この行は表では削除できません（YAMLで編集してください）"
                      }
                      className={styles.iconButton}
                      onClick={() => removeRow(ids.id)}
                    >
                      <span className="codicon codicon-trash" />
                    </button>
                  </td>
                </tr>
              );
            })}
            {isAdding && (
              <NewRow
                onAdd={(key, text) => editYaml((yaml) => addFrontmatterRow(yaml, key, text))}
                onClose={onAddEnd}
              />
            )}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        data-focus-id={ADD_ROW_ID}
        disabled={!canAddRow}
        className={styles.textButton}
        onClick={() => {
          commitPending();
          onAddStart();
        }}
      >
        <span className="codicon codicon-add" aria-hidden="true" />
        行を追加
      </button>
      {!canAddRow && (
        <p className={styles.note}>この書き方は表では編集できません。YAMLで編集してください</p>
      )}
    </>
  );
};

type CellProps = Pick<FrontmatterRowsProps, "getLatest" | "editYaml"> & { row: FrontmatterRow };

const KeyCell: FC<CellProps & { rowId: string }> = ({ row, rowId, getLatest, editYaml }) => {
  if (!row.canRename) {
    return <span className={styles.readonlyText}>{row.key}</span>;
  }
  return (
    <EditableField
      label={`${row.key} のキー名`}
      value={row.key}
      onCommit={(text) => {
        const index = getLatest().rows.findIndex(({ id }) => id === rowId);
        return messageOf(editYaml((yaml) => renameFrontmatterKey(yaml, index, text)));
      }}
    />
  );
};

type ValueCellProps = CellProps &
  Pick<FrontmatterRowsProps, "commitPending" | "onEditAsYaml"> & { ids: RowIds };

const ValueCell: FC<ValueCellProps> = ({
  row,
  ids,
  getLatest,
  editYaml,
  commitPending,
  onEditAsYaml,
}) => {
  if (row.kind === "list") {
    return (
      <ListCell
        rowKey={row.key}
        items={row.items}
        ids={ids}
        getLatest={getLatest}
        editYaml={editYaml}
        commitPending={commitPending}
      />
    );
  }
  if (row.kind === "readonly") {
    return (
      <span className={styles.readonly}>
        <span className={styles.readonlyText}>{row.text}</span>
        <button
          type="button"
          aria-label={`${row.key} をYAMLで編集`}
          className={styles.textButton}
          onClick={onEditAsYaml}
        >
          YAMLで編集
        </button>
      </span>
    );
  }
  return (
    <EditableField
      label={`${row.key} の値`}
      value={row.text}
      onCommit={(text, isFocused) => {
        const index = getLatest().rows.findIndex(({ id }) => id === ids.id);
        return messageOf(
          editYaml((yaml) => setFrontmatterValue(yaml, index, text), {
            // 空の値に配列を書くと入力欄が要素の一覧に替わり、フォーカスの置き場がなくなる
            focus: (next) =>
              isFocused && next.table.rows[index].kind === "list" ? [addItemId(ids.id)] : [],
          })
        );
      }}
    />
  );
};

type ListCellProps = Omit<ValueCellProps, "row" | "onEditAsYaml"> & {
  rowKey: string;
  items: Extract<FrontmatterRow, { kind: "list" }>["items"];
};

const ListCell: FC<ListCellProps> = ({
  rowKey,
  items,
  ids,
  getLatest,
  editYaml,
  commitPending,
}) => {
  const [isAdding, setIsAdding] = useState(false);
  const { requestFocus } = useFieldSession();

  const locate = (itemId?: string) => {
    const { rows } = getLatest();
    const row = rows.findIndex(({ id }) => id === ids.id);
    return { row, item: itemId === undefined ? -1 : rows[row].itemIds.indexOf(itemId) };
  };

  const removeItem = (itemId: string) => {
    commitPending();
    const { row, item } = locate(itemId);
    editYaml((yaml) => removeFrontmatterItem(yaml, row, item), {
      change: { type: "remove-item", row, item },
      focus: (next) => [
        ...neighborIds(next.rows[row].itemIds, item).map(removeRowId),
        addItemId(ids.id),
      ],
    });
  };

  return (
    <ul className={styles.items} aria-label={`${rowKey} の要素`}>
      {items.map((item, index) => {
        const itemId = ids.itemIds[index];
        const name = `${rowKey} の要素${String(index + 1)}`;
        return (
          <li key={itemId} className={styles.item}>
            <EditableField
              label={name}
              value={item.text}
              onCommit={(text) => {
                const { row, item: position } = locate(itemId);
                return messageOf(editYaml((yaml) => setFrontmatterItem(yaml, row, position, text)));
              }}
            />
            <button
              type="button"
              data-focus-id={removeRowId(itemId)}
              aria-label={`${name}を削除`}
              title="この要素を削除"
              className={styles.iconButton}
              onClick={() => removeItem(itemId)}
            >
              <span className="codicon codicon-close" />
            </button>
          </li>
        );
      })}
      <li className={styles.item}>
        {isAdding ? (
          <EditableField
            focusOnMount
            label={`${rowKey} の新しい要素`}
            value=""
            onCommit={(text) =>
              text === ""
                ? null
                : messageOf(editYaml((yaml) => addFrontmatterItem(yaml, locate().row, text)))
            }
            onCancel={() => {
              setIsAdding(false);
              requestFocus([addItemId(ids.id)]);
            }}
            onLeave={() => setIsAdding(false)}
          />
        ) : (
          <button
            type="button"
            data-focus-id={addItemId(ids.id)}
            aria-label={`${rowKey} に要素を追加`}
            title="要素を追加"
            className={styles.iconButton}
            onClick={() => {
              commitPending();
              setIsAdding(true);
            }}
          >
            <span className="codicon codicon-add" />
          </button>
        )}
      </li>
    </ul>
  );
};
