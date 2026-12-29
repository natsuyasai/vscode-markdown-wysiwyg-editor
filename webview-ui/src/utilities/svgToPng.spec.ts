import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rasterizeSvgToPng } from "@/utilities/svgToPng";

/** 読み込んだ画像のURLを記録し、すぐに読み込み成功にするImageのモック */
class MockImage {
  static loaded: string[] = [];
  onload: (() => void) | null = null;

  set src(value: string) {
    MockImage.loaded.push(value);
    queueMicrotask(() => this.onload?.());
  }
}

/** 読み込んだSVGのルート要素 */
function loadedRoot(): Element {
  const base64 = MockImage.loaded[0].split(",")[1];
  const svg = new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
  return new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
}

describe("rasterizeSvgToPng", () => {
  let drawImage: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    MockImage.loaded = [];
    vi.stubGlobal("Image", MockImage);
    drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,x");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const drawnSize = () => (drawImage.mock.calls[0] as unknown[]).slice(3);

  // Mermaidの出力の形。内側の要素のwidth/heightを図の大きさにしない
  const mermaidSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" style="max-width: 120px;" ' +
    'viewBox="-8 -8 120 300"><rect width="180" height="49"/><text>図</text></svg>';

  it("ルートのwidthが割合のときは、viewBoxの大きさで描画する", async () => {
    await rasterizeSvgToPng(mermaidSvg);

    expect(drawnSize()).toEqual([240, 600]);
  });

  it("読み込むSVGのルートに、描画する大きさを指定する", async () => {
    await rasterizeSvgToPng(mermaidSvg);

    const root = loadedRoot();
    expect(root.getAttribute("width")).toBe("120");
    expect(root.getAttribute("height")).toBe("300");
    expect(root.querySelector("rect")?.getAttribute("width")).toBe("180");
  });

  it("ルートがpxの大きさを持つときは、その大きさで描画する（PlantUML）", async () => {
    await rasterizeSvgToPng(
      '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" stroke-width="3" ' +
        'height="134px" width="78px" viewBox="0 0 156 268"></svg>'
    );

    expect(drawnSize()).toEqual([156, 268]);
  });

  it("viewBoxがカンマ区切りでも大きさを取得する", async () => {
    await rasterizeSvgToPng('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0,0,40,20"></svg>');

    expect(drawnSize()).toEqual([80, 40]);
  });

  it("大きすぎてPNGにできなかったときは null を返す（壊れた画像を返さない）", async () => {
    // canvasの上限を超えると、toDataURL は中身のない "data:," を返す
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:,");

    expect(await rasterizeSvgToPng(mermaidSvg)).toBeNull();
  });
});
