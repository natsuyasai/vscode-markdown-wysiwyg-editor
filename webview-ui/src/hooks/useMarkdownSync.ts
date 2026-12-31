import type { EditOrigin, SaveMessage, UpdateMessage } from "@message/messageTypeToExtention";
import type { DocumentState } from "@message/messageTypeToWebview";
import { useCallback, useEffect, useRef, useState } from "react";
import { removeBlobImageReferences } from "../utilities/imagePathConverter";
import { isImeComposing } from "../utilities/imeComposition";
import { cleanupMarkdown } from "../utilities/markdownCleanup";
import { mergeExternalChange } from "../utilities/mergeExternalChange";
import {
  collectEditorOutput,
  commitPendingInput,
  registerPendingEditsFlusher,
} from "../utilities/pendingEditsFlusher";
import { mergeDocumentEdits } from "../utilities/threeWayMerge";
import { vscode } from "../utilities/vscode";

/** 編集が止まってから拡張機能へ反映するまでの待ち時間（ms） */
export const UPDATE_DEBOUNCE_MS = 500;

/** エディタの出力から、文書の内容ではないもの（空段落の目印、アップロード中の画像の一時的なURL）を取り除く */
function removeEditorArtifacts(markdown: string): string {
  return cleanupMarkdown(removeBlobImageReferences(markdown));
}

interface UseMarkdownSyncResult {
  markdown: string;
  setMarkdown: React.Dispatch<React.SetStateAction<string>>;
  baseUriRef: React.RefObject<string>;
  documentDirRef: React.RefObject<string>;
  /** 外部（拡張機能）での変更を取り込んだとき、WebViewの編集と競合した箇所があったか */
  hasMergeConflict: boolean;
  notifyMergeConflict: () => void;
  dismissMergeConflict: () => void;
  updateMarkdownFromExtension: (text: string, state?: DocumentState) => void;
  handleBaselineLoaded: (serialized: string) => void;
  /** 明示保存: 編集内容を拡張機能へ送り、反映してからファイルを保存させる */
  handleApply: () => void;
}

/**
 * Markdown同期のカスタムフック
 *
 * WebViewは常にLFで扱う。改行コードは拡張機能の層が文書に合わせる。
 *
 * 編集内容は3-wayマージ方式で組み立てる:
 * - original: 拡張機能の TextDocument にあるテキスト（WebView表現）のアンカー
 * - baseline: エディタのラウンドトリップ結果（onContentLoadedで通知される）
 * - current: 現在のエディタ出力（markdown state）。読み込み直後で未編集の間は baseline と同一
 * baseline→currentの差分（＝ユーザーの実編集）のみをoriginalに適用することで、
 * エディタの再シリアライズによる正規化が未編集行へ及ぶのを防ぐ。
 *
 * 拡張機能への送り方:
 * - 編集が止まってから update を送る（TextDocument に反映するだけで保存しない。VS Code が未保存状態を管理する）
 * - 保存操作では save を送る（反映してから保存する）
 * - 送るときに、もとにした内容（origin）を付ける。文書が外部で変わっていれば、拡張機能が編集した部分だけを
 *   取り込んで送り返す。送った編集がまだ反映されていない更新は、古いため使わない
 */
