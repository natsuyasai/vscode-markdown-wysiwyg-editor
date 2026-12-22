import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { OutlineSidebar } from "@/components/OutlineSidebar";
import type { HeadingItem } from "@/utilities/extractHeadings";

const headings: HeadingItem[] = Array.from({ length: 40 }, (_, index) => ({
  level: (index % 3) + 1,
  text: `見出し${index + 1}`,
  id: `h${index + 1}`,
}));

const meta: Meta<typeof OutlineSidebar> = {
  title: "Components/OutlineSidebar",
  component: OutlineSidebar,
  parameters: { layout: "fullscreen" },
  args: { headings, onHeadingClick: fn(), theme: "light" },
  render: (args) => (
    <div data-theme={args.theme}>
      <div className="markdown-viewer">
        {args.headings.map((heading) => (
          <h2 key={heading.id} style={{ height: 300, margin: 0 }}>
            {heading.text}
          </h2>
        ))}
      </div>
      <OutlineSidebar {...args} />
    </div>
  ),
};

export default meta;
type Story = StoryObj<typeof OutlineSidebar>;

const openOutline = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole("button", { name: "アウトラインを開く" }));
  return canvas.getByRole("navigation", { name: "アウトライン" });
};

export const ClosedIsNotFocusable: Story = {
  name: "閉じているときは項目にTabで移動できない",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const nav = canvasElement.querySelector("nav") as HTMLElement;
    await expect(nav).toHaveAttribute("inert");

    canvas.getByRole("button", { name: "アウトラインを開く" }).focus();
    await userEvent.tab();

    await expect(nav.contains(document.activeElement)).toBe(false);
  },
};

export const EscapeCloses: Story = {
  name: "Escで閉じてボタンへフォーカスを戻す",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const nav = await openOutline(canvasElement);
    within(nav).getByRole("button", { name: "見出し2" }).focus();

    await userEvent.keyboard("{Escape}");

    await expect(nav).toHaveAttribute("inert");
    await expect(canvas.getByRole("button", { name: "アウトラインを開く" })).toHaveFocus();
  },
};

export const CurrentHeading: Story = {
  name: "現在位置の見出しを強調する",
  play: async ({ canvasElement, args }) => {
    window.scrollTo(0, 0);
    const nav = await openOutline(canvasElement);
    const item = (name: string) => within(nav).getByRole("button", { name });
    await waitFor(() => expect(item("見出し1")).toHaveAttribute("aria-current", "location"));

    window.scrollTo(0, 300 * 4 + 10);
    await waitFor(() => expect(item("見出し5")).toHaveAttribute("aria-current", "location"));
    await expect(item("見出し1")).not.toHaveAttribute("aria-current");

    await userEvent.click(item("見出し3"));
    await expect(args.onHeadingClick).toHaveBeenCalledWith("h3");
    await expect(item("見出し3")).toHaveAttribute("aria-current", "location");
    window.scrollTo(0, 0);
  },
};

export const LongList: Story = {
  name: "長い一覧は中だけスクロールし、開閉ボタンに隠れない",
  play: async ({ canvasElement }) => {
    const nav = await openOutline(canvasElement);
    const list = within(nav).getByRole("list");
    await expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);

    const button = within(canvasElement).getByRole("button", { name: "アウトラインを閉じる" });
    await waitFor(() =>
      expect(list.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        button.getBoundingClientRect().top
      )
    );
  },
};

export const Empty: Story = {
  name: "見出しがない",
  args: { headings: [] },
  play: async ({ canvasElement }) => {
    const nav = await openOutline(canvasElement);

    await expect(within(nav).getByText("見出しがありません")).toBeVisible();
  },
};

export const DarkTheme: Story = {
  name: "ダークテーマ",
  args: { theme: "dark" },
  play: async ({ canvasElement }) => {
    const nav = await openOutline(canvasElement);

    await expect(nav).toHaveAttribute("data-theme", "dark");
  },
};
