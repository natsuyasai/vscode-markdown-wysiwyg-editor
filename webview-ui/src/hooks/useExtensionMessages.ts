import { InitMessage, ThemeSetting } from "@message/messageTypeToExtention";
import {
  DocumentInfoMessage,
  DocumentState,
  Message,
  ThemeKind,
  UpdateMessage,
  UpdateSettingsMessage,
} from "@message/messageTypeToWebview";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { flushSync } from "react-dom";
import { debounce, type DebouncedFunction } from "../utilities/debounce";
import { isImeComposing } from "../utilities/imeComposition";
import { vscode } from "../utilities/vscode";
import { useEventListener } from "./useEventListener";

interface UseExtensionMessagesParams {
  vscodeThemeRef: React.RefObject<ThemeKind>;
  baseUriRef: React.RefObject<string>;
  documentDirRef: React.RefObject<string>;
  setTheme: React.Dispatch<React.SetStateAction<ThemeKind>>;
  setThemeSetting: React.Dispatch<React.SetStateAction<ThemeSetting>>;
  setCustomCss: React.Dispatch<React.SetStateAction<string>>;
  updateMarkdownFromExtension: (text: string, state?: DocumentState) => void;
  /** 拡張機能が編集を取り込んだときに、外部の変更と競合した */
  notifyMergeConflict?: () => void;
}

/** 更新の内容と、送った時点の文書の状態 */
type ExtensionUpdate = [text: string, state?: DocumentState];

/** 拡張機能からの連続した更新を1つにまとめる待ち時間（ms）。編集内容の取り込みを遅らせすぎない短さにする */
export const EXTENSION_UPDATE_DEBOUNCE_MS = 50;

/**
 * Extension通信のカスタムフック
 */
export function useExtensionMessages({
  vscodeThemeRef,
  baseUriRef,
  documentDirRef,
  setTheme,
  setThemeSetting,
  setCustomCss,
  updateMarkdownFromExtension,
  notifyMergeConflict,
}: UseExtensionMessagesParams): void {
  // 最新の取り込み処理を参照しつつ、デバウンスは1つだけ作る（メッセージごとに作ると、まとめ処理にならない）
  const updateMarkdownFromExtensionRef = useRef(updateMarkdownFromExtension);
  updateMarkdownFromExtensionRef.current = updateMarkdownFromExtension;
  const applyExtensionUpdate = useMemo(() => {
    const apply: DebouncedFunction<(...update: ExtensionUpdate) => void> = debounce(
      (...update: ExtensionUpdate) => {
        if (isImeComposing()) {
          // 変換が確定するまで待つ
          apply(...update);
          return;
        }
        // 取り込みからエディタへの反映までの間に入力された文字が失われないよう、同期的に反映する
        flushSync(() => {
          updateMarkdownFromExtensionRef.current(...update);
        });
      },
      EXTENSION_UPDATE_DEBOUNCE_MS
    );
    return apply;
  }, []);
  useEffect(() => () => applyExtensionUpdate.cancel(), [applyExtensionUpdate]);

  const handleMessagesFromExtension = useCallback(
    (event: MessageEvent<Message>) => {
      const message = event.data satisfies Message;
      switch (message.type) {
        case "update":
          {
            const { payload, reason, state, conflict } = message as UpdateMessage;
            if (conflict) {
              notifyMergeConflict?.();
            }
            const update: ExtensionUpdate = state === undefined ? [payload] : [payload, state];
            applyExtensionUpdate(...update);
            if (reason !== undefined) {
              // 元に戻す・やり直しの結果は、続けて入力する前に表示されるよう待たずに取り込む
              applyExtensionUpdate.flush();
            }
          }
          break;
        case "updateTheme":
          {
            const vscodeTheme = event.data.payload as ThemeKind;
            vscodeThemeRef.current = vscodeTheme;
            // themeSettingがautoの場合はVSCodeのテーマに追従
            setThemeSetting((currentSetting) => {
              if (currentSetting === "auto") {
                setTheme(vscodeTheme);
              }
              return currentSetting;
            });
          }
          break;
        case "updateSettings":
          {
            const settingsMessage = event.data as UpdateSettingsMessage;
            const newThemeSetting = settingsMessage.payload.themeSetting;
            setThemeSetting(newThemeSetting);
            // テーマ設定に応じてthemeを更新
            if (newThemeSetting === "auto") {
              setTheme(vscodeThemeRef.current);
            } else {
              setTheme(newThemeSetting);
            }
            setCustomCss(settingsMessage.payload.customCss);
          }
          break;
        case "documentInfo":
          {
            const docInfoMessage = event.data as DocumentInfoMessage;
            // WebView URIのベースパスとドキュメントディレクトリを保存（保存時の逆変換に使用）
            baseUriRef.current = docInfoMessage.payload.baseUri;
            documentDirRef.current = docInfoMessage.payload.dirPath;
          }
          break;
        default:
          console.log(`Unknown command: ${message.type as string}`);
          break;
      }
    },
    [
      vscodeThemeRef,
      baseUriRef,
      documentDirRef,
      setTheme,
      setThemeSetting,
      setCustomCss,
      applyExtensionUpdate,
      notifyMergeConflict,
    ]
  );

  useEventListener("message", handleMessagesFromExtension, window);

  // 初期化メッセージを送信
  useEffect(() => {
    vscode.postMessage({
      type: "init",
    } satisfies InitMessage);
  }, []);
}
