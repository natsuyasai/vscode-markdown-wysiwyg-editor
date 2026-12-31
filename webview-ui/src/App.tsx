import { useEffect, useRef, useState } from "react";
import styles from "./App.module.scss";
import { EditorToolbar } from "./components/EditorToolbar";
import { MarkdownViewer } from "./components/MarkdownViewer";
import { MergeConflictNotice } from "./components/MergeConflictNotice";
import { MilkdownEditor, type MilkdownEditorHandle } from "./components/MilkdownEditor";
import { ReadingPositionKeeper } from "./components/ReadingPositionKeeper";
import { useCustomCss } from "./hooks/useCustomCss";
import { useExport } from "./hooks/useExport";
import { useExtensionMessages } from "./hooks/useExtensionMessages";
import { useExtensionRequests } from "./hooks/useExtensionRequests";
import { useHistoryKeys } from "./hooks/useHistoryKeys";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { useLinkHandler } from "./hooks/useLinkHandler";
import { useMarkdownSync } from "./hooks/useMarkdownSync";
import { useReadonlyInputGuard } from "./hooks/useReadonlyInputGuard";
import { useScrollPaddingTop } from "./hooks/useScrollPaddingTop";
import { useTheme } from "./hooks/useTheme";
import { loadViewState, saveViewState } from "./utilities/viewState";

export default function App() {
  const [readonly, setReadonly] = useState(() => loadViewState().readonly);
  useEffect(() => {
    saveViewState({ readonly });
  }, [readonly]);
  const [customCss, setCustomCss] = useState("");

  // テーマ管理
  const {
    theme,
    themeSetting,
    vscodeThemeRef,
    setTheme,
    setThemeSetting,
    handleThemeSettingChange,
  } = useTheme();

  // Markdown同期
  const {
    markdown,
    setMarkdown,
    baseUriRef,
    documentDirRef,
    updateMarkdownFromExtension,
    handleBaselineLoaded,
    handleApply,
    hasMergeConflict,
    notifyMergeConflict,
    dismissMergeConflict,
  } = useMarkdownSync();

  // Extension通信
  useExtensionMessages({
    vscodeThemeRef,
    baseUriRef,
    documentDirRef,
    setTheme,
    setThemeSetting,
    setCustomCss,
    updateMarkdownFromExtension,
    notifyMergeConflict,
  });

  // カスタムCSS適用
  useCustomCss(customCss);

  // リンクハンドラ
  useLinkHandler();

  // エクスポート機能（コマンドや右クリックメニューから、拡張機能を経由して要求される）
  const exportDocument = useExport({ markdown, themeSetting, theme });
  useExtensionRequests(exportDocument);

  // グローバルキーボードショートカット（Windows/Linux は Ctrl+S、macOS は Cmd+S で保存）
  useKeyboardShortcuts({
    shortcuts: [
      {
        key: "s",
        ctrl: true,
        handler: () => handleApply(),
        stopPropagation: true,
        preventDefault: true,
      },
      {
        key: "s",
        meta: true,
        handler: () => handleApply(),
        stopPropagation: true,
        preventDefault: true,
      },
    ],
    element: window as unknown as HTMLElement,
    // VS Codeの保存と二重に処理されないようにする（先に古い内容が書き込まれてしまうため）
    capture: true,
  });

  // 元に戻す・やり直し
  useHistoryKeys(readonly);

  // 読み取り専用の間は、画像などの貼り付けとドロップを無効にする
  // 編集モードではCrepeのImageBlock.onUploadが画像処理を担当する
  useReadonlyInputGuard(readonly);

  const editorRef = useRef<MilkdownEditorHandle>(null);
  const caretRef = useRef<number | null>(null);

  const headerRef = useRef<HTMLElement>(null);
  useScrollPaddingTop(headerRef);

  return (
    <>
      <div className={styles.root} data-theme={theme}>
        <header ref={headerRef} className={styles.toolbar}>
          <EditorToolbar
            readonly={readonly}
            onReadonlyChange={setReadonly}
            themeSetting={themeSetting}
            onThemeSettingChange={handleThemeSettingChange}
            onInsertTable={(size) => editorRef.current?.insertTable(size)}
            onReturnToEditor={() => editorRef.current?.focus()}
          />
          {hasMergeConflict && <MergeConflictNotice onDismiss={dismissMergeConflict} />}
        </header>
        <main className={styles.main}>
          <ReadingPositionKeeper viewKey={`${readonly}:${theme}`}>
            {readonly ? (
              <MarkdownViewer value={markdown} theme={theme} baseUri={baseUriRef.current} />
            ) : (
              <MilkdownEditor
                ref={editorRef}
                caretRef={caretRef}
                value={markdown}
                onChange={setMarkdown}
                theme={theme}
                readonly={false}
                baseUri={baseUriRef.current}
                onContentLoaded={handleBaselineLoaded}
              />
            )}
          </ReadingPositionKeeper>
        </main>
      </div>
    </>
  );
}
