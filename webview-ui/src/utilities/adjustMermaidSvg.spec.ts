import { describe, expect, it } from "vitest";
import { adjustMermaidSvg } from "@/utilities/adjustMermaidSvg";
import { sanitizeDiagramSvg } from "@/utilities/sanitizeDiagramSvg";

const ROOT_ATTRIBUTES =
  'width="100%" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" style="max-width: 600px;" viewBox="0 -70 600 400"';

function svgOf(type: string, body: string): string {
  return `<svg id="m" ${ROOT_ATTRIBUTES} role="graphics-document document" aria-roledescription="${type}">${body}</svg>`;
}

/** エクスポートでは画像として読み込まれるため、XMLとして解釈できることも確かめる */
function parse(svg: string): Element {
  const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  expect(root.querySelector("parsererror")).toBeNull();
  expect(root.localName).toBe("svg");
  return root;
}

const flowchart = svgOf(
  "flowchart-v2",
  '<g class="node"><rect fill="#eaeaea" stroke="#666"></rect><rect fill="#EAEAEA"></rect></g>'
);

const sankey = svgOf(
  "sankey",
  "<style>#m .link{fill:none;stroke-opacity:0.5;mix-blend-mode:multiply;}</style>" +
    '<g class="links"><g class="link" style="mix-blend-mode: multiply;"><path d="M0,0"></path></g></g>'
);

const c4 = svgOf(
  "c4",
  '<g><g class="node c4-shape"><rect style="fill:#444444 !important"></rect></g></g>' +
    '<g id="boundary"><rect fill="none" stroke="#444444"></rect><text fill="#444444">境界</text></g>' +
    '<g id="filled"><rect fill="#eeeeee" stroke="#444444"></rect><text fill="#444444">塗った境界</text></g>' +
    '<g id="gray"><rect fill="#444444" stroke="red"></rect></g>' +
    '<defs><marker id="arrow"><path d="M 0 0 z"></path></marker>' +
    '<marker id="cross"><path fill="black" stroke="#000000" d="M9,2"></path><path fill="none" stroke="#000000" d="M0,1"></path></marker></defs>' +
    '<g id="rels"><line stroke="#444444" style="fill: none;"></line><text fill="#444444">使う</text>' +
    '<path fill="none" stroke="orange"></path><text fill="red">呼ぶ</text></g>'
);

const stateNode = (label: string, className = "node  statediagram-state") =>
  `<g class="${className}" transform="translate(10, 20)"><rect class="basic label-container" x="-68" width="136"></rect>${label}</g>`;
const plainLabel =
  '<g class="label" style="" transform="translate(-60, -18.3)"><rect></rect><g><rect class="background"></rect>' +
  '<text y="-10.1" style=""><tspan x="0">一行目</tspan><tspan x="0">a &amp; b</tspan></text></g></g>';
const titledLabel =
  '<g class="label" transform="translate(-60, -33)"><g><text transform="translate( 36, 0)">見出し</text></g>' +
  '<g><text transform="translate( 0, 28)">補足</text></g></g>';

