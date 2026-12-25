import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { MilkdownEditor } from "@/components/MilkdownEditor";

const htmlBlocks = `# HTMLブロック

<div align="center">
  <h2>中央揃えの見出し</h2>
  <p>段落と<b>太字</b>、<a href="https://example.com">リンク</a>、<code>code</code></p>
</div>

<table>
  <tr><th>名前</th><th>値</th></tr>
  <tr><td>a</td><td>1</td></tr>
</table>

<ul><li>項目1</li><li>項目2</li></ul>

<details open>
<summary>開いた折りたたみ</summary>
折りたたみの中身
</details>

空行で分断された折りたたみ:

<details>
<summary>見出し</summary>

**Markdown** の中身

</details>

描画しても見えないもの:

<!-- コメント
2行目 -->

<iframe src="https://example.com"></iframe>
`;

const meta: Meta<typeof MilkdownEditor> = {
  title: "Components/MilkdownEditor/HTML",
  component: MilkdownEditor,
  args: { value: htmlBlocks, onChange: fn() },
  decorators: [
    (Story) => (
      <div style={{ height: "100vh", width: "100vw" }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await waitFor(async () => {
      await expect(canvasElement.querySelectorAll("[data-html-preview] > *")).toHaveLength(4);
    });
    await expect(canvasElement.querySelector("[data-html-preview] h2")).toHaveTextContent(
      "中央揃えの見出し"
    );
    await expect(canvasElement.querySelectorAll("[data-html-fragment]")).toHaveLength(2);
    await expect(canvasElement.querySelectorAll("[data-html-source]")).toHaveLength(2);
  },
};

export default meta;
type Story = StoryObj<typeof MilkdownEditor>;

export const BlocksLight: Story = {
  args: { theme: "light" },
  name: "HTMLブロック - Light",
};

export const BlocksDark: Story = {
  args: { theme: "dark" },
  name: "HTMLブロック - Dark",
};

const editingStory: Story = {
  args: {
    value: "前の段落\n\n<div>\n  <b>編集する</b>文章\n</div>\n\n<!-- 選択していないHTML -->\n",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [button] = await canvas.findAllByRole("button", { name: "HTMLを編集" });
    button.focus();
    await userEvent.keyboard("{Enter}");
    const source = canvas.getByRole("textbox", { name: "HTMLのソース" });
    await expect(source).toHaveFocus();
    await userEvent.type(source, "{Enter}<p>追記</p>");
    // 内容に合わせて高さが伸び、スクロールせずにすべて見える
    await expect(source.scrollHeight).toBeLessThanOrEqual(source.clientHeight);
  },
};

export const EditingLight: Story = {
  ...editingStory,
  args: { ...editingStory.args, theme: "light" },
  name: "HTMLブロックの編集中 - Light",
};

export const EditingDark: Story = {
  ...editingStory,
  args: { ...editingStory.args, theme: "dark" },
  name: "HTMLブロックの編集中 - Dark",
};

const slashMenuStory: Story = {
  args: { value: "" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const paragraph = await waitFor(() => {
      const element = canvasElement.querySelector(".ProseMirror p");
      if (!element) {
        throw new Error("編集領域が描画されていません");
      }
      return element;
    });
    await userEvent.click(paragraph);
    await userEvent.keyboard("/html");
    const item = await canvas.findByText("HTML", {
      selector: ".milkdown-slash-menu[data-show='true'] *",
    });
    await expect(item).toBeInTheDocument();
  },
};

export const SlashMenuLight: Story = {
  ...slashMenuStory,
  args: { ...slashMenuStory.args, theme: "light" },
  name: "「／」メニューのHTML - Light",
};

export const SlashMenuDark: Story = {
  ...slashMenuStory,
  args: { ...slashMenuStory.args, theme: "dark" },
  name: "「／」メニューのHTML - Dark",
};

const inlineStory: Story = {
  args: {
    value: `<kbd>Ctrl</kbd>+<kbd>C</kbd>でコピー。H<sub>2</sub>O、x<sup>2</sup>、<span style="color: #e36209">**橙**色</span>、<a href="https://example.com">リンク</a>

1行目<br>2行目

| 見出し | 複数行 |
| - | - |
| <kbd>F1</kbd> | 上<br>下 |

閉じ忘れ<kbd>と、許可されない<mark>要素</mark>と、コメント<!-- 覚え書き -->

タグに触れている<kbd>Enter</kbd>
`,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText("Enter"));
    await waitFor(async () => {
      await expect(canvasElement.querySelectorAll("[data-html-revealed]")).toHaveLength(2);
    });
    await expect(canvasElement.querySelectorAll("kbd")).toHaveLength(4);
  },
};

export const InlineLight: Story = {
  ...inlineStory,
  args: { ...inlineStory.args, theme: "light" },
  name: "文中のHTML - Light",
};

export const InlineDark: Story = {
  ...inlineStory,
  args: { ...inlineStory.args, theme: "dark" },
  name: "文中のHTML - Dark",
};
