import type { Options } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { markdownViewerSanitizeSchema } from "./markdownViewerSanitizeSchema";

/** 生HTMLを要素として読み込み、無害化する。描画の前に必ず通す */
export const sanitizingRehypePlugins: NonNullable<Options["rehypePlugins"]> = [
  rehypeRaw,
  [rehypeSanitize, markdownViewerSanitizeSchema],
];
