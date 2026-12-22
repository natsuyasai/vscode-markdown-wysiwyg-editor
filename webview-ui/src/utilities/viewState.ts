import { vscode } from "./vscode";

/** ウィンドウの再読み込みやタブの復元で戻す、表示の状態 */
export interface ViewState {
  readonly: boolean;
  outlineOpen: boolean;
}

/** 保存されている値を、そのまま取り出す。読めない値は空とみなす */
function storedState(): Record<string, unknown> {
  try {
    const state = vscode.getState();
    return typeof state === "object" && state !== null ? (state as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** 保存されている表示の状態。ないか不正な値は、初期の状態にする */
export function loadViewState(): ViewState {
  const { readonly, outlineOpen } = storedState();
  return { readonly: readonly === true, outlineOpen: outlineOpen === true };
}

export function saveViewState(changes: Partial<ViewState>): void {
  try {
    vscode.setState({ ...storedState(), ...changes });
  } catch (error) {
    // 状態を保存できなくても、表示と編集は続けられる
    console.warn("Failed to save the view state:", error);
  }
}
