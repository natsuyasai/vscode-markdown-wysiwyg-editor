import mermaid from "mermaid";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_DISPLAY_WIDTH, renderMermaidDiagram } from "./mermaidDiagram";

vi.mock("mermaid", () => ({ default: { initialize: vi.fn(), render: vi.fn() } }));

const render = vi.mocked(mermaid.render);

/** 一時コンテナの幅で描かれるガントチャート（jsdomでは目盛りの大きさは測れず、すべて0になる） */
function ganttFor(container: Element | undefined, width?: number) {
  const drawn = width ?? parseFloat((container as HTMLElement).style.width);
  return { svg: `<svg viewBox="0 0 ${drawn} 100"></svg>`, diagramType: "gantt" };
}

function parse(svg: string): SVGSVGElement {
  const holder = document.createElement("div");
  holder.innerHTML = svg;
  return holder.querySelector("svg") as SVGSVGElement;
}

function request(code: string, displayWidth = 640) {
  return { code, id: "test", theme: "light" as const, getDisplayWidth: () => displayWidth };
}

describe("renderMermaidDiagram", () => {
  beforeEach(() => {
    render.mockReset();
    render.mockImplementation((_id, _code, container) => Promise.resolve(ganttFor(container)));
  });

  it("ガントチャートを表示幅で描く", async () => {
    const diagram = await renderMermaidDiagram(request("gantt", 640.7));

    expect(parse(diagram?.svg ?? "").style.width).toBe("640px");
    expect(diagram?.followsWidth).toBe(true);
  });

  it("表示幅を取得できないときは既定の幅で描く", async () => {
    const diagram = await renderMermaidDiagram(request("gantt", 0));

    expect(parse(diagram?.svg ?? "").style.width).toBe(`${DEFAULT_DISPLAY_WIDTH}px`);
  });

  it("図の定義で幅が指定されたガントチャートは、その幅のまま表示幅に追従させない", async () => {
    render.mockImplementation((_id, _code, container) =>
      Promise.resolve(ganttFor(container, 1200))
    );

    const diagram = await renderMermaidDiagram(request("gantt"));

    expect(parse(diagram?.svg ?? "").style.width).toBe("1200px");
    expect(diagram?.followsWidth).toBe(false);
  });

  it("ガントチャート以外は原寸の幅を指定し、表示幅に追従させない", async () => {
    render.mockResolvedValue({
      svg: '<svg width="100%" style="max-width: 3416px;" viewBox="-8 -8 3416 65"></svg>',
      diagramType: "flowchart-v2",
    });

    const diagram = await renderMermaidDiagram(request("flowchart LR"));

    const svg = parse(diagram?.svg ?? "");
    expect(svg.style.width).toBe("3416px");
    expect(svg.style.maxWidth).toBe("none");
    expect(diagram?.followsWidth).toBe(false);
  });

  it("前の描画が終わってから次を描き、要求の順に結果を返す", async () => {
    let finishFirst = () => {};
    render.mockImplementationOnce(
      (_id, _code, container) =>
        new Promise((resolve) => {
          finishFirst = () => resolve(ganttFor(container));
        })
    );
    const finished: string[] = [];
    const first = renderMermaidDiagram(request("1")).then(() => finished.push("1"));
    const second = renderMermaidDiagram(request("2")).then(() => finished.push("2"));
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));

    finishFirst();
    await Promise.all([first, second]);

    expect(finished).toEqual(["1", "2"]);
  });

  it("描画のたびに違うidを使う（同じidの表示中の図をmermaidが取り除くため）", async () => {
    const first = await renderMermaidDiagram(request("gantt"));
    const second = await renderMermaidDiagram(request("gantt"));

    expect(first?.id).not.toBe(second?.id);
  });

  it("描画中に中断すると、結果を返さない", async () => {
    const controller = new AbortController();
    render.mockImplementation((_id, _code, container) => {
      controller.abort();
      return Promise.resolve(ganttFor(container));
    });

    const options = { ...request("gantt"), signal: controller.signal };
    expect(await renderMermaidDiagram(options)).toBeNull();
    // 順番が来る前に中断されていれば、描画もしない
    expect(await renderMermaidDiagram(options)).toBeNull();
    expect(render).toHaveBeenCalledTimes(1);
  });

  it("描画に失敗しても一時コンテナを残さず、次の図を描ける", async () => {
    render.mockRejectedValueOnce(new Error("構文エラー"));

    await expect(renderMermaidDiagram(request("壊れた図"))).rejects.toThrow("構文エラー");

    expect(document.body.childElementCount).toBe(0);
    expect(await renderMermaidDiagram(request("gantt"))).not.toBeNull();
  });
});
