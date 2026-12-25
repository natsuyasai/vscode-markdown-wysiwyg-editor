import { type FC, type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { useFieldSession, usePendingField } from "./fieldSession";
import styles from "./FrontmatterEditor.module.scss";

interface EditableFieldProps {
  label: string;
  value: string;
  /** 確定する。反映できなければエラーの文を返す。isFocused は、確定の後もフォーカスが欄に残るか */
  onCommit: (text: string, isFocused: boolean) => string | null;
  /** Escで、入力を取り消した後に呼ぶ */
  onCancel?: () => void;
  /** 確定できた状態で、フォーカスがほかへ移ったときに呼ぶ */
  onLeave?: () => void;
  focusOnMount?: boolean;
}

/** Enterかフォーカスの移動で確定し、Escで取り消す1行の入力欄 */
export const EditableField: FC<EditableFieldProps> = ({
  label,
  value,
  onCommit,
  onCancel,
  onLeave,
  focusOnMount = false,
}) => {
  const { revision, runAfterPointer } = useFieldSession();
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const isComposingRef = useRef(false);
  // 入力途中の内容。入力していなければnull
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seenRevision, setSeenRevision] = useState(revision);
  if (seenRevision !== revision) {
    setSeenRevision(revision);
    setDraft(null);
    setError(null);
  }
  // 描画を待たずに続けて確定しても、二重に反映しない
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const changeDraft = (next: string | null) => {
    draftRef.current = next;
    setDraft(next);
  };

  const commit = (): boolean => {
    if (draftRef.current === null || isComposingRef.current) {
      return true;
    }
    const failure = onCommit(draftRef.current, document.activeElement === inputRef.current);
    setError(failure);
    if (failure === null) {
      changeDraft(null);
    }
    return failure === null;
  };

  usePendingField({ commit, focus: () => inputRef.current?.focus() });

  useLayoutEffect(() => {
    if (focusOnMount) {
      inputRef.current?.focus();
    }
  }, [focusOnMount]);

  const handleBlur = () => {
    // ウィンドウが非アクティブになっただけのときは、フォーカスは欄に残っている
    const staysFocused = document.activeElement === inputRef.current;
    runAfterPointer(() => {
      const input = inputRef.current;
      if (!input || (!staysFocused && document.activeElement === input)) {
        return;
      }
      if (commit() && !staysFocused) {
        onLeave?.();
      }
    });
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (event.key === "Escape") {
      // アウトラインなど、ほかのEscの処理を動かさない
      event.preventDefault();
      event.stopPropagation();
      changeDraft(null);
      setError(null);
      onCancel?.();
    }
  };

  return (
    <span className={styles.field}>
      <input
        ref={inputRef}
        type="text"
        aria-label={label}
        aria-invalid={error !== null}
        aria-describedby={error === null ? undefined : errorId}
        value={draft ?? value}
        className={styles.input}
        onChange={(event) => changeDraft(event.target.value)}
        onCompositionStart={() => {
          isComposingRef.current = true;
        }}
        onCompositionEnd={() => {
          isComposingRef.current = false;
        }}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
      />
      {error !== null && (
        <span id={errorId} role="alert" className={styles.error}>
          {error}
        </span>
      )}
    </span>
  );
};
