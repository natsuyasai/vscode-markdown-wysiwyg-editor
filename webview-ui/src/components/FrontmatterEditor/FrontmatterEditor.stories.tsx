import type { Meta, StoryObj } from "@storybook/react-vite";
import { type FC, useEffect, useRef, useState } from "react";
import { expect, fireEvent, fn, userEvent, waitFor, within } from "storybook/test";
import {
  FrontmatterEditor,
  type FrontmatterEditorHandle,
  type FrontmatterEditorProps,
} from "@/components/FrontmatterEditor";

const EXTERNAL_PREFIX = "---\ntitle: 外部の更新\n---\n\n";

/** 親（エディタ）の代わり。Ctrl+Sで未確定の入力を確定させ、ボタンで外部の更新を再現する */
const Host: FC<FrontmatterEditorProps> = ({ prefix: initialPrefix, onChange, theme }) => {
  const [prefix, setPrefix] = useState(initialPrefix);
  const editorRef = useRef<FrontmatterEditorHandle>(null);
  useEffect(() => {
    const save = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key === "s") {
        event.preventDefault();
        editorRef.current?.commitPendingInput();
      }
    };
    document.addEventListener("keydown", save);
    return () => document.removeEventListener("keydown", save);
  }, []);
  return (
    <div
      data-theme={theme}
      style={{ minHeight: "100vh", backgroundColor: theme === "dark" ? "#1a1a1a" : "#ffffff" }}
    >
      <FrontmatterEditor
        ref={editorRef}
        prefix={prefix}
        theme={theme}
        onChange={(next) => {
          onChange(next);
          setPrefix(next);
        }}
      />
      <div style={{ padding: "24px", opacity: 0.6 }}>
        <button type="button" onClick={() => setPrefix(EXTERNAL_PREFIX)}>
          外部で更新
        </button>
      </div>
    </div>
  );
};

const meta: Meta<typeof FrontmatterEditor> = {
  title: "Components/FrontmatterEditor",
  component: FrontmatterEditor,
  args: {
    prefix: "---\ntitle: サンプル # 題名\ncount: 3\ntags: [設計, メモ]\n---\n\n",
    onChange: fn(),
    theme: "light",
  },
  render: (args) => <Host {...args} />,
};

export default meta;
type Story = StoryObj<typeof FrontmatterEditor>;

const COMPLEX_PREFIX = `---
title: サンプル
draft: true
tags:
  - 設計
  - メモ
author:
  name: 山田
base: &base v
ref: *base
---

`;

function elementsOf(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  return {
    canvas,
    button: (name: string) => canvas.getByRole("button", { name }),
    input: (name: string) => canvas.getByRole("textbox", { name }),
    toggle: () => canvas.getByRole("button", { name: /^フロントマター（/ }),
  };
}

async function open(canvasElement: HTMLElement) {
  const elements = elementsOf(canvasElement);
  await userEvent.click(elements.toggle());
  return elements;
}

async function openYaml(canvasElement: HTMLElement) {
  const elements = await open(canvasElement);
  await userEvent.click(elements.button("YAML"));
  const textarea = elements.input("フロントマターのYAML");
  return { ...elements, textarea };
}

async function expectOnlyChange(onChange: (prefix: string) => void, prefix: string) {
  await expect(onChange).toHaveBeenCalledTimes(1);
  await expect(onChange).toHaveBeenCalledWith(prefix);
}

async function retype(input: HTMLElement, text: string) {
  await userEvent.clear(input);
  await userEvent.type(input, text);
}

export const Collapsed: Story = {
  name: "折りたたみ - Light",
  play: async ({ canvasElement }) => {
    const { canvas, toggle } = elementsOf(canvasElement);
    await expect(toggle()).toHaveAccessibleName("フロントマター（3項目）");
    await expect(toggle()).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.queryByRole("textbox")).not.toBeInTheDocument();

    await userEvent.click(toggle());
    await expect(toggle()).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByRole("table")).toBeVisible();
    await userEvent.click(toggle());
    await expect(toggle()).toHaveAttribute("aria-expanded", "false");
  },
};

export const CollapsedDark: Story = {
  name: "折りたたみ - Dark",
  args: { theme: "dark" },
  play: async ({ canvasElement }) => {
    await expect(elementsOf(canvasElement).toggle()).toBeVisible();
  },
};

const showComplexTable: Story["play"] = async ({ canvasElement, args }) => {
  const { canvas, button } = await open(canvasElement);
  await expect(canvas.getByText('{"name":"山田"}')).toBeVisible();
  // ほかの行から参照されている行は削除できない
  await expect(button("base を削除")).toBeDisabled();
  await expect(button("ref を削除")).toBeEnabled();
  await expect(args.onChange).not.toHaveBeenCalled();
};

