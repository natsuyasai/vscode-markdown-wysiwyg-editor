import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MarkdownViewer } from "@/components/MarkdownViewer";

function view(markdown: string): HTMLElement {
  const { container } = render(<MarkdownViewer value={markdown} theme="light" />);
  return container.querySelector<HTMLElement>(".markdown-viewer")!;
}

function annotations(body: HTMLElement): string[] {
  return [...body.querySelectorAll("annotation")].map((a) => a.textContent ?? "");
}

describe("MarkdownViewer の数式", () => {
  afterEach(cleanup);

  it("インライン数式を表示する", () => {
    const body = view("式 $x^2$ です");
    expect(annotations(body)).toEqual(["x^2"]);
    expect(body.querySelector(".katex-display")).toBeNull();
  });

  it.each([
    ["$$", "$$\n\\sum_i x_i\n$$"],
    ["```latex", "```latex\n\\sum_i x_i\n```"],
    ["```LaTeX", "```LaTeX\n\\sum_i x_i\n```"],
    ["```math", "```math\n\\sum_i x_i\n```"],
  ])("%s のブロックをディスプレイ数式にする", (_, markdown) => {
    const body = view(markdown);
    expect(body.querySelector(".katex-display")).not.toBeNull();
    expect(annotations(body)).toEqual(["\\sum_i x_i"]);
    expect(body.querySelector(".markdown-viewer-code-block")).toBeNull();
  });

  it("金額は数式にせず、間の装飾も失わない", () => {
    const body = view("$5 と **太字** で $10");
    expect(body.querySelector(".katex")).toBeNull();
    expect(body.querySelector("strong")?.textContent).toBe("太字");
    expect(body.textContent).toContain("$5 と 太字 で $10");
  });

  it("構文エラーの数式があっても、他の内容を表示する", () => {
    const body = view("$\\frac{$\n\n$$\n\\nosuchcommand{\n$$\n\n本文");
    expect(body.querySelectorAll(".katex-error")).toHaveLength(2);
    expect(body.textContent).toContain("本文");
  });

  it("数式内のHTMLやコマンドは実行可能な要素にしない", () => {
    const body = view(
      "$\\href{javascript:alert(1)}{x}$ $\\text{<img src=x onerror=alert(1)>}$ $\\htmlClass{evil}{x}$"
    );
    expect(body.querySelector("img, a, script, .evil")).toBeNull();
  });

  it("数式を含む見出しのIDが、アウトラインと一致する", () => {
    const { container } = render(
      <MarkdownViewer
        value={"## 面積 $a*b*c$ と $5\n\n## $x_1$\n\n$$\n# 式の中\n$$"}
        theme="light"
      />
    );
    const outline = [...container.querySelectorAll<HTMLElement>("nav li button")].map((item) =>
      item.getAttribute("data-heading-id")
    );
    const body = [...container.querySelectorAll(".markdown-viewer h2")].map((h) => h.id);
    expect(body).toEqual(outline);
    expect(outline).toEqual(["面積-abc-と-5", "x_1"]);
  });
});

describe("MarkdownViewer のコードブロックの言語判定", () => {
  afterEach(cleanup);

  it.each(["c++", "c#", "objective-c"])("%s を判定してハイライトする", (language) => {
    const body = view(`\`\`\`${language}\nint x = 1;\n\`\`\``);
    expect(body.querySelector("select")?.value).toBe(language);
    expect(body.querySelector("pre code.hljs span")).not.toBeNull();
  });

  it("言語名の後ろの付加情報は言語に含めない", () => {
    const body = view("```ts{1,3}\nconst x = 1;\n```");
    expect(body.querySelector("select")?.value).toBe("ts");
  });
});