describe("adjustMermaidSvg", () => {
  describe("変更しない図", () => {
    it.each([
      ["ライトのフローチャート", flowchart, "light"],
      ["ライトのサンキー図", sankey, "light"],
      ["ライトのC4図", c4, "light"],
      ["置換対象のないダークの図", svgOf("pie", "<g><br></g>"), "dark"],
      ["中央寄せの要らない状態遷移図", svgOf("stateDiagram", stateNode(titledLabel)), "light"],
      [
        "SVGとして解釈できない文字列",
        svgOf("stateDiagram", `${stateNode(plainLabel)}<br>`),
        "light",
      ],
    ] as const)("%sは入力をそのまま返す", (_, svg, theme) => {
      expect(adjustMermaidSvg(svg, theme)).toBe(svg);
    });
  });

  it("ダークでは明るい塗りと線をテーマの色に置き換える", () => {
    const [first, second] = parse(adjustMermaidSvg(flowchart, "dark")).querySelectorAll("rect");
    expect(first.getAttribute("fill")).toBe("#3d3d3d");
    expect(first.getAttribute("stroke")).toBe("#6a6a6a");
    expect(second.getAttribute("fill")).toBe("#3d3d3d");
  });

  it("ダークのサンキー図の帯は、背景に溶けない重ね方にする", () => {
    const root = parse(adjustMermaidSvg(sankey, "dark"));
    expect(root.querySelector("g.link")?.getAttribute("style")).toBe("mix-blend-mode:screen;");
    expect(root.querySelector("style")?.textContent).toContain("mix-blend-mode:screen;");
  });

  describe("ダークのC4図", () => {
    const root = parse(adjustMermaidSvg(c4, "dark"));
    const attribute = (selector: string, name: string) =>
      root.querySelector(selector)?.getAttribute(name);

    it("既定色の線と文字をテーマの色にする", () => {
      expect(attribute("#boundary rect", "stroke")).toBe("#a0a0a0");
      expect(attribute("#boundary text", "fill")).toBe("#e0e0e0");
      expect(attribute("#rels line", "stroke")).toBe("#a0a0a0");
      expect(attribute("#rels text", "fill")).toBe("#e0e0e0");
    });

    it("矢印を線の色にし、塗りのない部分は塗らない", () => {
      expect(attribute("#arrow path", "fill")).toBe("#a0a0a0");
      expect(attribute("#arrow path", "stroke")).toBeNull();
      expect(attribute("#cross path", "fill")).toBe("#a0a0a0");
      expect(attribute("#cross path", "stroke")).toBe("#a0a0a0");
      expect(attribute("#cross path:last-child", "fill")).toBe("none");
    });

    it("利用者が指定した色は変えない", () => {
      expect(attribute("#rels path", "stroke")).toBe("orange");
      expect(attribute("#rels text:last-child", "fill")).toBe("red");
      expect(attribute("#gray rect", "fill")).toBe("#444444");
      expect(attribute(".c4-shape rect", "style")).toBe("fill:#444444 !important");
    });

    it("利用者が塗った境界の上の文字は、元の濃い色のままにする", () => {
      expect(attribute("#filled rect", "fill")).toBe("#eeeeee");
      expect(attribute("#filled text", "fill")).toBe("#444444");
    });
  });

  describe("状態遷移図", () => {
    it.each(["light", "dark"] as const)("%sで状態名を枠の中央に揃える", (theme) => {
      const root = parse(adjustMermaidSvg(svgOf("stateDiagram", stateNode(plainLabel)), theme));
      expect(root.querySelector(".label")?.getAttribute("transform")).toBe("translate(0, -18.3)");
      expect(root.querySelector("text")?.getAttribute("text-anchor")).toBe("middle");
      expect(root.querySelector(".node")?.getAttribute("transform")).toBe("translate(10, 20)");
      expect([...root.querySelectorAll("tspan")].map((e) => e.textContent)).toEqual([
        "一行目",
        "a & b",
      ]);
    });

    it("手書き風の状態も中央に揃える", () => {
      const svg = svgOf("stateDiagram", stateNode(plainLabel, "rough-node  statediagram-state"));
      expect(
        parse(adjustMermaidSvg(svg, "light")).querySelector("text")?.getAttribute("text-anchor")
      ).toBe("middle");
    });

    it("見出しと補足に分かれた状態とノートは動かさない", () => {
      const others = stateNode(titledLabel) + stateNode(plainLabel, "node statediagram-note");
      const root = parse(
        adjustMermaidSvg(svgOf("stateDiagram", stateNode(plainLabel) + others), "light")
      );
      const transforms = [...root.querySelectorAll(".label")].map((e) =>
        e.getAttribute("transform")
      );
      expect(transforms).toEqual([
        "translate(0, -18.3)",
        "translate(-60, -33)",
        "translate(-60, -18.3)",
      ]);
      expect(root.querySelectorAll("[text-anchor]")).toHaveLength(1);
    });

    it("ノーブレークスペースを含む図も加工できる", () => {
      const svg = svgOf("stateDiagram", stateNode(plainLabel.replace("一行目", "一&nbsp;行")));
      const root = parse(adjustMermaidSvg(svg, "light"));
      expect(root.querySelector("tspan")?.textContent).toBe("一\u00a0行");
      expect(root.querySelector("text")?.getAttribute("text-anchor")).toBe("middle");
    });

    it("HTMLのラベルを含んでも、無害化したあとに内容が残る", () => {
      const html =
        '<foreignObject width="80" height="20"><div xmlns="http://www.w3.org/1999/xhtml"><span>一<br />二</span><span></span><b>三</b></div></foreignObject>';
      const adjusted = adjustMermaidSvg(
        svgOf("stateDiagram", stateNode(plainLabel) + html),
        "light"
      );
      parse(adjusted);
      const container = document.createElement("div");
      container.innerHTML = sanitizeDiagramSvg(adjusted);
      expect(container.querySelector("foreignObject div")?.innerHTML).toBe(
        "<span>一<br>二</span><span></span><b>三</b>"
      );
    });
  });

  describe("ガントチャート", () => {
    const task = (id: string, textX: number, className: string) =>
      `<rect id="m-${id}" x="100" width="60" class="task task0"></rect>` +
      `<text id="m-${id}-text" x="${textX}" class="${className}">${id}</text>`;
    const classOf = (root: Element, id: string) =>
      root.querySelector(`[id="m-${id}-text"]`)?.getAttribute("class");

    it.each(["light", "dark"] as const)(
      "%sで、枠の外に置かれた作業名を、枠の外用の色と揃え方にする",
      (theme) => {
        const svg = svgOf(
          "gantt",
          task("right", 165, "taskText taskText0  critText0 width-77") +
            task("left", 95, "clickable taskText taskText3  width-77")
        );
        const root = parse(adjustMermaidSvg(svg, theme));
        expect(classOf(root, "right")).toBe(
          "taskTextOutsideRight taskTextOutside0 critText0 width-77"
        );
        expect(classOf(root, "left")).toBe(
          "clickable taskTextOutsideLeft taskTextOutside3 width-77"
        );
      }
    );

    it("枠の中の作業名と、はじめから枠の外用の作業名、縦線の名前は変えない", () => {
      const svg = svgOf(
        "gantt",
        task("inside", 130, "taskText taskText0  width-22") +
          task("outside", 165, "taskTextOutsideRight taskTextOutside0  width-132") +
          task("vert", 165, "taskText taskText0  vertText width-22")
      );
      expect(adjustMermaidSvg(svg, "light")).toBe(svg);
    });
  });

  it.each([
    ["サンキー図", sankey],
    ["C4図", c4],
    ["状態遷移図", svgOf("stateDiagram", stateNode(plainLabel))],
  ])("%sを加工しても、大きさを決める属性を保つ", (_, svg) => {
    const root = parse(adjustMermaidSvg(svg, "dark"));
    expect(root.getAttribute("width")).toBe("100%");
    expect(root.getAttribute("viewBox")).toBe("0 -70 600 400");
    expect(root.getAttribute("style")).toBe("max-width: 600px;");
  });
});