export const Table: Story = {
  name: "表 - Light",
  args: { prefix: COMPLEX_PREFIX },
  play: showComplexTable,
};

export const TableDark: Story = {
  name: "表 - Dark",
  args: { prefix: COMPLEX_PREFIX, theme: "dark" },
  play: showComplexTable,
};

export const ReadonlyRow: Story = {
  name: "表で編集できない値は、YAMLで編集するボタンから編集できる",
  args: { prefix: COMPLEX_PREFIX },
  play: async ({ canvasElement }) => {
    const { button, input } = await open(canvasElement);
    await userEvent.click(button("author をYAMLで編集"));
    await expect(input("フロントマターのYAML")).toHaveFocus();
  },
};

export const FlowMapping: Story = {
  name: "全体がフロー記法のときは、表では追加も編集もできない",
  args: { prefix: "---\n{title: a}\n---\n" },
  play: async ({ canvasElement }) => {
    const { canvas, button } = await open(canvasElement);
    await expect(button("行を追加")).toBeDisabled();
    await expect(button("title を削除")).toBeDisabled();
    await expect(canvas.queryByRole("textbox")).not.toBeInTheDocument();
  },
};

export const EditValue: Story = {
  name: "値をEnterかフォーカスの移動で確定し、Escで取り消す",
  play: async ({ canvasElement, args }) => {
    const { input } = await open(canvasElement);
    await retype(input("title の値"), "新しい題名");
    await expect(args.onChange).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    await expectOnlyChange(
      args.onChange,
      "---\ntitle: 新しい題名 # 題名\ncount: 3\ntags: [設計, メモ]\n---\n\n"
    );
    await expect(input("title の値")).toHaveFocus();

    await retype(input("count の値"), "4");
    await userEvent.tab();
    await expect(args.onChange).toHaveBeenLastCalledWith(
      "---\ntitle: 新しい題名 # 題名\ncount: 4\ntags: [設計, メモ]\n---\n\n"
    );

    await retype(input("count の値"), "99");
    await userEvent.keyboard("{Escape}");
    await expect(input("count の値")).toHaveValue("4");
    await userEvent.tab();
    await expect(args.onChange).toHaveBeenCalledTimes(2);
  },
};

export const RenameKey: Story = {
  name: "キー名を変える。重複と空は、入力を残したままエラーにする",
  play: async ({ canvasElement, args }) => {
    const { canvas, input } = await open(canvasElement);
    const key = input("count のキー名");
    await retype(key, "title");
    await userEvent.tab();
    await expect(canvas.getByText("同じキー名がすでにあります")).toBeVisible();
    await expect(key).toHaveValue("title");
    await expect(key).toBeInvalid();
    await expect(key).toHaveAccessibleDescription("同じキー名がすでにあります");

    await retype(key, " ");
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByText("キー名を入力してください")).toBeVisible();
    await expect(args.onChange).not.toHaveBeenCalled();

    await retype(key, "total{Enter}");
    await expect(input("total のキー名")).toHaveFocus();
    await expectOnlyChange(
      args.onChange,
      "---\ntitle: サンプル # 題名\ntotal: 3\ntags: [設計, メモ]\n---\n\n"
    );
  },
};

