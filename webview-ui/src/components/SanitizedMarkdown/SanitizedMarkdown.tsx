import { FC, useMemo } from "react";
import Markdown, { type Components, defaultUrlTransform, type Options } from "react-markdown";
import { isDrivePath } from "../../utilities/linkTarget";
import { resolveImagePath } from "../../utilities/resolveImagePath";
import { sanitizingRehypePlugins } from "../../utilities/sanitizeHtml";

interface SanitizedMarkdownProps {
  /** Markdown（生HTMLを含んでよい） */
  children: string;
  /** 文書のディレクトリ。相対パスの画像の解決に使う */
  baseUri?: string;
  remarkPlugins?: Options["remarkPlugins"];
  /** 要素の描画方法の差し替え。描画のたびに要素が作り直されないよう、同じ値を渡し続けること */
  components?: Components;
}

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

/** 生HTMLを無害化し、画像の相対パスを解決して描画する。閲覧モードと編集モードで表示の基準をそろえる */
export const SanitizedMarkdown: FC<SanitizedMarkdownProps> = ({
  children,
  baseUri = "",
  remarkPlugins,
  components,
}) => {
  const mergedComponents: Components = useMemo(
    () => ({
      img: ({ src, alt, ...props }) => (
        <img src={resolveImagePath(src ?? "", baseUri)} alt={alt ?? ""} {...props} />
      ),
      ...components,
    }),
    [baseUri, components]
  );

  return (
    <Markdown
      remarkPlugins={remarkPlugins}
      rehypePlugins={sanitizingRehypePlugins}
      components={mergedComponents}
      urlTransform={customUrlTransform}
    >
      {children}
    </Markdown>
  );
};
