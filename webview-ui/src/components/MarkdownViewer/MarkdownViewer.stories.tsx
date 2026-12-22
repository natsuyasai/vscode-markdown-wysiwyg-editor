import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within, waitFor, userEvent } from "storybook/test";
import { MarkdownViewer } from "@/components/MarkdownViewer";

const meta: Meta<typeof MarkdownViewer> = {
  title: "Components/MarkdownViewer",
  component: MarkdownViewer,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <div style={{ height: "100vh", width: "100vw" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof MarkdownViewer>;

// HTMLタグを含むMarkdown
const htmlMarkdown = `# HTMLタグのテスト

## インラインHTML

これは<strong>太字</strong>のテキストです。

これは<em>イタリック</em>のテキストです。

これは<u>下線</u>のテキストです。

これは<s>取り消し線</s>のテキストです。

## ブロックHTML

<div style="background-color: #f0f0f0; padding: 10px; border-radius: 5px;">
これはdivブロックの中のテキストです。
</div>

<p style="text-align: center;">中央揃えの段落</p>

## 折りたたみ要素

<details>
<summary>クリックで展開</summary>
これは折りたたまれたコンテンツです。
</details>

## 水平線

<hr>

上と下のセクション

## コメント
<!-- これはコメントです -->
`;

// Mermaidコードブロックを含むMarkdown
const mermaidMarkdown = `# Mermaid Diagram Test

This is a test document with a Mermaid diagram.

\`\`\`mermaid
graph TD;
    A-->B;
    A-->C;
    B-->D;
    C-->D;
\`\`\`

## Another Section

Some text after the diagram.
`;

// PlantUMLコードブロックを含むMarkdown
const plantUmlMarkdown = `# PlantUML Diagram Test

This is a test document with a PlantUML diagram.

\`\`\`plantuml
@startuml
Alice -> Bob: Hello
Bob --> Alice: Hi!
@enduml
\`\`\`

## Another Section

Some text after the diagram.
`;

// 総合的なMarkdownサンプル
const comprehensiveMarkdown = `# Markdown総合サンプル (閲覧モード)

このドキュメントはMarkdownの主要な機能を閲覧モードで表示しています。

## 見出しとテキスト

### サブセクション

通常の段落テキストです。**太字**、*イタリック*、~~取り消し線~~を含みます。

## リスト

- 項目1
- 項目2
  - ネストした項目
- 項目3

1. 番号付き項目1
2. 番号付き項目2

## コードと引用

インラインコード: \`const x = 42;\`

\`\`\`javascript
// コードブロック
function hello() {
  return "world";
}
\`\`\`

> 引用文はこのように表示されます。

## テーブル

| 列1 | 列2 | 列3 |
|-----|-----|-----|
| A | B | C |
| 1 | 2 | 3 |

## タスクリスト

- [x] 完了タスク
- [ ] 未完了タスク

---

*以上がMarkdownの主要機能です。*
`;

// YAMLフロントマターを含むMarkdown（SKILLファイル風）
const frontmatterMarkdown = `---
name: code-review
description: コード変更をレビューし、改善提案を行うスキル
allowed-tools:
  - Read
  - Grep
  - Bash
version: 1.2
---

# コードレビュー

このドキュメントはフロントマター付きのMarkdownサンプルです。

## 使い方

以下の手順でレビューを実施します。

1. 差分を確認する
2. 問題点を洗い出す
`;

// MarkdownViewerラッパー
function MarkdownViewerWrapper({ value, theme }: { value: string; theme: "light" | "dark" }) {
  return (
    <div
      data-theme={theme}
      style={{ height: "100%", background: theme === "dark" ? "#1a1a1a" : "#ffffff" }}
    >
      <MarkdownViewer value={value} theme={theme} />
    </div>
  );
}

export const HtmlTagsLight: Story = {
  render: () => <MarkdownViewerWrapper value={htmlMarkdown} theme="light" />,
  name: "HTMLタグ描画 - Light",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // 見出しが描画されていることを確認（getByRoleでh1要素を明示的に指定）
    await waitFor(async () => {
      await expect(
        canvas.getByRole("heading", { name: "HTMLタグのテスト", level: 1 })
      ).toBeInTheDocument();
    });

    // strong要素（太字）がレンダリングされていることを確認
    const boldText = canvas.getByText("太字");
    await expect(boldText.tagName.toLowerCase()).toBe("strong");

    // em要素（イタリック）がレンダリングされていることを確認
    const italicText = canvas.getByText("イタリック");
    await expect(italicText.tagName.toLowerCase()).toBe("em");

    // 折りたたみ要素（details/summary）が存在することを確認
    await expect(canvas.getByText("クリックで展開")).toBeInTheDocument();

    // ブロック内のテキストが表示されていることを確認
    await expect(canvas.getByText("これはdivブロックの中のテキストです。")).toBeInTheDocument();
    await expect(canvas.getByText("中央揃えの段落")).toBeInTheDocument();
  },
};

export const HtmlTagsDark: Story = {
  render: () => <MarkdownViewerWrapper value={htmlMarkdown} theme="dark" />,
  name: "HTMLタグ描画 - Dark",
};

export const MermaidLight: Story = {
  render: () => <MarkdownViewerWrapper value={mermaidMarkdown} theme="light" />,
  name: "Mermaid - Light Theme",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // 見出しが描画されていることを確認（getByRoleでh1要素を明示的に指定）
    await waitFor(async () => {
      await expect(
        canvas.getByRole("heading", { name: "Mermaid Diagram Test", level: 1 })
      ).toBeInTheDocument();
    });

    // ダイアグラム以外のテキストが存在することを確認
    await expect(
      canvas.getByText("This is a test document with a Mermaid diagram.")
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("heading", { name: "Another Section", level: 2 })
    ).toBeInTheDocument();
    await expect(canvas.getByText("Some text after the diagram.")).toBeInTheDocument();

    // MermaidのSVGが非同期でレンダリングされることを確認
    await waitFor(
      async () => {
        const svgElements = canvasElement.querySelectorAll("svg");
        await expect(svgElements.length).toBeGreaterThan(0);
      },
      { timeout: 5000 }
    );
  },
};

export const MermaidDark: Story = {
  render: () => <MarkdownViewerWrapper value={mermaidMarkdown} theme="dark" />,
  name: "Mermaid - Dark Theme",
};

export const PlantUmlLight: Story = {
  render: () => <MarkdownViewerWrapper value={plantUmlMarkdown} theme="light" />,
  name: "PlantUML - Light Theme",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // 見出しとテキストが描画されていることを確認（getByRoleでheading要素を明示的に指定）
    await waitFor(async () => {
      await expect(
        canvas.getByRole("heading", { name: "PlantUML Diagram Test", level: 1 })
      ).toBeInTheDocument();
    });

    await expect(
      canvas.getByRole("heading", { name: "Another Section", level: 2 })
    ).toBeInTheDocument();
    await expect(canvas.getByText("Some text after the diagram.")).toBeInTheDocument();
  },
};

