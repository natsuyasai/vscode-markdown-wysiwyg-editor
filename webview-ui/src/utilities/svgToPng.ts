/** ラスタライズ時のスケール倍率（高DPI対応） */
const RASTER_SCALE = 2;

/** SVGサイズが取得できない場合のフォールバック幅・高さ */
const FALLBACK_SIZE = { width: 800, height: 600 } as const;

/** ルートの<svg>の開始タグ。内側の要素の属性を図の大きさと取り違えないために使う */
const ROOT_TAG_REGEX = /<svg\b[^>]*>/;

/**
 * ルートの<svg>のwidth/height属性（px指定）、無ければviewBox属性からサイズを決定する。
 * どちらも取得できない場合はフォールバック値を返す。
 */
function extractSvgSize(rootTag: string): { width: number; height: number } {
  const widthMatch = /\swidth="([\d.]+)(?:px)?"/.exec(rootTag);
  const heightMatch = /\sheight="([\d.]+)(?:px)?"/.exec(rootTag);
  if (widthMatch && heightMatch) {
    const width = Number.parseFloat(widthMatch[1]);
    const height = Number.parseFloat(heightMatch[1]);
    if (width > 0 && height > 0) {
      return { width, height };
    }
  }

  const viewBoxMatch = /\sviewBox="[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)"/.exec(rootTag);
  if (viewBoxMatch) {
    const width = Number.parseFloat(viewBoxMatch[1]);
    const height = Number.parseFloat(viewBoxMatch[2]);
    if (width > 0 && height > 0) {
      return { width, height };
    }
  }

  return { ...FALLBACK_SIZE };
}

/**
 * ルートの<svg>のwidth/heightを、描画する大きさにする。
 * Mermaidの図はwidth="100%"でheightがなく、そのまま画像として読み込むと大きさが定まらないため。
 */
function withRootSize(svg: string, width: number, height: number): string {
  return svg.replace(ROOT_TAG_REGEX, (rootTag) =>
    rootTag
      .replace(/\s(?:width|height)="[^"]*"/g, "")
      .replace(/^<svg/, `<svg width="${width}" height="${height}"`)
  );
}

/** SVG文字列をdata URI（base64）に変換する */
function svgToDataUri(svg: string): string {
  const base64 = btoa(unescape(encodeURIComponent(svg)));
  return `data:image/svg+xml;base64,${base64}`;
}

/** data URIから`Image`要素を読み込む */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Failed to load SVG image"));
    image.src = src;
  });
}

/**
 * SVG文字列を、2倍スケールのcanvasに描画してPNGのdata URIに変換する。
 * 画像の読み込み失敗やcanvasコンテキスト取得失敗の場合は例外を投げずにnullを返す。
 */
export async function rasterizeSvgToPng(svg: string): Promise<string | null> {
  try {
    const { width, height } = extractSvgSize(ROOT_TAG_REGEX.exec(svg)?.[0] ?? "");
    const image = await loadImage(svgToDataUri(withRootSize(svg, width, height)));

    const canvas = document.createElement("canvas");
    canvas.width = width * RASTER_SCALE;
    canvas.height = height * RASTER_SCALE;

    const context = canvas.getContext("2d");
    if (!context) {
      return null;
    }

    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const dataUri = canvas.toDataURL("image/png");
    // canvasの上限を超える大きさでは、中身のない "data:," が返る
    return dataUri.startsWith("data:image/png") ? dataUri : null;
  } catch {
    return null;
  }
}
