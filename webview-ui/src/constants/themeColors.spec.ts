import mermaid from "mermaid";
import { describe, expect, it } from "vitest";
import { initializeMermaid } from "@/utilities/mermaidInitializer";

/** ビューアーと編集画面のダークの背景色 */
const DARK_BACKGROUNDS = ["#121212", "#1e1e1e"];
const TEXT_CONTRAST = 4.5;
const SCALE_COUNT = 12;

type Rgb = [number, number, number];

function toRgb(hex: string): Rgb {
  const matched = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex);
  if (!matched) throw new Error(`#rrggbb形式ではない色: ${hex}`);
  return [matched[1], matched[2], matched[3]].map((v) => Number.parseInt(v, 16)) as Rgb;
}

function toLinear(rgb: Rgb): Rgb {
  return rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
}

function contrast(a: Rgb, b: Rgb): number {
  const [dark, light] = [a, b]
    .map((color) => {
      const [r, g, bl] = toLinear(color);
      return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    })
    .sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

/** OKLabでの色の差。明るさの比だけでは、色相の違いで見分けられるかを測れないため */
function difference(a: Rgb, b: Rgb): number {
  const [labA, labB] = [a, b].map((color) => {
    const [r, g, bl] = toLinear(color);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459945 * bl);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  });
  return Math.hypot(...labA.map((v, i) => v - labB[i]));
}

/** HSLの明度を10上げる。カンバンの列の塗りはこの色になる */
function lighten10(rgb: Rgb): Rgb {
  const max = Math.max(...rgb) / 255;
  const min = Math.min(...rgb) / 255;
  const lightness = (max + min) / 2;
  const next = lightness + 0.1;
  const scale = (1 - Math.abs(2 * next - 1)) / (1 - Math.abs(2 * lightness - 1));
  return rgb.map((v) => ((v / 255 - lightness) * scale + next) * 255) as Rgb;
}

function darkVariable(name: string): string {
  initializeMermaid("dark");
  const variables = mermaid.mermaidAPI.getConfig().themeVariables as Record<string, string>;
  return variables[name];
}

const scale = Array.from({ length: SCALE_COUNT }, (_, i) => toRgb(darkVariable(`cScale${i}`)));

describe("ダークテーマの系列の色", () => {
  it.each(scale.map((color, i) => ({ i, color })))("cScale$iは背景と見分けられる", ({ color }) => {
    for (const background of DARK_BACKGROUNDS) {
      expect(contrast(color, toRgb(background))).toBeGreaterThanOrEqual(1.5);
    }
  });

  it.each(scale.map((color, i) => ({ i, color })))("cScale$iの上の文字が読める", ({ i, color }) => {
    const text = toRgb(darkVariable(`cScaleLabel${i}`));
    expect(contrast(color, text)).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    // カンバンの列
    expect(contrast(lighten10(color), text)).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    // タイムラインの出来事はbrightness(120%)で描かれる
    const brightened = color.map((v) => Math.min(255, v * 1.2)) as Rgb;
    expect(contrast(brightened, text)).toBeGreaterThanOrEqual(TEXT_CONTRAST);
  });

  it.each(scale.map((color, i) => ({ i, color })))(
    "cScale$iは次の色と見分けられる",
    ({ i, color }) => {
      expect(difference(color, scale[(i + 1) % SCALE_COUNT])).toBeGreaterThanOrEqual(0.1);
    }
  );

  it("11色で一巡するマインドマップの継ぎ目でも見分けられる", () => {
    expect(difference(scale[SCALE_COUNT - 1], scale[1])).toBeGreaterThanOrEqual(0.06);
  });

  it("円グラフの12個目は、使われていない系列の最初の色にする", () => {
    expect(toRgb(darkVariable("pie12"))).toEqual(scale[0]);
  });

  it("円グラフは凡例と同じ色の不透明な扇形で描かれ、割合の文字が読める", () => {
    expect(darkVariable("pieOpacity")).toBe("1");
    const text = toRgb(darkVariable("pieSectionTextColor"));
    scale.forEach((color, i) => {
      expect(toRgb(darkVariable(`pie${i}`))).toEqual(color);
      expect(contrast(color, text)).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    });
  });
});

describe("ダークテーマのgitGraphの色", () => {
  it.each([1, 2, 3, 4, 5, 6, 7])("git%iは背景と見分けられ、ブランチ名が読める", (i) => {
    const color = toRgb(darkVariable(`git${i}`));
    for (const background of DARK_BACKGROUNDS) {
      expect(contrast(color, toRgb(background))).toBeGreaterThanOrEqual(2.4);
    }
    expect(contrast(color, toRgb(darkVariable(`gitBranchLabel${i}`)))).toBeGreaterThanOrEqual(
      TEXT_CONTRAST
    );
  });
});
