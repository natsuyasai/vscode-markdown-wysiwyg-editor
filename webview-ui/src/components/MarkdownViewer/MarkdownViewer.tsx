import { Message, PlantUmlResultMessage } from "@message/messageTypeToWebview";
import type { Element, ElementContent } from "hast";
import { FC, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Markdown, { Components, defaultUrlTransform } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import type { ThemeKind } from "../../constants/themeColors";
import { contentWidth, horizontalPadding, observeWidth } from "../../utilities/elementWidth";
import { extractHeadings } from "../../utilities/extractHeadings";
import { isDrivePath } from "../../utilities/linkTarget";
import { markdownViewerSanitizeSchema } from "../../utilities/markdownViewerSanitizeSchema";
import { renderMermaidDiagram } from "../../utilities/mermaidDiagram";
import { parseFrontmatter } from "../../utilities/parseFrontmatter";
import {
  PLANTUML_RESPONSE_TIMEOUT_MS,
  PLANTUML_TIMEOUT_MESSAGE,
  PlantUmlCallbackManager,
} from "../../utilities/plantUmlCallbackManager";
import { remarkHeadingIds } from "../../utilities/remarkHeadingIds";
import { remarkPandocMath } from "../../utilities/remarkPandocMath";
import { sanitizeDiagramSvg } from "../../utilities/sanitizeDiagramSvg";
import { vscode } from "../../utilities/vscode";
import { OutlineSidebar } from "../OutlineSidebar";
import { CodeBlock } from "./CodeBlock";
import { FrontmatterTable } from "./FrontmatterTable";
import { isMathLanguage, MathFormula } from "./MathFormula";
import "./MarkdownViewer.css";

interface MarkdownViewerProps {
  value: string;
  theme: ThemeKind;
  baseUri?: string;
}

// PlantUML結果のコールバック管理
const plantUmlCallbackManager = new PlantUmlCallbackManager<
  (svg: string | null, error?: string) => void
>();

// PlantUML結果を処理する
function handlePlantUmlResult(requestId: string, svg?: string, error?: string): void {
  const callback = plantUmlCallbackManager.resolve(requestId);
  if (callback) {
    callback(svg ?? null, error);
  }
}

/** 図の枠の内側の幅。エラー表示中で枠が隠れていても求められるよう、親要素から計算する */
function diagramDisplayWidth(frame: HTMLElement): number {
  const parent = frame.parentElement;
  return parent ? Math.floor(contentWidth(parent) - horizontalPadding(frame)) : 0;
}

// Mermaidダイアグラムコンポーネント
const MermaidDiagram: FC<{ code: string; theme: ThemeKind }> = ({ code, theme }) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const uniqueId = useId().replace(/:/g, "-");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;

    let drawing: AbortController | null = null;
    // 描いたときの表示幅。まだ描き始めていないか、幅に合わせて描き直す必要がなければnull
    let drawnWidth: number | null = null;

    const draw = async () => {
      drawing?.abort();
      const { signal } = (drawing = new AbortController());
      try {
        const diagram = await renderMermaidDiagram({
          code,
          id: uniqueId,
          theme,
          getDisplayWidth: () => (drawnWidth = diagramDisplayWidth(frame)),
          signal,
        });
        if (!diagram || signal.aborted) return;
        if (!diagram.followsWidth) drawnWidth = null;
        frame.innerHTML = sanitizeDiagramSvg(diagram.svg);
        setError(null);
      } catch (err) {
        if (signal.aborted) return;
        drawnWidth = null;
        frame.innerHTML = "";
        setError((err as Error).message);
      }
    };

    void draw();
    const stopObserving = observeWidth(frame, () => {
      if (drawnWidth !== null && drawnWidth !== diagramDisplayWidth(frame)) {
        void draw();
      }
    });

    return () => {
      drawing?.abort();
      stopObserving();
    };
  }, [code, theme, uniqueId]);

  // エラーのあとにコードが直されたとき同じ枠へ描けるよう、枠は外さずに隠す
  return (
    <>
      {error && <div className="markdown-viewer-error">Mermaidの描画エラー: {error}</div>}
      <div ref={frameRef} className="markdown-viewer-diagram" hidden={error !== null} />
    </>
  );
};