export const PlantUmlDark: Story = {
  render: () => <MarkdownViewerWrapper value={plantUmlMarkdown} theme="dark" />,
  name: "PlantUML - Dark Theme",
};

export const ComprehensiveLight: Story = {
  render: () => <MarkdownViewerWrapper value={comprehensiveMarkdown} theme="light" />,
  name: "総合サンプル - Light",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // 見出しが描画されていることを確認（getByRoleでheading要素を明示的に指定）
    await waitFor(async () => {
      await expect(
        canvas.getByRole("heading", { name: "Markdown総合サンプル (閲覧モード)", level: 1 })
      ).toBeInTheDocument();
    });

    // H2見出しの確認（getByRoleでheading要素を明示的に指定）
    await expect(
      canvas.getByRole("heading", { name: "見出しとテキスト", level: 2 })
    ).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "リスト", level: 2 })).toBeInTheDocument();
    await expect(
      canvas.getByRole("heading", { name: "コードと引用", level: 2 })
    ).toBeInTheDocument();

    // H3見出しの確認（getByRoleでheading要素を明示的に指定）
    await expect(
      canvas.getByRole("heading", { name: "サブセクション", level: 3 })
    ).toBeInTheDocument();

    // テキスト装飾の確認
    const boldText = canvas.getByText("太字");
    await expect(boldText.tagName.toLowerCase()).toBe("strong");

    const italicText = canvas.getByText("イタリック");
    await expect(italicText.tagName.toLowerCase()).toBe("em");

    // リスト項目の確認
    await expect(canvas.getByText("項目1")).toBeInTheDocument();
    await expect(canvas.getByText("項目2")).toBeInTheDocument();
    await expect(canvas.getByText("ネストした項目")).toBeInTheDocument();

    // 引用の確認
    const blockquote = canvasElement.querySelector("blockquote");
    await expect(blockquote).not.toBeNull();

    // テーブルの確認
    const table = canvasElement.querySelector("table");
    await expect(table).not.toBeNull();

    // インラインコードの確認
    await expect(canvas.getByText("const x = 42;")).toBeInTheDocument();
  },
};

export const ComprehensiveDark: Story = {
  render: () => <MarkdownViewerWrapper value={comprehensiveMarkdown} theme="dark" />,
  name: "総合サンプル - Dark",
};

