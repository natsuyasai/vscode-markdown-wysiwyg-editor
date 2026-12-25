import { type FC, useEffect, useRef } from "react";
import type { FrontmatterYamlError } from "@/utilities/editFrontmatter";
import styles from "./FrontmatterEditor.module.scss";
import { describeYamlError } from "./frontmatterMessages";

const MIN_ROWS = 4;
const MAX_ROWS = 20;

interface YamlFieldProps {
  text: string;
  error: FrontmatterYamlError | null;
  messageId: string;
  focusOnMount: boolean;
  /** 変換中（isComposing）の内容は、まだ文書に反映しない */
  onChange: (text: string, isComposing: boolean) => void;
}

export const YamlField: FC<YamlFieldProps> = ({
  text,
  error,
  messageId,
  focusOnMount,
  onChange,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isComposingRef = useRef(false);

  useEffect(() => {
    if (focusOnMount) {
      textareaRef.current?.focus();
    }
  }, [focusOnMount]);

  const lineCount = text.split("\n").length;
  return (
    <div className={styles.yaml}>
      <textarea
        ref={textareaRef}
        aria-label="フロントマターのYAML"
        aria-invalid={error !== null}
        aria-describedby={messageId}
        rows={Math.min(Math.max(lineCount, MIN_ROWS), MAX_ROWS)}
        spellCheck={false}
        value={text}
        className={styles.textarea}
        onChange={(event) => onChange(event.target.value, isComposingRef.current)}
        onCompositionStart={() => {
          isComposingRef.current = true;
        }}
        onCompositionEnd={(event) => {
          isComposingRef.current = false;
          onChange(event.currentTarget.value, false);
        }}
      />
      <div id={messageId} role="status" className={styles.yamlMessage}>
        {error !== null && (
          <>
            <p className={styles.error}>{describeYamlError(error)}</p>
            <p className={styles.note}>
              修正するまで文書には反映されず、直前の正しい内容が残ります。表に切り替えるには、先に修正してください
            </p>
          </>
        )}
      </div>
    </div>
  );
};
