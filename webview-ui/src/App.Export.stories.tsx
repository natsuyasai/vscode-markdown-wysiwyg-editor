import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, spyOn, waitFor, within } from "storybook/test";
import App from "@/App";
import { sendInit, sendRequestExport, toggleMode, waitForEditorReady } from "@/App.testUtils";

/**
 * vscode.postMessage は acquireVsCodeApi が存在しない環境（Storybookのブラウザテスト含む）では
 * console.log にフォールバックする（`webview-ui/src/utilities/vscode.ts` 参照）。
 * これを利用し、console.log をスパイして exportHtml メッセージのpayloadを捕捉する。
 */
interface MermaidImage {
  code: string;
  dataUri: string;
}

interface ExportHtmlMessage {
  type: "exportHtml";
  payload?: {
    mermaidImages: MermaidImage[];
  };
}

function isExportHtmlMessage(value: unknown): value is ExportHtmlMessage {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { type?: unknown }).type === "exportHtml"
  );
}

/** console.log スパイの呼び出し引数から、最初に見つかった exportHtml メッセージを取得する */
function findExportHtmlMessage(calls: unknown[][]): ExportHtmlMessage | undefined {
  return calls.map((call): unknown => call[0]).find(isExportHtmlMessage);
}

/**
 * エクスポート機能に関する統合テスト。
 * エクスポートのメニューはVS Codeが表示し、選ぶと拡張機能がWebViewへ要求を送る。
 */
const meta: Meta<typeof App> = {
  title: "Integration/App/Export",
  component: App,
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
type Story = StoryObj<typeof App>;

export const NativeContextMenu: Story = {
  name: "右クリックをVS Codeの標準メニューに任せる",
  play: async ({ canvasElement }) => {
    await waitForEditorReady(canvasElement);
    const main = canvasElement.querySelector("main");
    if (!main) {
      throw new Error("main要素が見つかりません");
    }

    // preventDefault されると、VS Codeのメニュー（切り取り・コピー・貼り付け）が表示されない
    await expect(await fireEvent.contextMenu(main)).toBe(true);
  },
};

export const ExportHtmlWithMermaidRendersPngImage: Story = {
  name: "Mermaidブロックを含むHTMLエクスポートでPNG画像が生成される",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const logSpy = spyOn(console, "log");

    try {
      // 読み取りモードに切り替えて描画を決定的にする（App.MarkdownSync.stories.tsxと同様のパターン）
      await waitForEditorReady(canvasElement);
      await toggleMode(canvasElement);

      // Mermaid図を含む現実的なドキュメント（見出し階層・段落・リストで囲む）を送信する。
      // Mermaidコードブロックの中身は buildMermaidImageMap のキー照合に影響するため変更しない。
      const markdownWithMermaid = [
        "# Mermaid Export",
        "",
        "この文書はエクスポート機能の動作確認用のサンプルです。",
        "",
        "## 概要",
        "",
        "以下の図はシステムの処理フローを表しています。",
        "",
        "```mermaid",
        "graph TD;A-->B;",
        "```",
        "",
        "## 補足",
        "",
        "図中の各ノードは次を表します。",
        "",
        "- A: 処理の開始",
        "- B: 処理の完了",
        "",
        "詳細は別紙を参照してください。",
        "",
      ].join("\n");
      sendInit(markdownWithMermaid);

      // 反映（debounce）を待つ
      await waitFor(
        async () => {
          await expect(canvas.getAllByText("Mermaid Export").length).toBeGreaterThan(0);
        },
        { timeout: 5000 }
      );

      sendRequestExport("exportHtml");

      // Mermaidブロックが実際にPNG化され、exportHtmlメッセージのpayloadに含まれることを検証する
      // （mermaid.render + canvasラスタライズは非同期のため十分な猶予を確保する）
      await waitFor(
        async () => {
          const exportHtmlMessage = findExportHtmlMessage(logSpy.mock.calls);
          await expect(exportHtmlMessage).toBeDefined();
          const mermaidImages = exportHtmlMessage?.payload?.mermaidImages;
          await expect(mermaidImages?.length).toBeGreaterThan(0);
          await expect(mermaidImages?.[0].dataUri.startsWith("data:image/png")).toBe(true);
        },
        { timeout: 10000 }
      );
    } finally {
      logSpy.mockRestore();
    }
  },
};
