import {
  type FC,
  type FocusEvent,
  type Ref,
  useCallback,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type FrontmatterYamlError,
  replaceFrontmatterYaml,
  validateFrontmatterYaml,
} from "@/utilities/editFrontmatter";
import { FieldSessionProvider, usePendingFields, useRunAfterPointer } from "./fieldSession";
import styles from "./FrontmatterEditor.module.scss";
import { createModel, nextModel, type StructureChange } from "./frontmatterModel";
import { ADD_ROW_ID, type EditYaml, FrontmatterRows } from "./FrontmatterRows";
import { YamlField } from "./YamlField";

const CREATE_ID = "create";

export interface FrontmatterEditorHandle {
  /**
   * 未確定の入力を、フォーカスを動かさずに確定する。変換中の入力は対象にしない。
   * エラーで反映できない入力が残っていればfalse
   */
  commitPendingInput: () => boolean;
}

export interface FrontmatterEditorProps {
  ref?: Ref<FrontmatterEditorHandle>;
  /**
   * splitForEditor の prefix。onChange で受け取った値は、そのまま渡し直すこと。
   * それ以外の値に変わると外部の更新とみなし、入力途中の内容を捨てる
   */
  prefix: string;
  /** 確定した編集を反映したprefix。フロントマターがなくなったら空文字列 */
  onChange: (nextPrefix: string) => void;
  theme: "light" | "dark";
  /** フロントマターがないとき、追加のボタンを出すか */
  canCreate?: boolean;
}