// PlantUMLダイアグラムコンポーネント
const PlantUmlDiagram: FC<{ code: string }> = ({ code }) => {
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef<string | null>(null);

  useEffect(() => {
    const requestId = `plantuml-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    requestIdRef.current = requestId;

    plantUmlCallbackManager.register(
      requestId,
      (svgResult, errorResult) => {
        if (svgResult) {
          setSvg(svgResult);
          setError(null);
        } else {
          setError(errorResult ?? "原因不明のエラー");
          setSvg(null);
        }
      },
      {
        timeoutMs: PLANTUML_RESPONSE_TIMEOUT_MS,
        onTimeout: () => {
          setError(PLANTUML_TIMEOUT_MESSAGE);
          setSvg(null);
        },
      }
    );

    vscode.postMessage({
      type: "renderPlantUml",
      payload: { code, requestId },
    });

    return () => {
      if (requestIdRef.current) {
        plantUmlCallbackManager.unregister(requestIdRef.current);
      }
    };
  }, [code]);

  if (error) {
    return <div className="markdown-viewer-error">PlantUMLの描画エラー: {error}</div>;
  }

  if (!svg) {
    return <div className="markdown-viewer-loading">PlantUMLの図を読み込み中...</div>;
  }

  return (
    <div
      className="markdown-viewer-diagram"
      dangerouslySetInnerHTML={{ __html: sanitizeDiagramSvg(svg) }}
    />
  );
};

/**
 * URLスキームの許可判定を含むカスタムurlTransform
 * デフォルトのurlTransformに加えて、vscode-webview:スキームと、リンクのドライブ文字で始まるパスを許可
 */
function customUrlTransform(url: string, key: string): string {
  if (url.startsWith("vscode-webview:") || (key === "href" && isDrivePath(url))) {
    return url;
  }
  return defaultUrlTransform(url);
}

/**
 * `/…`、`\…`（UNCを含む）、`C:\…` / `C:/…` のような絶対パスか
 * Markdownの解析で、先頭のバックスラッシュは `%5C` にエンコードされて渡ってくる
 */
function isAbsolutePath(src: string): boolean {
  return /^([\\/]|%5C|[A-Za-z]:[\\/])/i.test(src);
}

/** codeのclassから言語名を取り出す。"c++" や "objective-c" の記号を含め、"{1,3}" などの付加情報は除く */
function codeLanguage(node: Element): string {
  const classNames = node.properties.className;
  const joined = Array.isArray(classNames) ? classNames.join(" ") : "";
  return /language-([^\s{:,]+)/.exec(joined)?.[1] ?? "";
}

// hastノードからテキストを再帰的に抽出するヘルパー関数
function hastToText(node: ElementContent): string {
  if (node.type === "text") {
    return node.value;
  }
  if (node.type === "element") {
    return node.children.map(hastToText).join("");
  }
  return "";
}

export const MarkdownViewer: FC<MarkdownViewerProps> = ({ value, theme, baseUri = "" }) => {
  // YAMLフロントマターの分離
  const { frontmatter, content } = useMemo(() => parseFrontmatter(value), [value]);

  // 見出し抽出（フロントマターの"---"がノイズにならないようcontentを使う）
  const headings = useMemo(() => extractHeadings(content), [content]);

  // コンテンツ領域のref
  const contentRef = useRef<HTMLDivElement>(null);

  // スクロールハンドラ
  const handleHeadingClick = useCallback((id: string) => {
    const element = contentRef.current?.querySelector(`#${CSS.escape(id)}`);
    if (element) {
      element.scrollIntoView({ behavior: "smooth" });
    }
  }, []);

  // PlantUML結果のメッセージハンドラ
  const handleExtensionMessage = useCallback((event: MessageEvent<Message>) => {
    const message = event.data;
    if (message.type === "plantUmlResult") {
      const result = message as PlantUmlResultMessage;
      handlePlantUmlResult(result.payload.requestId, result.payload.svg, result.payload.error);
    }
  }, []);

  useEffect(() => {
    window.addEventListener("message", handleExtensionMessage);
    return () => {
      window.removeEventListener("message", handleExtensionMessage);
    };
  }, [handleExtensionMessage]);

  // 画像パスを解決する
  const resolveImagePath = useCallback(
    (src: string): string => {
      if (!src) return src;
      // 外部URL、data URL、vscode-webviewスキーム等はそのまま
      if (
        src.startsWith("http://") ||
        src.startsWith("https://") ||
        src.startsWith("data:") ||
        src.startsWith("vscode-webview:")
      ) {
        return src;
      }
      // 相対パスの場合はbaseUriで解決。絶対パスは拡張機能が表示用URIへ変換する（変換されなかったものは編集モードと同じく触らない）
      if (baseUri && !isAbsolutePath(src)) {
        const normalizedBaseUri = baseUri.endsWith("/") ? baseUri : `${baseUri}/`;
        return `${normalizedBaseUri}${src}`;
      }
      return src;
    },
    [baseUri]
  );

  // カスタムコンポーネント（resolveImagePathとthemeが変わった時のみ再生成）
  const components: Components = useMemo(() => {
    return {
      pre: ({ node, children, ...props }) => {
        const codeNode = node?.children.find(
          (child): child is Element => child.type === "element" && child.tagName === "code"
        );
        if (!codeNode) {
          return <pre {...props}>{children}</pre>;
        }

        const language = codeLanguage(codeNode);
        const codeContent = codeNode.children.map(hastToText).join("").replace(/\n$/, "");

        // 数式
        if (isMathLanguage(language)) {
          return <MathFormula tex={codeContent} display />;
        }

        // Mermaidダイアグラム
        if (language === "mermaid") {
          return <MermaidDiagram code={codeContent} theme={theme} />;
        }

        // PlantUMLダイアグラム
        if (language === "plantuml") {
          return <PlantUmlDiagram code={codeContent} />;
        }

        // 通常のコードブロック（言語セレクタ付き）
        return <CodeBlock code={codeContent} initialLanguage={language} />;
      },
      // preの中のcodeは上で処理するため、ここに来るのはインラインのcodeだけ
      code: ({ node, children, ...props }) => {
        if (node && codeLanguage(node) === "math") {
          return <MathFormula tex={node.children.map(hastToText).join("")} />;
        }
        return <code {...props}>{children}</code>;
      },
      img: ({ src, alt, ...props }) => {
        const resolvedSrc = resolveImagePath(src ?? "");
        return <img src={resolvedSrc} alt={alt ?? ""} {...props} />;
      },
    };
  }, [resolveImagePath, theme]);

  return (
    <div className="markdown-viewer-wrapper">
      <div className="markdown-viewer" data-theme={theme} ref={contentRef}>
        {frontmatter && <FrontmatterTable data={frontmatter} />}
        <Markdown
          remarkPlugins={[remarkGfm, remarkPandocMath, remarkHeadingIds]}
          rehypePlugins={[rehypeRaw, [rehypeSanitize, markdownViewerSanitizeSchema]]}
          components={components}
          urlTransform={customUrlTransform}
        >
          {content}
        </Markdown>
      </div>
      <OutlineSidebar headings={headings} onHeadingClick={handleHeadingClick} theme={theme} />
    </div>
  );
};
