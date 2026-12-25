/**
 * WebViewの未反映の編集を、すぐに拡張機能へ送るための登録口。
 *
 * エクスポートや「元に戻す」など、拡張機能が TextDocument の内容を使う処理の前に呼ぶ。
 * 拡張機能はメッセージを届いた順に1つずつ処理するため、先に送った更新が反映されてから
 * 後続のメッセージが処理される。
 *
 * 未反映の編集は3段階で待っている:
 * 0. 入力欄（フロントマターの表と、HTMLのソース）の内容が、確定されるのを待っている（commitPendingInput で確定する）
 * 1. エディタが、変更をMarkdownにして通知するのを待っている（collectEditorOutput で取り込む）
 * 2. useMarkdownSync が、更新メッセージを送るのを待っている（flushPendingEdits で送る）
 */
interface CallbackSlot {
  /** 登録する。登録解除用の関数を返す */
  register: (next: () => void) => () => void;
  run: () => void;
}

function createCallbackSlot(): CallbackSlot {
  let current: (() => void) | undefined;
  return {
    register: (next) => {
      current = next;
      return () => {
        if (current === next) {
          current = undefined;
        }
      };
    },
    run: () => current?.(),
  };
}

/** 複数の処理を登録できる登録口。登録した順にすべて呼ぶ */
function createCallbackList(): CallbackSlot {
  const callbacks = new Set<{ run: () => void }>();
  return {
    register: (next) => {
      const entry = { run: next };
      callbacks.add(entry);
      return () => {
        callbacks.delete(entry);
      };
    },
    run: () => {
      for (const { run } of [...callbacks]) {
        run();
      }
    },
  };
}

const flusher = createCallbackSlot();
const editorOutputCollector = createCallbackSlot();
const inputCommitter = createCallbackList();

/** 未反映の編集を送る処理を登録する。登録解除用の関数を返す */
export const registerPendingEditsFlusher = flusher.register;

/** 未反映の編集があれば、すぐに拡張機能へ送る */
export const flushPendingEdits = flusher.run;

/** 入力欄の未確定の内容を確定する処理を登録する（複数の入力欄がそれぞれ登録できる）。登録解除用の関数を返す */
export const registerPendingInputCommitter = inputCommitter.register;

/**
 * 入力欄の未確定の内容があれば、確定する。
 * 入力の途中で確定しないよう、保存など利用者の操作による反映の前にだけ呼び、自動の反映では呼ばない
 */
export const commitPendingInput = inputCommitter.run;

/** エディタがまだ通知していない編集を、すぐに通知する処理を登録する。登録解除用の関数を返す */
export const registerEditorOutputCollector = editorOutputCollector.register;

/** エディタがまだ通知していない編集があれば、すぐに通知させる */
export const collectEditorOutput = editorOutputCollector.run;
