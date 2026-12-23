import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MermaidDiagram, renderMermaidDiagram } from "../../utilities/mermaidDiagram";
import { createGanttPreviewResizer } from "./ganttPreviewResizer";

vi.mock("../../utilities/mermaidDiagram", () => ({ renderMermaidDiagram: vi.fn() }));

const render = vi.mocked(renderMermaidDiagram);

function gantt(id: string): MermaidDiagram {
  return { id, svg: `<svg id="${id}"></svg>`, followsWidth: true };
}

describe("createGanttPreviewResizer", () => {
  let root: HTMLElement;
  let resize: (width: number) => Promise<void>;
  let frameWidth: number;
  const disconnect = vi.fn();

  const shownIds = () => [...root.querySelectorAll("svg")].map((svg) => svg.id);
  /** Crepeと同じく、図を枠ごと差し替える */
  const show = (id: string) => {
    root.innerHTML = `<div><svg id="${id}"></svg></div>`;
  };
  const track = async (resizer: ReturnType<typeof createGanttPreviewResizer>, id: string) => {
    resizer.track(gantt(id), { content: id, theme: "light", width: frameWidth });
    await vi.runAllTimersAsync();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    render.mockReset();
    disconnect.mockReset();
    root = document.body.appendChild(document.createElement("div"));
    frameWidth = 800;
    // jsdomはレイアウトを計算しない
    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(() => frameWidth);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: (entries: { contentRect: { width: number } }[]) => void) {
          resize = async (width) => {
            frameWidth = width;
            callback([{ contentRect: { width } }]);
            await vi.runAllTimersAsync();
          };
        }
        observe = vi.fn();
        disconnect = disconnect;
      }
    );
  });

  afterEach(() => {
    root.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("幅が変わると描き直して差し替え、さらに変わればもう一度描き直す", async () => {
    const resizer = createGanttPreviewResizer(root);
    show("a");
    await track(resizer, "a");
    render.mockResolvedValueOnce(gantt("b")).mockResolvedValueOnce(gantt("c"));

    await resize(600);
    expect(shownIds()).toEqual(["b"]);
    await resize(500);
    expect(shownIds()).toEqual(["c"]);
    expect(render.mock.calls.map(([request]) => request.getDisplayWidth())).toEqual([600, 500]);
  });

  it("描き直している間に編集された図は上書きしない", async () => {
    const resizer = createGanttPreviewResizer(root);
    show("a");
    await track(resizer, "a");
    render.mockImplementationOnce(() => {
      show("edited");
      return Promise.resolve(gantt("b"));
    });

    await resize(600);

    expect(shownIds()).toEqual(["edited"]);
  });

  it("編集で置き換わった古い図は描き直さない", async () => {
    const resizer = createGanttPreviewResizer(root);
    show("a");
    await track(resizer, "a");
    show("b");
    await track(resizer, "b");
    render.mockResolvedValue(gantt("c"));

    await resize(600);

    expect(render.mock.calls.map(([request]) => request.code)).toEqual(["b"]);
  });

  it("破棄すると監視を解除し、描き直し中の結果も反映しない", async () => {
    const resizer = createGanttPreviewResizer(root);
    show("a");
    await track(resizer, "a");
    render.mockImplementationOnce(() => {
      resizer.dispose();
      return Promise.resolve(gantt("b"));
    });

    await resize(600);

    expect(shownIds()).toEqual(["a"]);
    expect(disconnect).toHaveBeenCalled();
  });
});
