import { FC, useMemo } from "react";
import Markdown, { type Components, type Options } from "react-markdown";
import { resolveImagePath } from "../../utilities/resolveImagePath";
import { sanitizeUrl, sanitizingRehypePlugins } from "../../utilities/sanitizeHtml";

interface SanitizedMarkdownProps {
  /** Markdown（生HTMLを含んでよい） */
  children: string;
  /** 文書のディレクトリ。相対パスの画像の解決に使う */
  baseUri?: string;
  remarkPlugins?: Options["remarkPlugins"];
  /** 要素の描画方法の差し替え。描画のたびに要素が作り直されないよう、同じ値を渡し続けること */
  components?: Components;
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
      urlTransform={sanitizeUrl}
    >
      {children}
    </Markdown>
  );
};
