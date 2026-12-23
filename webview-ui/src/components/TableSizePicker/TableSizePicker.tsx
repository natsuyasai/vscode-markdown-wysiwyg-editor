import {
  FC,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { type AnchorRect, placePicker } from "./placePicker";
import {
  DEFAULT_TABLE_SIZE,
  formatTableSize,
  GRID_LENGTH,
  gridSizeAt,
  moveInGrid,
  parseCount,
  TABLE_SIZE_LIMITS,
  type TableSize,
} from "./tableSize";
import styles from "./TableSizePicker.module.scss";

const GRID_NUMBERS = Array.from({ length: GRID_LENGTH }, (_, index) => index + 1);

const { rows: ROW_LIMITS, columns: COLUMN_LIMITS } = TABLE_SIZE_LIMITS;
const LIMITS_MESSAGE = `${String(ROW_LIMITS.min)}〜${String(ROW_LIMITS.max)}行、${String(COLUMN_LIMITS.min)}〜${String(COLUMN_LIMITS.max)}列で指定してください`;

interface TableSizePickerProps {
  id?: string;
  /** 開いた場所。要素を渡すと、その要素を押しても外側の操作とはみなさない（開閉を切り替えるボタン用） */
  anchor: Element | AnchorRect;
  onSelect: (size: TableSize) => void;
  /** 選ばずに閉じる。利用者がほかの場所を操作し、そこへフォーカスが移った場合は focusMoved が true */
  onClose: (focusMoved: boolean) => void;
}

/** 挿入する表の大きさを、マス目か数値で選ぶ画面 */
export const TableSizePicker: FC<TableSizePickerProps> = ({ id, anchor, onSelect, onClose }) => {
  const messageId = useId();
  const pickerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [rowsText, setRowsText] = useState(String(DEFAULT_TABLE_SIZE.rows));
  const [columnsText, setColumnsText] = useState(String(DEFAULT_TABLE_SIZE.columns));
  // マス目をなぞっている間だけの大きさ（マス目から出ると、数値欄の大きさに戻る）
  const [hovered, setHovered] = useState<TableSize | null>(null);

  const rows = parseCount(rowsText, ROW_LIMITS);
  const columns = parseCount(columnsText, COLUMN_LIMITS);
  const entered = rows !== undefined && columns !== undefined ? { rows, columns } : undefined;
  // 表示している大きさと、挿入される大きさを常に一致させる
  const selected = hovered ?? entered;
  const focusable = gridSizeAt(
    rows ?? DEFAULT_TABLE_SIZE.rows,
    columns ?? DEFAULT_TABLE_SIZE.columns
  );

  const focusCell = (size: TableSize) => {
    const index = (size.rows - 1) * GRID_LENGTH + size.columns - 1;
    gridRef.current?.querySelectorAll("button")[index].focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    const picker = pickerRef.current;
    if (!picker) {
      return;
    }
    // ツールバーやアウトラインの重なり順に影響されないよう、最前面に表示する
    picker.showPopover();
    const place = () => {
      const { left, top } = placePicker(
        anchor instanceof Element ? anchor.getBoundingClientRect() : anchor,
        { width: picker.offsetWidth, height: picker.offsetHeight },
        { width: document.documentElement.clientWidth, height: window.innerHeight }
      );
      picker.style.left = `${String(left)}px`;
      picker.style.top = `${String(top)}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      picker.hidePopover();
    };
  }, [anchor]);

  useLayoutEffect(() => {
    focusCell(DEFAULT_TABLE_SIZE);
  }, []);

  // 親が描画し直されても、閉じる処理の待ちが取り消されないようにする
  const close = useEffectEvent(onClose);

  useEffect(() => {
    const picker = pickerRef.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const isOutside = (target: EventTarget | null) =>
      target instanceof Node &&
      !picker?.contains(target) &&
      !(anchor instanceof Element && anchor.contains(target));

    const closeByPointer = (event: PointerEvent) => {
      if (!isOutside(event.target)) {
        return;
      }
      // 押した場所にフォーカスが移るのを待ってから、移ったかどうかを調べる
      timer = setTimeout(() => {
        const focused = document.activeElement;
        close(focused !== document.body && isOutside(focused));
      });
    };
    const closeByFocus = (event: FocusEvent) => {
      if (isOutside(event.target)) {
        close(true);
      }
    };
    const closeByEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing) {
        // アウトラインなど、ほかのEscの処理を動かさない
        event.preventDefault();
        event.stopPropagation();
        close(false);
      }
    };
    picker?.addEventListener("keydown", closeByEscape);
    document.addEventListener("pointerdown", closeByPointer, true);
    document.addEventListener("focusin", closeByFocus);
    return () => {
      clearTimeout(timer);
      picker?.removeEventListener("keydown", closeByEscape);
      document.removeEventListener("pointerdown", closeByPointer, true);
      document.removeEventListener("focusin", closeByFocus);
    };
  }, [anchor]);

  const handleGridKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      // 開くときに押したEnterが、押し続けられて届いた場合は無視する
      if (!event.repeat && selected) {
        onSelect(selected);
      }
      return;
    }
    const next = moveInGrid(selected ?? focusable, event.key);
    if (next) {
      event.preventDefault();
      setHovered(null);
      setRowsText(String(next.rows));
      setColumnsText(String(next.columns));
      focusCell(next);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (selected) {
      onSelect(selected);
    }
  };

  return (
    <div
      ref={pickerRef}
      id={id}
      popover="manual"
      role="dialog"
      aria-label="挿入する表の大きさ"
      className={styles.picker}
    >
      <form className={styles.form} noValidate onSubmit={handleSubmit}>
        <div
          ref={gridRef}
          role="grid"
          tabIndex={-1}
          aria-label="表の大きさのマス目"
          className={styles.grid}
          onKeyDown={handleGridKeyDown}
          onMouseLeave={() => setHovered(null)}
        >
          {GRID_NUMBERS.map((row) => (
            <div key={row} role="row" className={styles.row}>
              {GRID_NUMBERS.map((column) => {
                const size = gridSizeAt(row, column);
                const isSelected =
                  selected !== undefined && row <= selected.rows && column <= selected.columns;
                return (
                  <button
                    key={column}
                    type="button"
                    role="gridcell"
                    aria-label={formatTableSize(size)}
                    aria-selected={isSelected}
                    tabIndex={row === focusable.rows && column === focusable.columns ? 0 : -1}
                    className={`${styles.cell} ${row === 1 ? styles.header : ""}`}
                    onMouseEnter={() => setHovered(size)}
                    onClick={() => onSelect(size)}
                  />
                );
              })}
            </div>
          ))}
        </div>
        <p id={messageId} role="status" className={styles.message}>
          {selected ? formatTableSize(selected) : LIMITS_MESSAGE}
        </p>
        <div className={styles.fields}>
          <label className={styles.field}>
            行
            <input
              type="number"
              min={ROW_LIMITS.min}
              max={ROW_LIMITS.max}
              value={rowsText}
              aria-invalid={rows === undefined}
              aria-describedby={messageId}
              className={styles.input}
              onChange={(event) => {
                setHovered(null);
                setRowsText(event.target.value);
              }}
            />
          </label>
          <label className={styles.field}>
            列
            <input
              type="number"
              min={COLUMN_LIMITS.min}
              max={COLUMN_LIMITS.max}
              value={columnsText}
              aria-invalid={columns === undefined}
              aria-describedby={messageId}
              className={styles.input}
              onChange={(event) => {
                setHovered(null);
                setColumnsText(event.target.value);
              }}
            />
          </label>
          <button type="submit" disabled={!selected} className={styles.submit}>
            挿入
          </button>
        </div>
        <p className={styles.note}>行数には見出し行を含みます</p>
      </form>
    </div>
  );
};
