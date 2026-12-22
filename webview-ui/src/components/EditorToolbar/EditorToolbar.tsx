import { FC } from "react";
import styles from "./EditorToolbar.module.scss";

export type ThemeSetting = "light" | "dark" | "auto";

interface EditorToolbarProps {
  readonly: boolean;
  onReadonlyChange: (readonly: boolean) => void;
  themeSetting: ThemeSetting;
  onThemeSettingChange: (theme: ThemeSetting) => void;
}

export const EditorToolbar: FC<EditorToolbarProps> = ({
  readonly,
  onReadonlyChange,
  themeSetting,
  onThemeSettingChange,
}) => {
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
