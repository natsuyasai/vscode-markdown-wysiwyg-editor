import { EditorView as CodeMirrorView } from "@codemirror/view";
import {
  Message,
  PlantUmlResultMessage,
  SaveImageResultMessage,
  UpdateMessage,
} from "@message/messageTypeToWebview";
import { Crepe } from "@milkdown/crepe";
import "@milkdown/crepe/theme/common/style.css";
import "@milkdown/crepe/theme/frame.css";
import { editorViewCtx, parserCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { history } from "@milkdown/kit/plugin/history";
import type { Node } from "@milkdown/kit/prose/model";
import { replaceAll } from "@milkdown/utils";
import {
  FC,
  type Ref,
  type RefObject,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useImageUpload } from "../../hooks/useImageUpload";
import { extractHeadings } from "../../utilities/extractHeadings";
import { joinFrontmatter, splitForEditor } from "../../utilities/parseFrontmatter";
import {
  flushPendingEdits,
  registerEditorOutputCollector,
  registerPendingInputCommitter,
} from "../../utilities/pendingEditsFlusher";
import { FrontmatterEditor, type FrontmatterEditorHandle } from "../FrontmatterEditor";
import { OutlineSidebar } from "../OutlineSidebar";
import { type AnchorRect, type TableSize, TableSizePicker } from "../TableSizePicker";
import { configureHtml } from "./configureHtml";
import { configureSerialization, expectDocument } from "./configureSerialization";
import {
  handlePlantUmlResult,
  renderMermaidPreview,
  renderPlantUmlPreview,
} from "./diagramPreview";
import { createDocChangePlugin } from "./docChangePlugin";
import { editorLocale } from "./editorLocale";
import { createExternalUpdateTransaction, type ExternalUpdateOptions } from "./externalUpdate";
import { createGanttPreviewResizer } from "./ganttPreviewResizer";
import { syncHtmlDraft, takeHtmlDraft, updateKeepingHtmlDraft } from "./htmlBlockView";
import { insertTable } from "./insertTable";
import "./MilkdownTheme.css";
import { readCaret, restoreCaret } from "./restoreCaret";
import { scrollToHeadingInEditor } from "./scrollToHeading";
import { selectionSyncPlugin } from "./selectionSync";
import { addHtmlMenuItem, combineMenus, openPickerFromTableMenu } from "./slashMenu";
import { tableCellClickPlugin } from "./tableCellClick";

/** CRLFをLFに正規化する（CodeMirror/ProseMirror間の位置ずれ防止） */
function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

/** 先頭が区切りの行なのに、フロントマターとして読めない文書か（不正なYAML、閉じ忘れ、水平線） */
function startsWithDelimiter(markdown: string): boolean {
  return /^---[ \t]*(?:\n|$)/.test(markdown);
}

/** 編集が止まってから、変更をMarkdownにして通知するまでの待ち時間（ms） */
const OUTPUT_DEBOUNCE_MS = 200;

/** 外部で変わった本文を、フォーカスとカーソルを保ったままエディタへ反映する */
function applyExternalBody(body: string, caret: ExternalUpdateOptions["caret"]) {
  return (ctx: Ctx): void => {
    const view = ctx.get(editorViewCtx);
    // パーサーは解析できないとき文書を返さないことがある
    expectDocument(ctx, body);
    const next = ctx.get(parserCtx)(body) as Node | undefined;
    if (!next) {
      return;
    }
    const hadFocus = view.dom.contains(document.activeElement);
    const followChange = hadFocus && caret === "follow-change";
    const tr = updateKeepingHtmlDraft(ctx, (state) =>
      createExternalUpdateTransaction(state, next, {
        caret: followChange ? "follow-change" : "keep",
      })
    );
    if (!tr.docChanged) {
      return;
    }
    view.dispatch(followChange ? tr.scrollIntoView() : tr);
    // コードブロックは独自のエディタにフォーカスを持つため、カーソルの移動に合わせてフォーカスも移す
    if (followChange || (hadFocus && !view.dom.contains(document.activeElement))) {
      view.focus();
    }
  };
}

/** エディタの外（ツールバーなど）からの操作 */
export interface MilkdownEditorHandle {
  /** 最後のカーソル位置に空の表を入れて、先頭のセルにフォーカスを移す */
  insertTable: (size: TableSize) => void;
  focus: () => void;
}

interface MilkdownEditorProps {
  ref?: Ref<MilkdownEditorHandle>;
  /** 最後のカーソル位置の保存先。エディタを外している間（閲覧モード）も位置を保つため、外側から渡す */
  caretRef?: RefObject<number | null>;
  value: string;
  onChange: (markdown: string) => void;
  theme: "light" | "dark";
  readonly?: boolean;
  baseUri?: string;
  /** エディタがコンテンツを読み込んだ直後に、シリアライズ結果（ラウンドトリップ後のMarkdown）を通知する */
  onContentLoaded?: (serialized: string) => void;
}

export const MilkdownEditor: FC<MilkdownEditorProps> = ({
  ref,
  caretRef: outerCaretRef,
  value,
  onChange,
  theme,
  readonly = false,
  baseUri = "",
  onContentLoaded,
}) => {
  const divRef = useRef<HTMLDivElement>(null);
  const crepeRef = useRef<Crepe | null>(null);
  const isEditorReadyRef = useRef(false);
  const ownCaretRef = useRef<number | null>(null);
  const caretRef = outerCaretRef ?? ownCaretRef;
  // 「/」メニューから開いた、表の大きさの選択画面の位置
  const [tablePickerAnchor, setTablePickerAnchor] = useState<AnchorRect | null>(null);
  // フロントマターは編集領域（Crepe）に渡さず、上の専用の領域で編集する。
  // 元の文字列のまま保持し、エディタの出力のたびに先頭へ付け直す
  const [frontmatter, setFrontmatter] = useState(
    () => splitForEditor(normalizeLineEndings(value)).prefix
  );
  const frontmatterRef = useRef(frontmatter);
  const frontmatterEditorRef = useRef<FrontmatterEditorHandle>(null);
  // 最初の読み込みが済むまでは、フロントマターの変更を本文と合わせて通知できない
  const [isLoaded, setIsLoaded] = useState(false);
  // 通知待ちの本文の編集を、すぐに通知する
  const notifyOutputRef = useRef<() => void>(() => undefined);
  // エディタに渡した、またはエディタが出力した最後の本文（フロントマターを除く）
  const lastKnownBodyRef = useRef<string | null>(null);
  // エディタが最後に出力したMarkdown（読み込み直後のシリアライズ結果か、最後に通知した本文）
  const lastOutputRef = useRef<string | null>(null);
  // 次の外部更新が、元に戻す・やり直しによるものか
  const isHistoryUpdateRef = useRef(false);
  const initialValueRef = useRef(normalizeLineEndings(value));
  const readonlyRef = useRef(readonly);
  const themeRef = useRef(theme);
  const onContentLoadedRef = useRef(onContentLoaded);
  const valueRef = useRef(value);
  const baseUriRef = useRef(baseUri);

  // refを最新の値で更新
  valueRef.current = value;
  baseUriRef.current = baseUri;
  readonlyRef.current = readonly;
  themeRef.current = theme;
  onContentLoadedRef.current = onContentLoaded;

  const replaceFrontmatter = useCallback((prefix: string) => {
    frontmatterRef.current = prefix;
    setFrontmatter(prefix);
  }, []);

  const handleFrontmatterChange = (prefix: string) => {
    notifyOutputRef.current();
    replaceFrontmatter(prefix);
    const body = lastOutputRef.current ?? "";
    // valueの変更を外部の更新と取り違えて、本文を置き換えないようにする
    lastKnownBodyRef.current = body;
    onChange(joinFrontmatter(prefix, body));
  };

  useEffect(
    () => registerPendingInputCommitter(() => frontmatterEditorRef.current?.commitPendingInput()),
    []
  );

  // markdownからリアルタイムに見出しを抽出（フロントマターは編集領域に表示しないので対象外）
  const headings = useMemo(() => extractHeadings(splitForEditor(value).body), [value]);

  // 最新のheadingsをrefで保持し、スクロールハンドラを安定させる
  const headingsRef = useRef(headings);
  headingsRef.current = headings;

  // アウトラインの見出しクリック時、エディタ内の該当見出しへスムーズスクロールする
  const handleHeadingClick = useCallback((id: string) => {
    scrollToHeadingInEditor(divRef.current, headingsRef.current, id);
  }, []);

  const focusEditor = useCallback(() => {
    crepeRef.current?.editor.action((ctx) => ctx.get(editorViewCtx).focus());
  }, []);

  const insertTableAtCaret = useCallback((size: TableSize) => {
    // 直前の入力と表の挿入を、別々に元に戻せるようにする
    flushPendingEdits();
    crepeRef.current?.editor.action(insertTable(size));
  }, []);

  useImperativeHandle(ref, () => ({ insertTable: insertTableAtCaret, focus: focusEditor }), [
    insertTableAtCaret,
    focusEditor,
  ]);

  // 画像アップロード機能
  const { handleImageUploadResult, createUploadImage } = useImageUpload(baseUri);

  // PlantUML結果と画像アップロード結果のメッセージハンドラ
  const handleExtensionMessage = useCallback(
    (event: MessageEvent<Message>) => {
      const message = event.data;
      if (message.type === "plantUmlResult") {
        const result = message as PlantUmlResultMessage;
        handlePlantUmlResult(result.payload.requestId, result.payload.svg, result.payload.error);
      } else if (message.type === "saveImageResult") {
        const result = message as SaveImageResultMessage;
        handleImageUploadResult(result);
      } else if (message.type === "update") {
        isHistoryUpdateRef.current = (message as UpdateMessage).reason !== undefined;
      }
    },
    [handleImageUploadResult]
  );

  // メッセージリスナーを登録
  useEffect(() => {
    // 更新の理由を、useExtensionMessages が更新を反映する前に受け取る必要があるため、キャプチャで登録する
    window.addEventListener("message", handleExtensionMessage, true);
    return () => {
      window.removeEventListener("message", handleExtensionMessage, true);
    };
  }, [handleExtensionMessage]);

  useLayoutEffect(() => {
    if (!divRef.current) return;

    let isMounted = true;
    let previewIdCounter = 0;
    const ganttPreviewResizer = createGanttPreviewResizer(divRef.current);

    // 作り直しのときは、最後にエディタが知っていた前置き(フロントマター)と本文から始める（再分割はしない）
    const initialSplit =
      lastKnownBodyRef.current === null
        ? splitForEditor(initialValueRef.current)
        : { prefix: frontmatterRef.current, body: lastKnownBodyRef.current };
    const initialValue = joinFrontmatter(initialSplit.prefix, initialSplit.body);
    replaceFrontmatter(initialSplit.prefix);
    lastKnownBodyRef.current = initialSplit.body;
    const crepe = new Crepe({
      root: divRef.current,
      defaultValue: initialSplit.body,
      featureConfigs: {
        ...editorLocale,
        [Crepe.Feature.BlockEdit]: {
          ...editorLocale[Crepe.Feature.BlockEdit],
          buildMenu: combineMenus(openPickerFromTableMenu(setTablePickerAnchor), addHtmlMenuItem),
          // 左の余白に収める（MilkdownTheme.cssの .milkdown-block-handle を参照）
          blockHandle: { getOffset: () => 2 },
        },
        [Crepe.Feature.CodeMirror]: {
          ...editorLocale[Crepe.Feature.CodeMirror],
          // 編集していないコードブロックが外部で変わっても、そこまでスクロールしない（true で既定の動作を止める）
          extensions: [CodeMirrorView.scrollHandler.of((codeView) => !codeView.hasFocus)],
          renderPreview: (language, content, applyPreview) => {
            if (language === "mermaid") {
              const id = `inline-${Date.now()}-${previewIdCounter++}`;
              renderMermaidPreview(
                content,
                id,
                themeRef.current,
                applyPreview,
                ganttPreviewResizer
              );
              return undefined; // 非同期処理中
            }
            if (language === "plantuml") {
              const requestId = `inline-${Date.now()}-${previewIdCounter++}`;
              renderPlantUmlPreview(content, requestId, applyPreview);
              return undefined; // 非同期処理中
            }
            return null; // その他の言語はプレビューなし
          },
          previewOnlyByDefault: true,
        },
        [Crepe.Feature.ImageBlock]: {
          ...editorLocale[Crepe.Feature.ImageBlock],
          onUpload: createUploadImage(),
        },
      },
    });

    // 変更は、編集が止まってからMarkdownにして通知する
    let outputTimer: ReturnType<typeof setTimeout> | undefined;
    const notifyOutput = () => {
      clearTimeout(outputTimer);
      if (outputTimer === undefined) {
        return;
      }
      outputTimer = undefined;
      const body = normalizeLineEndings(crepe.getMarkdown());
      if (body === lastOutputRef.current) {
        return;
      }
      lastOutputRef.current = body;
      lastKnownBodyRef.current = body;
      onChange(joinFrontmatter(frontmatterRef.current, body));
    };
    notifyOutputRef.current = notifyOutput;
    const docChangePlugin = createDocChangePlugin(() => {
      if (crepeRef.current !== crepe) {
        // 初期化中か破棄後（ユーザーの編集ではない）
        return;
      }
      clearTimeout(outputTimer);
      outputTimer = setTimeout(notifyOutput, OUTPUT_DEBOUNCE_MS);
    });
    let unregisterCollector: (() => void) | undefined;
    let unregisterCommitter: (() => void) | undefined;

    const initializeEditor = async () => {
      configureSerialization(crepe.editor, initialSplit.body);
      crepe.editor.use(tableCellClickPlugin).use(selectionSyncPlugin).use(docChangePlugin);
      configureHtml(crepe.editor, () => baseUriRef.current);
      // 編集の履歴はVS Codeの文書に一本化する（両方が処理すると二重に戻る）
      await crepe.editor.remove(history);

      await crepe.create();
      if (isMounted) {
        crepeRef.current = crepe;
        isEditorReadyRef.current = true;
        // 初期化後にreadonlyを適用
        crepe.setReadonly(readonlyRef.current);
        // 初期化中に値が変わっていた場合は、最新の値へ置き換える（初期化中は値の変更が反映されないため）
        const latestValue = normalizeLineEndings(valueRef.current);
        if (latestValue !== initialValue) {
          const latest = splitForEditor(latestValue);
          replaceFrontmatter(latest.prefix);
          if (latest.body !== initialSplit.body) {
            crepe.editor.action((ctx) => {
              expectDocument(ctx, latest.body);
            });
            crepe.editor.action(replaceAll(latest.body, true));
          }
          lastKnownBodyRef.current = latest.body;
        }
        if (caretRef.current !== null) {
          crepe.editor.action(restoreCaret(caretRef.current));
        }
        lastOutputRef.current = normalizeLineEndings(crepe.getMarkdown());
        unregisterCollector = registerEditorOutputCollector(notifyOutput);
        unregisterCommitter = registerPendingInputCommitter(() =>
          crepe.editor.action(syncHtmlDraft)
        );
        // 初期コンテンツのシリアライズ結果（ラウンドトリップ後のMarkdown）を、フロントマターを付けて通知
        onContentLoadedRef.current?.(
          joinFrontmatter(frontmatterRef.current, lastOutputRef.current)
        );
        setIsLoaded(true);
      }
    };

    const initPromise = initializeEditor();

    return () => {
      // 作り直し・破棄の前に、通知が間に合っていない最新の編集内容を取り込む（編集を失わないため）
      if (isEditorReadyRef.current) {
        try {
          crepe.editor.action(takeHtmlDraft);
          notifyOutput();
          caretRef.current = crepe.editor.action(readCaret);
        } catch {
          // エディタが既に破棄されている場合は取り込めない
        }
      }
      clearTimeout(outputTimer);
      unregisterCollector?.();
      unregisterCommitter?.();
      ganttPreviewResizer.dispose();
      isMounted = false;
      isEditorReadyRef.current = false;
      crepeRef.current = null;
      const destroyEditor = async () => {
        // 初期化完了を待ってからdestroyする（初期化中のアンマウント対策）
        await initPromise.catch(() => {});
        try {
          await crepe.destroy();
        } catch {
          // エディタコンテキストが既にクリーンアップ済みの場合を許容
        }
      };
      destroyEditor().catch(console.error);
    };
  }, [onChange, createUploadImage, theme, caretRef, replaceFrontmatter]);

  // 外部からの値変更時にエディタを更新
  useLayoutEffect(() => {
    // エディタが準備できていない場合はスキップ
    if (!isEditorReadyRef.current || !crepeRef.current) {
      return;
    }

    // 内部変更の場合はスキップ（最後に知っている値と同じ場合）
    const normalizedValue = normalizeLineEndings(value);
    if (
      normalizedValue === joinFrontmatter(frontmatterRef.current, lastKnownBodyRef.current ?? "")
    ) {
      return;
    }

    const caret = isHistoryUpdateRef.current ? "follow-change" : "keep";
    isHistoryUpdateRef.current = false;
    try {
      const next = splitForEditor(normalizedValue);
      replaceFrontmatter(next.prefix);
      // フロントマターだけが変わった場合は本文を置き換えない（カーソル位置を保つ）
      if (next.body !== lastKnownBodyRef.current) {
        crepeRef.current.editor.action(applyExternalBody(next.body, caret));
        lastKnownBodyRef.current = next.body;
      }
      // 外部から与えた内容の読み込み完了として、フロントマターを付けたシリアライズ結果（ラウンドトリップ後のMarkdown）を通知
      lastOutputRef.current = normalizeLineEndings(crepeRef.current.getMarkdown());
      onContentLoadedRef.current?.(joinFrontmatter(next.prefix, lastOutputRef.current));
    } catch (error) {
      console.error("Failed to update editor content:", error);
    }
  }, [value, replaceFrontmatter]);

  // readonly状態の変更を監視
  useLayoutEffect(() => {
    if (isEditorReadyRef.current && crepeRef.current) {
      crepeRef.current.setReadonly(readonly);
    }
  }, [readonly]);

  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column" }}>
      {!readonly && (
        <div inert={!isLoaded}>
          <FrontmatterEditor
            ref={frontmatterEditorRef}
            prefix={frontmatter}
            theme={theme}
            canCreate={!startsWithDelimiter(value)}
            onChange={handleFrontmatterChange}
          />
        </div>
      )}
      <div
        ref={divRef}
        data-theme={theme}
        style={{
          width: "100%",
          flex: "1 0 auto",
        }}
      />
      <OutlineSidebar headings={headings} onHeadingClick={handleHeadingClick} theme={theme} />
      {tablePickerAnchor && (
        <TableSizePicker
          anchor={tablePickerAnchor}
          onSelect={(size) => {
            setTablePickerAnchor(null);
            insertTableAtCaret(size);
          }}
          onClose={(focusMoved) => {
            setTablePickerAnchor(null);
            if (!focusMoved) {
              focusEditor();
            }
          }}
        />
      )}
    </div>
  );
};