const syntaxHighlightMarkdown = `# シンタックスハイライト

## TypeScript

\`\`\`typescript
interface User {
  id: number;
  name: string;
}

async function fetchUser(id: number): Promise<User> {
  // APIからユーザー情報を取得
  const response = await fetch(\`/api/users/\${id}\`);
  return response.json();
}
\`\`\`

## Python

\`\`\`python
def fibonacci(n: int) -> list[int]:
    # フィボナッチ数列を生成
    sequence = [0, 1]
    for i in range(2, n):
        sequence.append(sequence[-1] + sequence[-2])
    return sequence
\`\`\`

## 言語未指定

\`\`\`
plain text - no highlight
\`\`\`
`;

export const SyntaxHighlightLight: Story = {
  render: () => <MarkdownViewerWrapper value={syntaxHighlightMarkdown} theme="light" />,
  name: "シンタックスハイライト - Light",
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector(".hljs-keyword")).toBeInTheDocument();
  },
};

export const SyntaxHighlightDark: Story = {
  render: () => <MarkdownViewerWrapper value={syntaxHighlightMarkdown} theme="dark" />,
  name: "シンタックスハイライト - Dark",
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector(".hljs-keyword")).toBeInTheDocument();
  },
};

const codeLanguageSwitchMarkdown = `# コード言語切替

## 言語未指定のコードブロック

\`\`\`
const value: number = 42;
\`\`\`

## TypeScript指定のコードブロック

\`\`\`typescript
interface User {
  id: number;
  name: string;
}
\`\`\`
`;

export const CodeLanguageSwitchLight: Story = {
  render: () => <MarkdownViewerWrapper value={codeLanguageSwitchMarkdown} theme="light" />,
  name: "コード言語切替 - Light",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // コードブロック毎に言語セレクタが描画されることを確認
    await waitFor(async () => {
      await expect(canvas.getAllByRole("combobox", { name: "コード言語" })).toHaveLength(2);
    });

    const selects = canvas.getAllByRole("combobox", { name: "コード言語" });

    // 初期値の確認（言語未指定はplaintext、言語指定はフェンス言語）
    await expect(selects[0]).toHaveValue("plaintext");
    await expect(selects[1]).toHaveValue("typescript");

    // 言語未指定ブロックはハイライトされていない
    const firstCodeBlock = selects[0].closest(".markdown-viewer-code-block");
    await expect(firstCodeBlock?.querySelector(".hljs-keyword")).not.toBeInTheDocument();

    // typescriptに切り替えるとハイライトされる
    await userEvent.selectOptions(selects[0], "typescript");
    await waitFor(async () => {
      await expect(firstCodeBlock?.querySelector(".hljs-keyword")).toBeInTheDocument();
    });

    // plaintextに切り替えるとハイライトが解除される
    const secondCodeBlock = selects[1].closest(".markdown-viewer-code-block");
    await expect(secondCodeBlock?.querySelector(".hljs-keyword")).toBeInTheDocument();
    await userEvent.selectOptions(selects[1], "plaintext");
    await waitFor(async () => {
      await expect(secondCodeBlock?.querySelector(".hljs-keyword")).not.toBeInTheDocument();
    });
  },
};

export const CodeLanguageSwitchDark: Story = {
  render: () => <MarkdownViewerWrapper value={codeLanguageSwitchMarkdown} theme="dark" />,
  name: "コード言語切替 - Dark",
};

export const FrontmatterLight: Story = {
  render: () => <MarkdownViewerWrapper value={frontmatterMarkdown} theme="light" />,
  name: "YAMLフロントマター - Light",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // フロントマターテーブルが描画されていることを確認
    await waitFor(async () => {
      await expect(canvas.getByRole("table")).toBeInTheDocument();
    });

    await expect(canvas.getByText("name")).toBeInTheDocument();
    await expect(canvas.getByText("code-review")).toBeInTheDocument();
    await expect(canvas.getByText("description")).toBeInTheDocument();
    await expect(
      canvas.getByText("コード変更をレビューし、改善提案を行うスキル")
    ).toBeInTheDocument();
    await expect(canvas.getByText("allowed-tools")).toBeInTheDocument();
    await expect(canvas.getByText("Read, Grep, Bash")).toBeInTheDocument();
    await expect(canvas.getByText("version")).toBeInTheDocument();
    await expect(canvas.getByText("1.2")).toBeInTheDocument();

    // フロントマター以降の本文が通常通りレンダリングされていることを確認
    await expect(
      canvas.getByRole("heading", { name: "コードレビュー", level: 1 })
    ).toBeInTheDocument();

    // フロントマターの生YAMLテキストが本文として重複表示されていないことを確認
    await expect(canvas.queryByText("name: code-review")).not.toBeInTheDocument();
  },
};

