/** デバウンスされた関数。保留中の呼び出しを取り消す cancel と、すぐに実行する flush を持つ */
export interface DebouncedFunction<T extends (...args: never[]) => void> {
  (...args: Parameters<T>): void;
  cancel: () => void;
  flush: () => void;
}

export function debounce<T extends (...args: never[]) => void>(
  func: T,
  wait: number = 500
): DebouncedFunction<T> {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let runPending: (() => void) | null = null;

  const debounced = (...args: Parameters<T>) => {
    if (timeout) {
      clearTimeout(timeout);
    }
    runPending = () => {
      timeout = null;
      runPending = null;
      func(...args);
    };
    timeout = setTimeout(runPending, wait);
  };
  debounced.cancel = () => {
    if (timeout) {
      clearTimeout(timeout);
      timeout = null;
      runPending = null;
    }
  };
  debounced.flush = () => {
    if (timeout) {
      clearTimeout(timeout);
    }
    runPending?.();
  };
  return debounced;
}
