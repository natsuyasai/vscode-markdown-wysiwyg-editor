import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within, waitFor } from "storybook/test";
import { EditorToolbar } from "@/components/EditorToolbar";

const meta: Meta<typeof EditorToolbar> = {
  title: "Components/EditorToolbar",
  component: EditorToolbar,
  args: {
    onInsertTable: fn(),
    onReturnToEditor: fn(),
  },
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div style={{ padding: "20px", minWidth: "400px" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof EditorToolbar>;

export const EditMode: Story = {
  args: {
    readonly: false,
    onReadonlyChange: fn(),
    themeSetting: "auto",
    onThemeSettingChange: fn(),
  },
  name: "編集モード",
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    // 編集モード時のアイコンとラベルの表示確認
    await waitFor(async () => {
      await expect(
        canvas.getByRole("button", { name: "編集中 閲覧に切り替え" })
      ).toBeInTheDocument();
    });

    // 編集モードアイコンが表示されていること
    await expect(canvas.getByText("✏️")).toBeInTheDocument();

    // トグルボタンをクリック
    await userEvent.click(canvas.getByRole("button", { name: "編集中 閲覧に切り替え" }));

    // onReadonlyChangeが呼ばれたことを検証（readonly=falseの反転でtrueが渡される）
    await expect(args.onReadonlyChange).toHaveBeenCalledWith(true);
  },
};

export const ReadonlyMode: Story = {
  args: {
    readonly: true,
    onReadonlyChange: fn(),
    themeSetting: "auto",
    onThemeSettingChange: fn(),
  },
  name: "閲覧モード",
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    // 閲覧モード時のアイコンとラベルの表示確認
    await waitFor(async () => {
      await expect(
        canvas.getByRole("button", { name: "閲覧中 編集に切り替え" })
      ).toBeInTheDocument();
    });

    // 閲覧モードアイコンが表示されていること
    await expect(canvas.getByText("🔒")).toBeInTheDocument();

    // トグルボタンをクリック
    await userEvent.click(canvas.getByRole("button", { name: "閲覧中 編集に切り替え" }));

    // onReadonlyChangeが呼ばれたことを検証（readonly=trueの反転でfalseが渡される）
    await expect(args.onReadonlyChange).toHaveBeenCalledWith(false);
  },
};

export const ThemeSelector: Story = {
  args: {
    readonly: false,
    onReadonlyChange: fn(),
    themeSetting: "auto",
    onThemeSettingChange: fn(),
  },
  name: "テーマ選択",
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    // テーマラベルが表示されていること
    await waitFor(async () => {
      await expect(canvas.getByText("テーマ:")).toBeInTheDocument();
    });

    // セレクトボックスが存在し、初期値がautoであること
    const select = canvas.getByRole("combobox");
    await expect(select).toHaveValue("auto");

    await expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent)
    ).toEqual(["自動", "ライト", "ダーク"]);

    // テーマをlightに変更
    await userEvent.selectOptions(select, "light");
    await expect(args.onThemeSettingChange).toHaveBeenCalledWith("light");

    // テーマをdarkに変更
    await userEvent.selectOptions(select, "dark");
    await expect(args.onThemeSettingChange).toHaveBeenCalledWith("dark");
  },
};

export const LightTheme: Story = {
  args: {
    readonly: false,
    onReadonlyChange: fn(),
    themeSetting: "light",
    onThemeSettingChange: fn(),
  },
  name: "ライトテーマ設定",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // セレクトの値がlightであること
    await waitFor(async () => {
      const select = canvas.getByRole("combobox");
      await expect(select).toHaveValue("light");
    });
  },
};

export const DarkTheme: Story = {
  args: {
    readonly: false,
    onReadonlyChange: fn(),
    themeSetting: "dark",
    onThemeSettingChange: fn(),
  },
  name: "ダークテーマ設定",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // セレクトの値がdarkであること
    await waitFor(async () => {
      const select = canvas.getByRole("combobox");
      await expect(select).toHaveValue("dark");
    });
  },
};

/** VS Codeのテーマがエディタのテーマと逆の状態を、VS Codeの色変数で再現する */
const mismatchedVsCodeTheme = (theme: "light" | "dark"): Story["decorators"] => [
  (Story) => (
    <div
      data-theme={theme}
      style={
        {
          "--vscode-editor-background": theme === "dark" ? "#ffffff" : "#1f1f1f",
          "--vscode-foreground": theme === "dark" ? "#3b3b3b" : "#cccccc",
        } as React.CSSProperties
      }
    >
      <Story />
    </div>
  ),
];

const assertToolbarColors =
  (background: string, foreground: string): Story["play"] =>
  async ({ canvasElement }) => {
    const label = within(canvasElement).getByText("テーマ:");
    const toolbar = label.closest("label")?.parentElement as HTMLElement;

    await expect(getComputedStyle(toolbar).backgroundColor).toBe(background);
    await expect(getComputedStyle(label).color).toBe(foreground);
  };

export const DarkEditorOnLightVsCode: Story = {
  args: {
    readonly: false,
    onReadonlyChange: fn(),
    themeSetting: "dark",
    onThemeSettingChange: fn(),
  },
  name: "VS Codeがライトでもエディタのダークに揃う",
  decorators: mismatchedVsCodeTheme("dark"),
  play: assertToolbarColors("rgb(26, 26, 26)", "rgb(209, 209, 209)"),
};

export const LightEditorOnDarkVsCode: Story = {
  args: {
    readonly: false,
    onReadonlyChange: fn(),
    themeSetting: "light",
    onThemeSettingChange: fn(),
  },
  name: "VS Codeがダークでもエディタのライトに揃う",
  decorators: mismatchedVsCodeTheme("light"),
  play: assertToolbarColors("rgb(255, 255, 255)", "rgb(28, 28, 28)"),
};

export const InsertTable: Story = {
  args: {
    readonly: false,
    onReadonlyChange: fn(),
    themeSetting: "auto",
    onThemeSettingChange: fn(),
  },
  name: "表を挿入",
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "表を挿入" });
    await expect(button).toHaveAttribute("aria-expanded", "false");

    // もう一度押すと閉じて、編集に戻る
    await userEvent.click(button);
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByRole("dialog")).toBeVisible();
    await userEvent.click(button);
    await expect(canvas.queryByRole("dialog")).toBeNull();
    await expect(args.onReturnToEditor).toHaveBeenCalledTimes(1);

    // ほかの操作に移ったときは、フォーカスを奪わない
    await userEvent.click(button);
    await userEvent.click(canvas.getByRole("combobox"));
    await waitFor(() => expect(canvas.queryByRole("dialog")).toBeNull());
    await expect(canvas.getByRole("combobox")).toHaveFocus();
    await expect(args.onReturnToEditor).toHaveBeenCalledTimes(1);

    await userEvent.click(button);
    await userEvent.click(canvas.getByRole("gridcell", { name: "3行 × 4列" }));
    await expect(args.onInsertTable).toHaveBeenCalledTimes(1);
    await expect(args.onInsertTable).toHaveBeenCalledWith({ rows: 3, columns: 4 });
    await expect(canvas.queryByRole("dialog")).toBeNull();
  },
};

export const InsertTableReadonly: Story = {
  args: {
    readonly: true,
    onReadonlyChange: fn(),
    themeSetting: "auto",
    onThemeSettingChange: fn(),
  },
  name: "閲覧モードでは表を挿入できない",
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("button", { name: "表を挿入" })).toBeDisabled();
  },
};