/** 本文の上に置く、フロントマターの編集領域 */
export const FrontmatterEditor: FC<FrontmatterEditorProps> = ({
  ref,
  prefix,
  onChange,
  theme,
  canCreate = true,
}) => {
  const panelId = useId();
  const messageId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  const [model, setModel] = useState(() => createModel(prefix));
  const [seenPrefix, setSeenPrefix] = useState(prefix);
  const [revision, setRevision] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  // フロントマターがまだ（もう）なくても、入力中は領域を残す
  const [isKeptOpen, setIsKeptOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [view, setView] = useState<"table" | "yaml">("table");
  const [yamlText, setYamlText] = useState("");
  const [yamlError, setYamlError] = useState<FrontmatterYamlError | null>(null);
  const [focusesYaml, setFocusesYaml] = useState(false);
  const [hasFailedFields, setHasFailedFields] = useState(false);

  const [focusIds, setFocusIds] = useState<string[]>([]);

  if (seenPrefix !== prefix) {
    setSeenPrefix(prefix);
    if (prefix !== model.prefix) {
      const next = createModel(prefix, model);
      setModel(next);
      setRevision(revision + 1);
      setIsAdding(false);
      setIsKeptOpen(false);
      setHasFailedFields(false);
      setYamlText(next.yaml);
      setYamlError(null);
    }
  }
  // 1つのイベントの中で続けて編集しても、直前の編集の結果から始められるようにする
  const modelRef = useRef(model);
  modelRef.current = model;
  const getLatest = useCallback(() => modelRef.current, []);

  const { register, commitAll } = usePendingFields();
  const runAfterPointer = useRunAfterPointer();
  const session = useMemo(
    () => ({ revision, register, runAfterPointer, requestFocus: setFocusIds }),
    [revision, register, runAfterPointer]
  );

  useLayoutEffect(() => {
    for (const focusId of focusIds) {
      const target = rootRef.current?.querySelector<HTMLElement>(
        `[data-focus-id="${focusId}"]:not(:disabled)`
      );
      if (target) {
        target.focus();
        return;
      }
    }
  }, [focusIds]);

  // 編集モードを離れる操作では、blurの後の確定を待たずに取り除かれる
  useLayoutEffect(
    () => () => {
      commitAll();
    },
    [commitAll]
  );

  useImperativeHandle(
    ref,
    () => ({ commitPendingInput: () => !commitAll() && yamlError === null }),
    [commitAll, yamlError]
  );

  const update = (nextPrefix: string, change?: StructureChange) => {
    const next = nextModel(modelRef.current, nextPrefix, change);
    modelRef.current = next;
    setModel(next);
    onChange(nextPrefix);
    return next;
  };

  const replaceYaml = (yaml: string, change?: StructureChange) =>
    update(replaceFrontmatterYaml(modelRef.current.basePrefix, yaml), change);

  const close = () => {
    setIsOpen(false);
    setIsKeptOpen(false);
    setIsAdding(false);
    setView("table");
  };

  const editYaml: EditYaml = (edit, { change, focus } = {}) => {
    const { yaml } = modelRef.current;
    const result = edit(yaml);
    if (!result.ok) {
      return result.reason;
    }
    if (result.yaml === yaml) {
      return null;
    }
    const next = replaceYaml(result.yaml, change);
    if (focus) {
      setFocusIds(focus(next));
    }
    if (next.prefix === "") {
      close();
      setFocusIds([CREATE_ID]);
    }
    return null;
  };

  const showTable = () => {
    if (yamlError) {
      return;
    }
    setView("table");
    setIsAdding(model.prefix === "");
  };

  const showYaml = (focusesField: boolean) => {
    const failed = commitAll();
    if (failed) {
      failed.focus();
      return;
    }
    if (view === "table") {
      setYamlText(modelRef.current.yaml);
    }
    setIsAdding(false);
    setFocusesYaml(focusesField);
    setView("yaml");
  };

  const changeYamlText = (text: string, isComposing: boolean) => {
    setYamlText(text);
    if (isComposing) {
      return;
    }
    const validation = validateFrontmatterYaml(text);
    setYamlError(validation.ok ? null : validation.error);
    if (validation.ok && text !== modelRef.current.yaml) {
      const next = replaceYaml(text);
      setIsKeptOpen(next.prefix === "");
    }
  };

  const toggle = () => {
    setHasFailedFields(isOpen && commitAll() !== undefined);
    if (isOpen && modelRef.current.prefix === "" && yamlText.trim() === "") {
      close();
      setFocusIds([CREATE_ID]);
      return;
    }
    setIsOpen(!isOpen);
  };

  const isVisible = model.prefix !== "" || isKeptOpen;

  const handleBlur = (event: FocusEvent) => {
    const isWindowBlur = document.activeElement === event.target;
    if (!isVisible || isWindowBlur || event.currentTarget.contains(event.relatedTarget)) {
      return;
    }
    runAfterPointer(() => {
      const isEmpty = modelRef.current.prefix === "" && (view === "table" || !yamlText.trim());
      if (isEmpty && !rootRef.current?.contains(document.activeElement) && !commitAll()) {
        // 確定で項目が追加されたら、開いたままにする
        if (modelRef.current.prefix === "") {
          close();
        }
      }
    });
  };

  const endAdding = (reason: "added" | "cancelled" | "left", hadFocus: boolean) => {
    setIsAdding(false);
    if (modelRef.current.prefix === "" && reason === "cancelled") {
      close();
      setFocusIds([CREATE_ID]);
    } else if (hadFocus) {
      setFocusIds([ADD_ROW_ID]);
    }
  };

  return (
    <div
      ref={rootRef}
      role="presentation"
      data-theme={theme}
      className={styles.editor}
      onBlur={handleBlur}
    >
      {isVisible ? (
        <section aria-label="フロントマター" className={styles.region}>
          <div className={styles.header}>
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              className={styles.toggle}
              onClick={toggle}
            >
              <span
                className={`codicon codicon-chevron-${isOpen ? "down" : "right"}`}
                aria-hidden="true"
              />
              フロントマター（{model.table.rows.length}項目）
            </button>
            {!isOpen && (yamlError !== null || hasFailedFields) && (
              <span className={styles.error}>未反映の入力があります</span>
            )}
            {isOpen && (
              <div role="group" aria-label="表示の切り替え" className={styles.views}>
                <button
                  type="button"
                  aria-pressed={view === "table"}
                  aria-disabled={yamlError !== null}
                  aria-describedby={yamlError ? messageId : undefined}
                  className={styles.view}
                  onClick={showTable}
                >
                  表
                </button>
                <button
                  type="button"
                  aria-pressed={view === "yaml"}
                  className={styles.view}
                  onClick={() => showYaml(false)}
                >
                  YAML
                </button>
              </div>
            )}
          </div>
          <div id={panelId} hidden={!isOpen} className={styles.panel}>
            <FieldSessionProvider value={session}>
              {view === "table" ? (
                <FrontmatterRows
                  model={model}
                  getLatest={getLatest}
                  editYaml={editYaml}
                  commitPending={commitAll}
                  isAdding={isAdding}
                  onAddStart={() => setIsAdding(true)}
                  onAddEnd={endAdding}
                  onEditAsYaml={() => showYaml(true)}
                />
              ) : (
                <YamlField
                  text={yamlText}
                  error={yamlError}
                  messageId={messageId}
                  focusOnMount={focusesYaml}
                  onChange={changeYamlText}
                />
              )}
            </FieldSessionProvider>
          </div>
        </section>
      ) : (
        canCreate && (
          <button
            type="button"
            data-focus-id={CREATE_ID}
            className={styles.create}
            onClick={() => {
              setIsKeptOpen(true);
              setIsOpen(true);
              setIsAdding(true);
            }}
          >
            <span className="codicon codicon-add" aria-hidden="true" />
            フロントマターを追加
          </button>
        )
      )}
    </div>
  );
};