export function useMarkdownSync(): UseMarkdownSyncResult {
  const [markdown, setMarkdownState] = useState("");
  const [hasMergeConflict, setHasMergeConflict] = useState(false);
  const baseUriRef = useRef<string>("");
  const documentDirRef = useRef<string>("");
  // 最新のエディタ出力（同期的に参照するため state と別に持つ）
  const markdownRef = useRef("");
  // 3-wayマージのアンカー: 拡張機能の TextDocument にあるテキスト（WebView表現）
  const originalRef = useRef<string | null>(null);
  // エディタのラウンドトリップ結果（初期化直後/replaceAll直後に設定される）
  const baselineRef = useRef<string | null>(null);
  // 拡張機能の TextDocument にあるとWebViewが認識しているテキスト（受信した内容、または最後に送った内容）
  const documentTextRef = useRef<string | null>(null);
  // 外部から与えた内容をエディタが読み込むのを待っている間は true
  const awaitingExternalLoadRef = useRef(false);
  // 最後に取り込んだ更新の番号。拡張機能が番号を付けていなければ null
  const revisionRef = useRef<number | null>(null);
  // 送った編集の数
  const sentCountRef = useRef(0);
  const updateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** baseline→currentの差分だけをoriginalに適用した、拡張機能へ送るテキスト（LF）。まだ組み立てられなければ null */
  const composeText = useCallback((): string | null => {
    const original = originalRef.current;
    const baseline = baselineRef.current;
    if (original === null || baseline === null) {
      return null;
    }
    if (awaitingExternalLoadRef.current) {
      // 外部から与えた内容をエディタが読み込む前は、baselineが古く、編集も起こりえない
      return original;
    }
    // エディタの出力だけから取り除く。両方に同じ処理をして、未編集領域の差分をゼロにする
    return mergeDocumentEdits(
      original,
      removeEditorArtifacts(baseline),
      removeEditorArtifacts(markdownRef.current)
    );
  }, []);

  /** 編集を拡張機能へ送る。base は、編集する前に文書にあると認識していた内容 */
  const postEdit = useCallback((type: "update" | "save", text: string, base: string) => {
    documentTextRef.current = text;
    if (revisionRef.current === null) {
      vscode.postMessage({ type, payload: text });
      return;
    }
    sentCountRef.current++;
    const origin: EditOrigin = {
      revision: revisionRef.current,
      sequence: sentCountRef.current,
      base,
    };
    vscode.postMessage({ type, payload: text, origin } as UpdateMessage | SaveMessage);
  }, []);

  const cancelScheduledUpdate = useCallback(() => {
    if (updateTimerRef.current !== null) {
      clearTimeout(updateTimerRef.current);
      updateTimerRef.current = null;
    }
  }, []);

  /** 拡張機能の TextDocument と異なる編集があれば update を送る */
  const sendPendingUpdate = useCallback(() => {
    collectEditorOutput();
    cancelScheduledUpdate();
    const composed = composeText();
    if (composed === null || composed === documentTextRef.current) {
      return;
    }
    // original / baselineは更新しない（次回も同じアンカーから再マージする冪等設計）
    postEdit("update", composed, documentTextRef.current ?? composed);
  }, [cancelScheduledUpdate, composeText, postEdit]);

  /** 入力欄の未確定の内容も含めて、すべての編集を送る */
  const flushAllEdits = useCallback(() => {
    commitPendingInput();
    sendPendingUpdate();
  }, [sendPendingUpdate]);

  const scheduleUpdate = useCallback(() => {
    cancelScheduledUpdate();
    const sendUnlessComposing = () => {
      if (isImeComposing()) {
        // 変換途中の文字を文書（元に戻す操作の履歴）に残さない
        updateTimerRef.current = setTimeout(sendUnlessComposing, UPDATE_DEBOUNCE_MS);
        return;
      }
      updateTimerRef.current = null;
      sendPendingUpdate();
    };
    updateTimerRef.current = setTimeout(sendUnlessComposing, UPDATE_DEBOUNCE_MS);
  }, [cancelScheduledUpdate, sendPendingUpdate]);

  const setMarkdown = useCallback<React.Dispatch<React.SetStateAction<string>>>(
    (action) => {
      const next = typeof action === "function" ? action(markdownRef.current) : action;
      if (next === markdownRef.current) {
        return;
      }
      markdownRef.current = next;
      setMarkdownState(next);
      // エディタが読み込み済みのときだけ、編集として拡張機能へ反映する
      if (baselineRef.current !== null && !awaitingExternalLoadRef.current) {
        scheduleUpdate();
      }
    },
    [scheduleUpdate]
  );

  /** 外部から与えた内容を、エディタの表示内容として設定する */
  const loadExternalText = useCallback((text: string) => {
    originalRef.current = text;
    documentTextRef.current = text;
    if (text === markdownRef.current) {
      // エディタの出力と同じなら再読み込みは起きない。出力そのものがラウンドトリップ結果になる
      baselineRef.current = text;
      return;
    }
    awaitingExternalLoadRef.current = true;
    markdownRef.current = text;
    setMarkdownState(text);
  }, []);

  const updateMarkdownFromExtension = useCallback(
    (incoming: string, state?: DocumentState) => {
      if (state !== undefined) {
        if (state.acknowledged < sentCountRef.current) {
          // 送った編集がまだ反映されていない。反映した後の内容が続けて届く
          return;
        }
        revisionRef.current = state.revision;
      }
      // 文書にあると認識している内容と同じ（自分が送った内容など）なら、エディタの内容は変えない
      if (documentTextRef.current !== null && incoming === documentTextRef.current) {
        return;
      }

      collectEditorOutput();
      cancelScheduledUpdate();
      const ours = composeText();
      const documentText = documentTextRef.current;
      const hasUnappliedEdits = ours !== null && documentText !== null && ours !== documentText;
      if (!hasUnappliedEdits) {
        loadExternalText(incoming);
        return;
      }

      // 未反映の編集がある: 編集を失わないよう、外部の変更に編集を取り込み、文書にも反映し直す
      const merged = mergeExternalChange(documentText, ours, incoming);
      if (merged.conflict) {
        setHasMergeConflict(true);
      }
      loadExternalText(merged.text);
      if (merged.text !== incoming) {
        postEdit("update", merged.text, incoming);
      }
    },
    [cancelScheduledUpdate, composeText, loadExternalText, postEdit]
  );

  // エディタのラウンドトリップ結果を3-wayマージの基準（baseline）として保持
  const handleBaselineLoaded = useCallback(
    (serialized: string) => {
      if (awaitingExternalLoadRef.current) {
        // 外部から与えた内容の読み込み完了。originalはすでに設定済み
        awaitingExternalLoadRef.current = false;
        baselineRef.current = serialized;
        if (markdownRef.current === originalRef.current) {
          // まだ編集されていない: 現在のエディタ出力は、読み込み前に仮置きした元のテキストではなく、
          // エディタが実際に出力するラウンドトリップ結果である。
          // 仮置きのままだと、正規化で落ちた行（先頭の空行など）が baseline→current の「ユーザー編集」と
          // みなされ、original へ二重に適用されてしまう
          markdownRef.current = serialized;
        }
        return;
      }
      // エディタが作り直された（モード切替・テーマ変更など）場合は、編集済みの内容を読み込んでいる。
      // baselineを置き換える前に、これまでの編集をoriginalへ確定させる（しないと編集が失われる）
      const composed = composeText();
      if (composed !== null) {
        originalRef.current = composed;
      }
      baselineRef.current = serialized;
      sendPendingUpdate();
    },
    [composeText, sendPendingUpdate]
  );

  const handleApply = useCallback(() => {
    if (originalRef.current === null) {
      // 文書をまだ受け取っていない: 送ると、空の内容で文書を上書きして保存してしまう
      return;
    }
    commitPendingInput();
    collectEditorOutput();
    cancelScheduledUpdate();
    // エディタ未読み込みのときは、編集内容の組み立てができないため、現在の内容をそのまま送る
    const text = composeText() ?? markdownRef.current;
    postEdit("save", text, documentTextRef.current ?? text);
  }, [cancelScheduledUpdate, composeText, postEdit]);

  // エクスポートなど、拡張機能が文書を読む処理の前に未反映の編集を送れるようにする
  useEffect(() => {
    const unregister = registerPendingEditsFlusher(flushAllEdits);
    return () => {
      unregister();
      cancelScheduledUpdate();
    };
  }, [flushAllEdits, cancelScheduledUpdate]);

  // タブが隠れる/閉じられる前に、未反映の編集を送る
  useEffect(() => {
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") {
        flushAllEdits();
      }
    };
    document.addEventListener("visibilitychange", flushWhenHidden);
    window.addEventListener("pagehide", flushAllEdits);
    return () => {
      document.removeEventListener("visibilitychange", flushWhenHidden);
      window.removeEventListener("pagehide", flushAllEdits);
    };
  }, [flushAllEdits]);

  // 編集した直後にタブを閉じると、未保存の確認が出ないまま編集が失われることがある。
  // フォーカスがほかへ移ったときと、ショートカットの修飾キーを押したときに、待たずに反映する
  useEffect(() => {
    const sendUnlessComposing = () => {
      if (!isImeComposing()) {
        sendPendingUpdate();
      }
    };
    const sendBeforeShortcut = (event: KeyboardEvent) => {
      if ((event.key === "Control" || event.key === "Meta") && !event.repeat) {
        sendUnlessComposing();
      }
    };
    window.addEventListener("blur", sendUnlessComposing);
    window.addEventListener("keydown", sendBeforeShortcut, true);
    return () => {
      window.removeEventListener("blur", sendUnlessComposing);
      window.removeEventListener("keydown", sendBeforeShortcut, true);
    };
  }, [sendPendingUpdate]);

  const notifyMergeConflict = useCallback(() => {
    setHasMergeConflict(true);
  }, []);

  const dismissMergeConflict = useCallback(() => {
    setHasMergeConflict(false);
  }, []);

  return {
    markdown,
    setMarkdown,
    baseUriRef,
    documentDirRef,
    hasMergeConflict,
    notifyMergeConflict,
    dismissMergeConflict,
    updateMarkdownFromExtension,
    handleBaselineLoaded,
    handleApply,
  };
}
