import type { Root } from "hast";
import type { Options } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { unified } from "unified";
import { markdownViewerSanitizeSchema } from "./markdownViewerSanitizeSchema";

/** 生HTMLを要素として読み込み、無害化する。描画の前に必ず通す */
export const sanitizingRehypePlugins: NonNullable<Options["rehypePlugins"]> = [
  rehypeRaw,
  [rehypeSanitize, markdownViewerSanitizeSchema],
];

const sanitizer = unified().use(sanitizingRehypePlugins).freeze();

/** HTMLを、描画されるものと同じ基準で無害化した構文木にする */
export function sanitizeHtml(html: string): Root {
  const tree: Root = { type: "root", children: [{ type: "raw", value: html }] };
  return sanitizer.runSync(tree) as Root;
}
