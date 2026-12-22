import type { Ctx } from "@milkdown/kit/ctx";
import { imageBlockSchema } from "@milkdown/kit/component/image-block";

/** 表示の倍率の指定がないときの倍率。ファイルには書かない */
const DEFAULT_RATIO = 1;

export interface ImageAlt {
  alt: string;
  ratio: number;
}

/**
 * altから、代替テキストと表示の倍率を読み取る
 *
 * 倍率は `![代替テキスト|0.50](..)`、代替テキストがなければ `![0.50](..)` と書く。
 * 後者は以前から使っている形式で、`![1.00](..)` も倍率の指定（指定なしと同じ）として読む。
 */
export function parseImageAlt(value: string): ImageAlt {
  const [, alt = "", digits] = /^(?:([\s\S]+)\|)?(\d+\.\d+)$/.exec(value) ?? [];
  const ratio = Number(digits);
  const isRatio = digits !== undefined && ratio > 0 && (alt === "" || ratio !== DEFAULT_RATIO);
  return isRatio ? { alt, ratio } : { alt: value, ratio: DEFAULT_RATIO };
}

export function formatImageAlt({ alt, ratio }: ImageAlt): string {
  const digits = ratio.toFixed(2);
  if (Number(digits) === DEFAULT_RATIO || Number(digits) === 0) {
    return alt;
  }
  return alt === "" ? digits : `${alt}|${digits}`;
}

/** 画像ブロックに、表示の倍率とは別に代替テキストを持たせる */
export function extendImageBlockWithAlt(ctx: Ctx): void {
  ctx.update(imageBlockSchema.key, (previous) => (inner) => {
    const schema = previous(inner);
    return {
      ...schema,
      attrs: { ...schema.attrs, alt: { default: "", validate: "string" } },
      parseDOM: schema.parseDOM?.map((rule) => ({
        ...rule,
        getAttrs: (dom: HTMLElement) => {
          const base = rule.getAttrs?.(dom as HTMLElement & string);
          return base ? { ...base, alt: dom.getAttribute("alt") ?? "" } : (base ?? null);
        },
      })) as typeof schema.parseDOM,
      parseMarkdown: {
        ...schema.parseMarkdown,
        runner: (state, node, type) => {
          state.addNode(type, {
            src: node.url as string,
            caption: (node.title as string | null) ?? "",
            ...parseImageAlt((node.alt as string | null) ?? ""),
          });
        },
      },
      toMarkdown: {
        ...schema.toMarkdown,
        runner: (state, node) => {
          const { src, caption, alt, ratio } = node.attrs as {
            src: string;
            caption: string;
          } & ImageAlt;
          state.openNode("paragraph");
          state.addNode("image", undefined, undefined, {
            title: caption,
            url: src,
            alt: formatImageAlt({ alt, ratio: Number(ratio) }),
          });
          state.closeNode();
        },
      },
    };
  });
}