export const EditList: Story = {
  name: "配列の要素を変更・追加・削除する",
  play: async ({ canvasElement, args }) => {
    const { canvas, button, input } = await open(canvasElement);
    const expectTags = (tags: string) =>
      expect(args.onChange).toHaveBeenLastCalledWith(
        `---\ntitle: サンプル # 題名\ncount: 3\ntags: ${tags}\n---\n\n`
      );
    await retype(input("tags の要素1"), "a, b{Enter}");
    await expectTags('["a, b", メモ]');

    // Enterで続けて追加できる
    await userEvent.click(button("tags に要素を追加"));
    await expect(input("tags の新しい要素")).toHaveFocus();
    await userEvent.keyboard("c{Enter}");
    await userEvent.keyboard("d{Enter}");
    await expectTags('["a, b", メモ, c, d]');
    await expect(input("tags の新しい要素")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect(canvas.queryByLabelText("tags の新しい要素")).not.toBeInTheDocument();
    await expect(button("tags に要素を追加")).toHaveFocus();

    await userEvent.click(button("tags の要素2を削除"));
    await expectTags('["a, b", c, d]');
    await expect(button("tags の要素2を削除")).toHaveFocus();
    await userEvent.click(button("tags の要素3を削除"));
    await expect(button("tags の要素2を削除")).toHaveFocus();
    await userEvent.keyboard("{Enter}{Enter}");
    await expectTags("[]");
    await expect(button("tags に要素を追加")).toHaveFocus();
  },
};

export const AddRow: Story = {
  name: "キーボードだけで行を追加する",
  play: async ({ canvasElement, args }) => {
    const { canvas, button, input, toggle } = await open(canvasElement);
    button("行を追加").focus();
    await userEvent.keyboard("{Enter}");
    await expect(input("新しい項目のキー名")).toHaveFocus();
    await userEvent.keyboard("title");
    await userEvent.tab();
    await userEvent.keyboard("[[x, y]{Enter}");
    await expect(canvas.getByText("同じキー名がすでにあります")).toBeVisible();
    await expect(input("新しい項目のキー名")).toHaveFocus();
    await expect(input("新しい項目の値")).toHaveValue("[x, y]");
    await expect(args.onChange).not.toHaveBeenCalled();

    await retype(input("新しい項目のキー名"), "links{Enter}");
    await expectOnlyChange(
      args.onChange,
      "---\ntitle: サンプル # 題名\ncount: 3\ntags: [設計, メモ]\nlinks: [x, y]\n---\n\n"
    );
    await expect(input("links の要素2")).toHaveValue("y");
    await expect(button("行を追加")).toHaveFocus();
    await expect(toggle()).toHaveAccessibleName("フロントマター（4項目）");

    // 何も入れずに離れると、何も追加しない
    await userEvent.keyboard("{Enter}");
    await userEvent.tab({ shift: true });
    await waitFor(() =>
      expect(canvas.queryByLabelText("新しい項目のキー名")).not.toBeInTheDocument()
    );
    await expect(args.onChange).toHaveBeenCalledTimes(1);
  },
};

export const RemoveRows: Story = {
  name: "行を全部消すと、フロントマターがなくなる",
  play: async ({ canvasElement, args }) => {
    const { button, input } = await open(canvasElement);
    await userEvent.click(button("title を削除"));
    await expect(button("count を削除")).toHaveFocus();
    await userEvent.click(button("tags を削除"));
    await expect(button("count を削除")).toHaveFocus();
    await expect(args.onChange).toHaveBeenLastCalledWith("---\ncount: 3\n---\n\n");
    await expect(input("count の値")).toHaveValue("3");
    await userEvent.keyboard("{Enter}");
    await expect(args.onChange).toHaveBeenLastCalledWith("");
    await expect(button("フロントマターを追加")).toHaveFocus();
  },
};

export const KeepDraftsOnRemove: Story = {
  name: "ほかの行を消しても、エラーのある入力は元の行に残る",
  play: async ({ canvasElement }) => {
    const { canvas, button, input } = await open(canvasElement);
    await retype(input("count のキー名"), "tags");
    await userEvent.click(button("title を削除"));
    await expect(input("count のキー名")).toHaveValue("tags");
    await expect(input("tags のキー名")).toHaveValue("tags");
    await expect(input("tags のキー名")).toBeValid();
    await expect(canvas.getByText("同じキー名がすでにあります")).toBeVisible();
  },
};

export const EmptyLight: Story = {
  name: "なし - Light",
  args: { prefix: "" },
  play: async ({ canvasElement, args }) => {
    const { canvas, button, input, toggle } = elementsOf(canvasElement);
    await userEvent.click(button("フロントマターを追加"));
    await expect(input("新しい項目のキー名")).toHaveFocus();
    await userEvent.click(button("外部で更新").parentElement ?? document.body);
    await waitFor(() => expect(button("フロントマターを追加")).toBeVisible());

    await userEvent.click(button("フロントマターを追加"));
    await userEvent.keyboard("{Escape}");
    await expect(button("フロントマターを追加")).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("title");
    await userEvent.tab();
    await userEvent.keyboard("題名");
    await expect(args.onChange).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    await expectOnlyChange(args.onChange, "---\ntitle: 題名\n---\n\n");
    await expect(toggle()).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByRole("button", { name: "行を追加" })).toHaveFocus();
  },
};

export const EmptyDark: Story = {
  name: "なし - Dark",
  args: { prefix: "", theme: "dark" },
  play: async ({ canvasElement }) => {
    await expect(elementsOf(canvasElement).button("フロントマターを追加")).toBeVisible();
  },
};

const editYaml: Story["play"] = async ({ canvasElement, args }) => {
  const { textarea, button, input } = await openYaml(canvasElement);
  await expect(textarea).toHaveValue("title: サンプル # 題名\ncount: 3\ntags: [設計, メモ]");
  await userEvent.type(textarea, "\nx: 1");
  await expect(args.onChange).toHaveBeenLastCalledWith(
    "---\ntitle: サンプル # 題名\ncount: 3\ntags: [設計, メモ]\nx: 1\n---\n\n"
  );
  await expect(textarea).toHaveFocus();
  await userEvent.click(button("表"));
  await expect(input("x の値")).toHaveValue("1");
};

