import {
  type FC,
  type FocusEvent,
  type KeyboardEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { FrontmatterEditFailure } from "@/utilities/editFrontmatter";
import { useFieldSession, usePendingField } from "./fieldSession";
import styles from "./FrontmatterEditor.module.scss";
import { EDIT_FAILURE_MESSAGES } from "./frontmatterMessages";

interface NewRowProps {
  onAdd: (key: string, text: string) => FrontmatterEditFailure | null;
  /** 追加し終えたか、取りやめた。hadFocus は、フォーカスがまだ行の中にあったか */
  onClose: (reason: "added" | "cancelled" | "left", hadFocus: boolean) => void;
}

/** 新しい項目の入力行。Enterか、行の外へのフォーカスの移動で追加する */
export const NewRow: FC<NewRowProps> = ({ onAdd, onClose }) => {
  const { runAfterPointer } = useFieldSession();
  const errorId = useId();
  const rowRef = useRef<HTMLTableRowElement>(null);
  const keyRef = useRef<HTMLInputElement>(null);
  const valueRef = useRef<HTMLInputElement>(null);
  const isComposingRef = useRef(false);
  const isClosedRef = useRef(false);
  const [failure, setFailure] = useState<FrontmatterEditFailure | null>(null);

  useLayoutEffect(() => {
    keyRef.current?.focus();
  }, []);

  const hasFocus = () => rowRef.current?.contains(document.activeElement) ?? false;

  const close = (reason: Parameters<NewRowProps["onClose"]>[0]) => {
    isClosedRef.current = true;
    onClose(reason, hasFocus());
  };

  const add = (): boolean => {
    const result = onAdd(keyRef.current?.value ?? "", valueRef.current?.value ?? "");
    setFailure(result);
    if (result === null) {
      close("added");
    }
    return result === null;
  };

  const isBlank = () => !keyRef.current?.value.trim() && !valueRef.current?.value.trim();

  const commit = () => isClosedRef.current || isComposingRef.current || isBlank() || add();

  const focusFailedField = () => (failure === "unsupported" ? valueRef : keyRef).current?.focus();

  usePendingField({ commit, focus: focusFailedField });

  const handleBlur = (event: FocusEvent) => {
    const isWindowBlur = document.activeElement === event.target;
    if (isWindowBlur || event.currentTarget.contains(event.relatedTarget)) {
      return;
    }
    runAfterPointer(() => {
      if (isClosedRef.current || !rowRef.current || hasFocus()) {
        return;
      }
      if (isBlank()) {
        close("left");
      } else {
        add();
      }
    });
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close("cancelled");
    } else if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      if (!add()) {
        keyRef.current?.focus();
      }
    }
  };

  const composition = {
    onCompositionStart: () => {
      isComposingRef.current = true;
    },
    onCompositionEnd: () => {
      isComposingRef.current = false;
    },
  };

  return (
    <tr ref={rowRef} onBlur={handleBlur} onKeyDown={handleKeyDown} {...composition}>
      <td>
        <span className={styles.field}>
          <input
            ref={keyRef}
            type="text"
            aria-label="新しい項目のキー名"
            aria-invalid={failure !== null && failure !== "unsupported"}
            aria-describedby={failure === null ? undefined : errorId}
            placeholder="キー名"
            className={styles.input}
          />
          {failure !== null && (
            <span id={errorId} role="alert" className={styles.error}>
              {EDIT_FAILURE_MESSAGES[failure]}
            </span>
          )}
        </span>
      </td>
      <td>
        <input
          ref={valueRef}
          type="text"
          aria-label="新しい項目の値"
          aria-invalid={failure === "unsupported"}
          placeholder="値（[a, b] と書くと配列）"
          className={styles.input}
        />
      </td>
      <td className={styles.actions}>
        <button
          type="button"
          aria-label="新しい項目の入力をやめる"
          title="入力をやめる"
          className={styles.iconButton}
          onClick={() => close("cancelled")}
        >
          <span className="codicon codicon-close" />
        </button>
      </td>
    </tr>
  );
};
