import { createContext, useContext, useEffect, useMemo, useRef } from "react";

/** 未確定の入力を持つ欄 */
export interface PendingField {
  /** 入力を確定する。エラーで確定できなければfalse */
  commit: () => boolean;
  focus: () => void;
}

export interface FieldSession {
  /** 外部の更新のたびに変わる。変わったら入力途中の内容を捨てる */
  revision: number;
  register: (field: PendingField) => () => void;
  /**
   * マウスのボタンが押されている間は、離されるまで待ってから実行する。
   * 押した時点のblurで確定すると、エラーの表示などで配置がずれ、クリックが別の場所に当たって失われる
   */
  runAfterPointer: (action: () => void) => void;
  /** 次の描画の後に、data-focus-id が一致する最初の押せる要素へフォーカスを移す */
  requestFocus: (focusIds: string[]) => void;
}

const FieldSessionContext = createContext<FieldSession | null>(null);

export const FieldSessionProvider = FieldSessionContext.Provider;

export function useFieldSession(): FieldSession {
  const session = useContext(FieldSessionContext);
  if (!session) {
    throw new Error("FrontmatterEditorの外では使えません");
  }
  return session;
}

/** 欄が表示されている間、未確定の入力を確定する処理を登録する */
export function usePendingField(field: PendingField): void {
  const { register } = useFieldSession();
  const fieldRef = useRef(field);
  fieldRef.current = field;
  useEffect(
    () =>
      register({
        commit: () => fieldRef.current.commit(),
        focus: () => fieldRef.current.focus(),
      }),
    [register]
  );
}

/** 登録された欄をまとめて確定する。確定できなかった最初の欄を返す */
export function usePendingFields() {
  const fieldsRef = useRef(new Set<PendingField>());
  return useMemo(
    () => ({
      register: (field: PendingField) => {
        fieldsRef.current.add(field);
        return () => {
          fieldsRef.current.delete(field);
        };
      },
      commitAll: (): PendingField | undefined =>
        [...fieldsRef.current].filter((field) => !field.commit()).at(0),
    }),
    []
  );
}

export function useRunAfterPointer(): FieldSession["runAfterPointer"] {
  const isPressedRef = useRef(false);
  const actionsRef = useRef<(() => void)[]>([]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const press = () => {
      isPressedRef.current = true;
    };
    const release = () => {
      isPressedRef.current = false;
      // clickはpointerupより後に届く
      timer = setTimeout(() => {
        for (const action of actionsRef.current.splice(0)) {
          action();
        }
      });
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", release, true);
    window.addEventListener("dragend", release, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
      window.removeEventListener("dragend", release, true);
    };
  }, []);

  return useMemo(
    () => (action) => {
      if (isPressedRef.current) {
        actionsRef.current.push(action);
      } else {
        action();
      }
    },
    []
  );
}