export const Yaml: Story = { name: "YAMLで編集して表に戻る", play: editYaml };

export const YamlLight: Story = {
  name: "YAML - Light",
  play: async ({ canvasElement }) => {
    await expect((await openYaml(canvasElement)).textarea).toBeVisible();
  },
};

export const YamlDark: Story = {
  name: "YAML - Dark",
  args: { theme: "dark" },
  play: YamlLight.play,
};

const showYamlError: Story["play"] = async ({ canvasElement, args }) => {
  const { canvas, textarea, button, toggle } = await openYaml(canvasElement);
  await userEvent.type(textarea, "\nx: [[1");
  await expect(textarea).toBeInvalid();
  await expect(canvas.getByRole("status")).toHaveTextContent("4行目: YAMLの書式が正しくありません");
  await expect(canvas.getByRole("status")).toHaveTextContent("直前の正しい内容");
  await expect(args.onChange).not.toHaveBeenCalledWith(expect.stringContaining("[1"));

  // 表への切り替えは無効だが、理由が分かるようにフォーカスは受け取る
  await userEvent.click(button("表"));
  await expect(button("表")).toHaveAttribute("aria-disabled", "true");
  await expect(button("表")).toHaveAccessibleDescription(/表に切り替え/);
  await expect(textarea).toHaveValue("title: サンプル # 題名\ncount: 3\ntags: [設計, メモ]\nx: [1");

  // 折りたたんでも入力を失わず、未反映であることが分かる
  await userEvent.click(toggle());
  await expect(canvas.getByText("未反映の入力があります")).toBeVisible();
  await userEvent.click(toggle());
  await expect(canvas.getByLabelText("フロントマターのYAML")).toHaveValue(
    "title: サンプル # 題名\ncount: 3\ntags: [設計, メモ]\nx: [1"
  );
};

export const YamlErrorLight: Story = { name: "YAMLのエラー - Light", play: showYamlError };

export const YamlErrorDark: Story = {
  name: "YAMLのエラー - Dark",
  args: { theme: "dark" },
  play: showYamlError,
};

export const YamlErrorMessages: Story = {
  name: "YAMLのエラーの理由を日本語で示す",
  play: async ({ canvasElement }) => {
    const { canvas, textarea } = await openYaml(canvasElement);
    for (const [yaml, message] of [
      ["- a", "「キー: 値」の形で入力してください"],
      ["a: 1\na: 2", "2行目: 同じキー名が重複しています"],
      ["a: 1\n: 2", "2行目: キー名がありません"],
    ]) {
      await fireEvent.change(textarea, { target: { value: yaml } });
      await expect(canvas.getByRole("status")).toHaveTextContent(message);
    }
  },
};

export const ClearYaml: Story = {
  name: "YAMLを空にしても、入力中は欄が消えない",
  play: async ({ canvasElement, args }) => {
    const { textarea, button } = await openYaml(canvasElement);
    await userEvent.clear(textarea);
    await expect(args.onChange).toHaveBeenLastCalledWith("");
    await expect(textarea).toHaveFocus();
    await userEvent.type(textarea, "a: 1");
    await expect(args.onChange).toHaveBeenLastCalledWith("---\na: 1\n---\n\n");

    await userEvent.clear(textarea);
    await userEvent.click(button("外部で更新").parentElement ?? document.body);
    await waitFor(() => expect(button("フロントマターを追加")).toBeVisible());
  },
};

export const ExternalUpdate: Story = {
  name: "外部で変わったら、保留中の入力を捨てて外部の内容にする",
  play: async ({ canvasElement, args }) => {
    const { canvas, textarea, button, input } = await openYaml(canvasElement);
    await userEvent.type(textarea, "\n[[");
    await expect(textarea).toBeInvalid();
    await userEvent.click(button("外部で更新"));
    await expect(textarea).toHaveValue("title: 外部の更新");
    await expect(textarea).toBeValid();

    await userEvent.click(button("表"));
    await retype(input("title のキー名"), " ");
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByText("キー名を入力してください")).toBeVisible();
    await expect(args.onChange).not.toHaveBeenCalledWith(expect.stringContaining("\n["));
    await expect(args.onChange).not.toHaveBeenCalledWith(expect.stringContaining("外部"));
  },
};

export const CommitByHandle: Story = {
  name: "フォーカスを動かさずに、未確定の入力を確定できる",
  play: async ({ canvasElement, args }) => {
    const { input } = await open(canvasElement);
    await retype(input("title の値"), "保存");
    await userEvent.keyboard("{Control>}s{/Control}");
    await expectOnlyChange(
      args.onChange,
      "---\ntitle: 保存 # 題名\ncount: 3\ntags: [設計, メモ]\n---\n\n"
    );
    await expect(input("title の値")).toHaveFocus();
  },
};
