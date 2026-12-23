import { FC, useId, useState } from "react";
import { type TableSize, TableSizePicker } from "../TableSizePicker";
import styles from "./EditorToolbar.module.scss";

export type ThemeSetting = "light" | "dark" | "auto";

interface EditorToolbarProps {
  readonly: boolean;
  onReadonlyChange: (readonly: boolean) => void;
  themeSetting: ThemeSetting;
  onThemeSettingChange: (theme: ThemeSetting) => void;
  onInsertTable: (size: TableSize) => void;
  /** ツールバーでの操作を取りやめて、編集に戻る */
  onReturnToEditor: () => void;
}

export const EditorToolbar: FC<EditorToolbarProps> = ({
  readonly,
  onReadonlyChange,
  themeSetting,
  onThemeSettingChange,
  onInsertTable,
  onReturnToEditor,
}) => {
  const tablePickerId = useId();
  // 表の大きさの選択画面を開いたボタン（閉じている間は null）
  const [tablePickerAnchor, setTablePickerAnchor] = useState<Element | null>(null);

  const closeTablePicker = (focusMoved: boolean) => {
    setTablePickerAnchor(null);
    if (!focusMoved) {
      onReturnToEditor();
    }
  };

  const handleReadonlyToggle = () => {
    onReadonlyChange(!readonly);
  };

  const handleThemeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    onThemeSettingChange(e.target.value as ThemeSetting);
  };

  return (
    <div className={styles.toolbar}>
      <button
        type="button"
        className={`${styles.toolbarButton} ${readonly ? styles.active : ""}`}
        onClick={handleReadonlyToggle}
        title={readonly ? "編集モードに切り替えます" : "閲覧モードに切り替えます"}
      >
        <span className={styles.icon} aria-hidden="true">
          {readonly ? "🔒" : "✏️"}
        </span>
        <span className={styles.label}>{readonly ? "閲覧中" : "編集中"}</span>{" "}
        <span className={styles.action}>{readonly ? "編集に切り替え" : "閲覧に切り替え"}</span>
      </button>
      <button
        type="button"
        className={styles.toolbarButton}
        disabled={readonly}
        aria-haspopup="dialog"
        aria-expanded={tablePickerAnchor !== null}
        aria-controls={tablePickerAnchor ? tablePickerId : undefined}
        title={
          readonly
            ? "表は編集モードで挿入できます"
            : "カーソルの位置に、大きさを選んで表を挿入します"
        }
        onClick={(event) => {
          if (tablePickerAnchor) {
            closeTablePicker(false);
          } else {
            setTablePickerAnchor(event.currentTarget);
          }
        }}
      >
        表を挿入
      </button>
      {tablePickerAnchor && (
        <TableSizePicker
          id={tablePickerId}
          anchor={tablePickerAnchor}
          onSelect={(size) => {
            setTablePickerAnchor(null);
            onInsertTable(size);
          }}
          onClose={closeTablePicker}
        />
      )}
      <div className={styles.separator} />
      <label className={styles.themeSelector}>
        <span className={styles.themeLabel}>テーマ:</span>
        <select className={styles.themeSelect} value={themeSetting} onChange={handleThemeChange}>
          <option value="auto">自動</option>
          <option value="light">ライト</option>
          <option value="dark">ダーク</option>
        </select>
      </label>
    </div>
  );
};
