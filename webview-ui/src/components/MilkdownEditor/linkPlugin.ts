import { linkAttr, linkSchema } from "@milkdown/kit/preset/commonmark";
import { isDrivePath } from "../../utilities/linkTarget";

/**
 * リンクのhrefの出力を調整する。
 * Milkdownは許可していないスキームのhrefを空にするため、Windowsのドライブ文字で始まるパスもスキームとみなされて消える。
 * それ以外のスキーム（javascript: など）は、Milkdownの判定のまま無効にする。
 */
export const linkHrefSchema = linkSchema.extendSchema((previous) => (ctx) => {
  const schema = previous(ctx);
  return {
    ...schema,
    toDOM: (mark, inline) => {
      const href = mark.attrs.href as string;
      if (!isDrivePath(href)) {
        return schema.toDOM!(mark, inline);
      }
      return ["a", { ...ctx.get(linkAttr.key)(mark), ...mark.attrs, href }];
    },
  };
});
