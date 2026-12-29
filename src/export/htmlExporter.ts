import * as fs from "fs";
import * as path from "path";
import { Marked, type Tokens } from "marked";
import markedFootnote from "marked-footnote";
import { highlightCodeBlock } from "./codeHighlight";
import { diagramImageTag } from "./diagramImage";
import { stripFrontmatter } from "./frontmatter";
import { createHeadingIdAssigner, prefixHeadingLinks, type HeadingToken } from "./headingIds";
import { maskInlineMath, mathExtensions, renderDisplayMath } from "./mathExtension";
import { embedImagesInHtml, resolveImageDataUri } from "./imageEmbedder";
import { generateHtmlDocument, generateScopedHtmlDocument } from "./htmlTemplate";
import { sanitizeExportHtml } from "./sanitizeExportHtml";

/** 数式として出力するコードブロックの言語（閲覧モードと同じ） */
const MATH_LANGUAGES: ReadonlySet<string> = new Set(["math", "latex"]);

export interface ExportOptions {
  theme: "light" | "dark";
  title?: string;
  embedImages?: boolean;
  customCss?: string;
  scopedCss?: boolean;
  useShadowDom?: boolean;
  mermaidImages?: Map<string, string>;
  plantUmlImages?: Map<string, string>;
}

/**
 * WebViewから送られた図の画像配列を、コード（trim済み）をキーとしたMapへ変換する。
 * imagesが未指定または空配列の場合はundefinedを返す。
 * 同一trimキーが重複した場合は後勝ちで格納する。
 */
function buildDiagramImageMap(
  images?: Array<{ code: string; dataUri: string }>
): Map<string, string> | undefined {
  if (!images || images.length === 0) {
    return undefined;
  }
  const map = new Map<string, string>();
  for (const { code, dataUri } of images) {
    map.set(code.trim(), dataUri);
  }
  return map;
}

export const buildMermaidImageMap = buildDiagramImageMap;
export const buildPlantUmlImageMap = buildDiagramImageMap;

/**
 * infostringの先頭トークン（言語指定）を抽出する。
 * marked既定のコードレンダラと同じ正規表現で先頭の言語トークンを取り出す。
 */
function extractLang(infostring: string | undefined): string {
  return (infostring || "").match(/\S*/)?.[0] ?? "";
}

/**
 * MarkdownをHTMLへ変換する。
 * mermaidImagesが指定されている場合、mermaidのコードブロックのうち
 * ソース（trim済み）がマップのキーと一致するものをimg要素に置換する。
 * plantUmlImagesが指定されている場合も、plantumlのコードブロックを同様にimg要素に置換する。
 * 一致しない図のブロックや、図以外のコードブロックは
 * marked既定のコードブロック出力にフォールバックする。
 * imageBasePathが指定されている場合、Markdownの画像記法のローカル画像をdata URIとして埋め込む。
 * 見出し・脚注・数式は編集画面と同じ解釈で出力し、対応する言語のコードは色分けする。
 * idPrefixは、見出しと脚注のidと、それらを指すページ内リンクに付ける。
 */