export const FrontmatterDark: Story = {
  render: () => <MarkdownViewerWrapper value={frontmatterMarkdown} theme="dark" />,
  name: "YAMLフロントマター - Dark",
};

export const MixedTaskList: Story = {
  args: {
    value: "- [ ] todo\n- item\n  - nested\n",
    theme: "light",
  },
  name: "タスク項目と通常項目が混在するリスト",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const item = await canvas.findByText("item");

    await expect(getComputedStyle(item.closest("li") as HTMLElement).listStyleType).toBe("disc");
    const task = canvas.getByRole("checkbox").closest("li") as HTMLElement;
    await expect(getComputedStyle(task).listStyleType).toBe("none");
  },
};

export const LanguageSelectorDoesNotCoverCode: Story = {
  args: {
    value: "```bash\ndocker run\n```\n",
    theme: "light",
  },
  name: "言語セレクタがコードの1行目に重ならない",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const select = await canvas.findByRole("combobox", { name: "コード言語" });
    const code = canvasElement.querySelector("pre code") as HTMLElement;

    await expect(code.getClientRects()[0].top).toBeGreaterThanOrEqual(
      select.getBoundingClientRect().bottom
    );
  },
};

const playCodeBackground: Story["play"] = async ({ canvasElement }) => {
  const code = canvasElement.querySelector("pre code") as HTMLElement;

  // インラインコードの背景色はコードブロックに付けず、preの背景だけにする
  await expect(getComputedStyle(code).backgroundColor).toBe("rgba(0, 0, 0, 0)");
};

export const CodeBlockBackgroundLight: Story = {
  args: { value: "```bash\ndocker run\n```\n", theme: "light" },
  name: "コードブロックの文字の背後に別の背景色を付けない（ライト）",
  play: playCodeBackground,
};

export const CodeBlockBackgroundDark: Story = {
  args: { value: "```bash\ndocker run\n```\n", theme: "dark" },
  name: "コードブロックの文字の背後に別の背景色を付けない（ダーク）",
  play: playCodeBackground,
};

export const LongContentDoesNotOverflow: Story = {
  args: {
    value: [
      `https://example.com/${"abcdefgh".repeat(60)}`,
      "これは長い日本語の文章です。".repeat(30),
      `| a | b |\n| - | - |\n| ${"z".repeat(400)} | 1 |`,
      `| url |\n| - |\n| https://example.com/${"abcdefgh".repeat(60)} |`,
    ].join("\n\n"),
    theme: "light",
  },
  name: "長いURLや日本語、表があっても表示領域は横にはみ出さない",
  play: async ({ canvasElement }) => {
    await within(canvasElement).findAllByRole("table");
    const viewer = canvasElement.querySelector(".markdown-viewer") as HTMLElement;

    await expect(viewer.scrollWidth).toBeLessThanOrEqual(viewer.clientWidth);
  },
};

// 数式・表の寄せ・長いエラーを含むMarkdown
const mathMarkdown = `# 数式 $E=mc^2$

本文の $\\sum_{i=1}^{n} x_i$ と、金額の $5 と **太字** で $10。

$$
\\int_0^1 x^2\\,dx = \\frac{1}{3}
$$

\`\`\`latex
\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}
\`\`\`

\`\`\`math
e^{i\\pi} + 1 = 0
\`\`\`

構文エラー: $\\frac{$

| 左 | 中央 | 右 |
|:---|:----:|---:|
| a | b | 100 |

\`\`\`mermaid
graph TD;
    A-->
\`\`\`
`;

const playMath: Story["play"] = async ({ canvasElement }) => {
  const body = canvasElement.querySelector(".markdown-viewer") as HTMLElement;
  await expect(body.querySelectorAll(".katex-display")).toHaveLength(3);
  await expect(body.querySelectorAll(".katex-error")).toHaveLength(1);
  await expect(body.querySelector("strong")).toHaveTextContent("太字");

  // KaTeXのCSSが読み込まれ、MathMLは画面上は隠れている
  const mathml = body.querySelector(".katex-mathml") as HTMLElement;
  await expect(getComputedStyle(mathml).position).toBe("absolute");

  const cells = [...body.querySelectorAll("tbody td")];
  await expect(cells.map((cell) => getComputedStyle(cell).textAlign)).toEqual([
    "left",
    "center",
    "right",
  ]);

  const error = await within(body).findByText(/Mermaidの描画エラー/, {}, { timeout: 10000 });
  await expect(getComputedStyle(error).whiteSpace).toBe("pre-wrap");
};

export const MathLight: Story = {
  args: { value: mathMarkdown, theme: "light" },
  play: playMath,
};

export const MathDark: Story = {
  args: { value: mathMarkdown, theme: "dark" },
  play: playMath,
};
