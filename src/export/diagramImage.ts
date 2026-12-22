/** WebViewが図をPNGにするときの拡大率（webview-ui/src/utilities/svgToPng.ts の RASTER_SCALE と同じ） */
const RASTER_SCALE = 2;

const PNG_SIGNATURE = "89504e470d0a1a0a";

/** PNGの先頭から幅までのバイト数（シグネチャ8 + IHDRの長さと種類8 + 幅4） */
const PNG_WIDTH_END = 20;

/** 図の本来の表示幅。PNGとして読めないときは undefined */
function displayWidth(dataUri: string): number | undefined {
  const base64 = dataUri.slice(dataUri.indexOf(",") + 1);
  const header = Buffer.from(base64.slice(0, Math.ceil(PNG_WIDTH_END / 3) * 4), "base64");
  if (header.length < PNG_WIDTH_END || header.toString("hex", 0, 8) !== PNG_SIGNATURE) {
    return undefined;
  }
  const width = Math.round(header.readUInt32BE(PNG_WIDTH_END - 4) / RASTER_SCALE);
  return width > 0 ? width : undefined;
}

/**
 * 図の画像のimg要素。編集画面と同じ大きさで表示し、本文の幅を超えるときは縮める。
 * @param kind 図の種類（"mermaid" または "plantuml"）
 */
export function diagramImageTag(kind: "mermaid" | "plantuml", dataUri: string): string {
  const width = displayWidth(dataUri);
  const widthAttribute = width === undefined ? "" : ` width="${String(width)}"`;
  return `<img src="${dataUri}" alt="${kind} diagram" class="${kind}-diagram"${widthAttribute} style="display:block;max-width:100%;" />\n`;
}