export function renderMarkdownToHtml(
  markdown: string,
  mermaidImages?: Map<string, string>,
  imageBasePath?: string,
  plantUmlImages?: Map<string, string>,
  idPrefix = ""
): string {
  const headingIds = createHeadingIdAssigner(idPrefix);
  const instance = new Marked({ gfm: true, breaks: false });
  // 脚注のidは、見出しのidに使えない ":" を含めて、重ならないようにする
  instance.use(markedFootnote({ prefixId: `${idPrefix}fn:`, description: "脚注" }));
  instance.use({
    extensions: mathExtensions,
    hooks: { emStrongMask: maskInlineMath },
    walkTokens(token) {
      if (token.type === "heading") {
        headingIds.assign(token as HeadingToken);
      }
      // コードブロックやインラインコードの中は画像のトークンにならないため、埋め込み対象にならない。
      // 同じ記法が複数あっても、画像のトークンごとに埋め込む
      if (imageBasePath !== undefined && token.type === "image") {
        const image = token as Tokens.Image;
        const dataUri = resolveImageDataUri(image.href, imageBasePath);
        if (dataUri) {
          image.href = dataUri;
        }
      }
    },
    renderer: {
      heading({ tokens, depth, id }: HeadingToken): string {
        const idAttribute = id ? ` id="${id}"` : "";
        return `<h${String(depth)}${idAttribute}>${this.parser.parseInline(tokens)}</h${String(depth)}>\n`;
      },
      listitem(item: Tokens.ListItem): string {
        const classAttribute = item.task ? ' class="task-list-item"' : "";
        return `<li${classAttribute}>${this.parser.parse(item.tokens)}</li>\n`;
      },
      code({ text, lang }: Tokens.Code): string | false {
        const language = extractLang(lang);
        // 閲覧モードと同じく、数式のコードブロックは数式として出力する
        if (MATH_LANGUAGES.has(language.toLowerCase())) {
          return renderDisplayMath(text.replace(/\n$/, ""));
        }
        if (language.toLowerCase() === "mermaid" && mermaidImages) {
          const dataUri = mermaidImages.get(text.trim());
          if (dataUri) {
            return diagramImageTag("mermaid", dataUri);
          }
        }
        if (language.toLowerCase() === "plantuml" && plantUmlImages) {
          const dataUri = plantUmlImages.get(text.trim());
          if (dataUri) {
            return diagramImageTag("plantuml", dataUri);
          }
        }
        return highlightCodeBlock(text, language) ?? false;
      },
    },
  });

  const html = instance.parse(markdown, { async: false });
  return idPrefix ? prefixHeadingLinks(html, headingIds.assignedIds, idPrefix) : html;
}

/**
 * エクスポート用に、フロントマターを除いた本文をHTMLへ変換する。
 * 画像の埋め込みが有効な場合、Markdownの画像記法とHTMLのimgタグのローカル画像をdata URIにする。
 */
function renderExportBody(markdown: string, basePath: string, options: ExportOptions): string {
  const { embedImages = true, mermaidImages, plantUmlImages } = options;
  // ブログ用は、他のページへ埋め込まれるためidに接頭辞を付ける（Shadow DOMはidが分離される）
  const idPrefix = options.scopedCss && !options.useShadowDom ? "mwe-" : "";
  const body = stripFrontmatter(markdown);
  const html = renderMarkdownToHtml(
    body,
    mermaidImages,
    embedImages ? basePath : undefined,
    plantUmlImages,
    idPrefix
  );
  // 文書に書かれたHTMLから、スクリプトを実行するものを取り除く
  return sanitizeExportHtml(embedImages ? embedImagesInHtml(html, basePath) : html);
}

export function exportToHtml(
  markdown: string,
  basePath: string,
  outputPath: string,
  options: ExportOptions
): void {
  const { theme, title } = options;

  const processedHtml = renderExportBody(markdown, basePath, options);

  // Generate the final document title
  const documentTitle = title || path.basename(outputPath, ".html");

  // Generate the complete HTML document
  const fullHtml = options.scopedCss
    ? generateScopedHtmlDocument(
        processedHtml,
        documentTitle,
        theme,
        options.useShadowDom ?? false,
        options.customCss
      )
    : generateHtmlDocument(processedHtml, documentTitle, theme, options.customCss);

  // Write to file
  fs.writeFileSync(outputPath, fullHtml, "utf-8");
}

export function generateHtmlForPdf(
  markdown: string,
  basePath: string,
  options: ExportOptions
): string {
  const { theme, title = "Document" } = options;

  const processedHtml = renderExportBody(markdown, basePath, options);

  // Generate the complete HTML document
  return generateHtmlDocument(processedHtml, title, theme, options.customCss);
}
