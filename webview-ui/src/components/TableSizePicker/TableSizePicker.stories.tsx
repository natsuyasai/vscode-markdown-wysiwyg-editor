import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { TableSizePicker } from "@/components/TableSizePicker";

const meta: Meta<typeof TableSizePicker> = {
  title: "Components/TableSizePicker",
  component: TableSizePicker,
  args: {
    anchor: { left: 20, top: 0, bottom: 20 },
    onSelect: fn(),
    onClose: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ height: "440px" }}>
        <input aria-label="外側の入力欄" style={{ position: "absolute", right: 0, bottom: 0 }} />
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof TableSizePicker>;

function elementsOf(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  return {
    dialog: canvas.getByRole("dialog", { name: "挿入する表の大きさ" }),
    status: canvas.getByRole("status"),
    rows: canvas.getByRole("spinbutton", { name: "行" }),
    columns: canvas.getByRole("spinbutton", { name: "列" }),
    submit: canvas.getByRole("button", { name: "挿入" }),
    cell: (name: string) => canvas.getByRole("gridcell", { name }),
    selectedCells: () => canvas.queryAllByRole("gridcell", { selected: true }),
  };
}

export const Pointer: Story = {
  name: "マス目をなぞってクリックで選ぶ - Light",
  play: async ({ canvasElement, args }) => {
    const { status, cell, selectedCells } = elementsOf(canvasElement);
    await expect(status).toHaveTextContent("3行 × 3列");

    await userEvent.hover(cell("4行 × 5列"));
    await expect(status).toHaveTextContent("4行 × 5列");
    await expect(selectedCells()).toHaveLength(20);

    // マス目から出ると、数値欄の大きさに戻る
    await userEvent.unhover(cell("4行 × 5列"));
    await expect(status).toHaveTextContent("3行 × 3列");

    await userEvent.click(cell("4行 × 5列"));
    await expect(args.onSelect).toHaveBeenCalledTimes(1);
    await expect(args.onSelect).toHaveBeenCalledWith({ rows: 4, columns: 5 });
  },
};

export const Dark: Story = {
  name: "矢印キーとEnterで選ぶ - Dark",
  decorators: [
    (Story) => (
      <div data-theme="dark" style={{ backgroundColor: "#1e1e1e" }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement, args }) => {
    const { status, cell } = elementsOf(canvasElement);
    await expect(cell("3行 × 3列")).toHaveFocus();

    await userEvent.keyboard("{ArrowDown}{ArrowRight}{ArrowRight}{ArrowUp}{ArrowUp}{ArrowUp}");
    // 見出し行だけの表にはできない
    await expect(status).toHaveTextContent("2行 × 5列");
    await userEvent.keyboard("{ArrowDown}");
    await expect(cell("3行 × 5列")).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    await expect(args.onSelect).toHaveBeenCalledTimes(1);
    await expect(args.onSelect).toHaveBeenCalledWith({ rows: 3, columns: 5 });
  },
};

export const Numbers: Story = {
  name: "数値で指定する（マス目より大きい表も挿入できる）",
  play: async ({ canvasElement, args }) => {
    const { status, rows, columns, selectedCells } = elementsOf(canvasElement);
    await userEvent.clear(rows);
    await userEvent.type(rows, "15");
    await userEvent.clear(columns);
    await userEvent.type(columns, "2");
    await expect(status).toHaveTextContent("15行 × 2列");
    await expect(selectedCells()).toHaveLength(20);

    await userEvent.keyboard("{Enter}");
    await expect(args.onSelect).toHaveBeenCalledTimes(1);
    await expect(args.onSelect).toHaveBeenCalledWith({ rows: 15, columns: 2 });
  },
};

export const InvalidNumbers: Story = {
  name: "範囲外の数値では挿入できない",
  play: async ({ canvasElement, args }) => {
    const { status, rows, columns, submit } = elementsOf(canvasElement);
    for (const [field, text] of [
      [rows, "1"],
      [rows, "101"],
      [rows, ""],
      [columns, "0"],
      [columns, "21"],
      [columns, "1.5"],
    ] as const) {
      await userEvent.clear(field);
      if (text !== "") {
        await userEvent.type(field, text);
      }
      await expect(field).toHaveAttribute("aria-invalid", "true");
      await expect(status).toHaveTextContent("2〜100行、1〜20列で指定してください");
      await expect(submit).toBeDisabled();
      await userEvent.type(field, "{Enter}");
      await userEvent.clear(field);
      await userEvent.type(field, "4");
      await expect(submit).toBeEnabled();
    }
    await expect(args.onSelect).not.toHaveBeenCalled();
    await userEvent.click(submit);
    await expect(args.onSelect).toHaveBeenCalledTimes(1);
    await expect(args.onSelect).toHaveBeenCalledWith({ rows: 4, columns: 4 });
  },
};

export const Close: Story = {
  name: "Escと外側の操作で閉じる",
  play: async ({ canvasElement, args }) => {
    const { dialog, status } = elementsOf(canvasElement);
    await userEvent.click(status);
    await expect(args.onClose).not.toHaveBeenCalled();

    within(dialog).getByRole("spinbutton", { name: "行" }).focus();
    await userEvent.keyboard("{Escape}");
    await expect(args.onClose).toHaveBeenLastCalledWith(false);

    // フォーカスを受け取らない場所を押したとき
    await userEvent.click(document.documentElement);
    await waitFor(() => expect(args.onClose).toHaveBeenCalledTimes(2));
    await expect(args.onClose).toHaveBeenLastCalledWith(false);

    // ほかの入力欄を押したとき
    await userEvent.click(within(canvasElement).getByRole("textbox"));
    await waitFor(() => expect(args.onClose).toHaveBeenLastCalledWith(true));
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
};
