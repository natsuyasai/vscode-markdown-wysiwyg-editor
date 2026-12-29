import { Crepe } from "@milkdown/crepe";
import { type Editor, editorViewCtx } from "@milkdown/kit/core";
import type { Node } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";
import { replaceAll } from "@milkdown/utils";
import { vi } from "vitest";
import {
  configureSerialization,
  expectDocument,
} from "@/components/MilkdownEditor/configureSerialization";
import { cleanupMarkdown } from "@/utilities/markdownCleanup";
import { mergeUserEdits } from "@/utilities/threeWayMerge";

/** 実際のエディタと同じ読み込み・書き出しの設定をした Crepe を、jsdom上に作る */
export async function createCrepeForTest(configure?: (editor: Editor) => void): Promise<Crepe> {
  const observer = class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  };
  vi.stubGlobal("IntersectionObserver", observer);
  vi.stubGlobal("ResizeObserver", observer);
  const crepe = new Crepe({ root: document.body.appendChild(document.createElement("div")) });
  configureSerialization(crepe.editor);
  configure?.(crepe.editor);
  await crepe.create();
  return crepe;
}

export function load(crepe: Crepe, markdown: string): void {
  crepe.editor.action((ctx) => {
    expectDocument(ctx, markdown);
  });
  crepe.editor.action(replaceAll(markdown, true));
}

/** 読み込んで、そのまま書き出したMarkdown */
export function roundtrip(crepe: Crepe, markdown: string): string {
  load(crepe, markdown);
  return crepe.getMarkdown();
}

export function viewOf(crepe: Crepe): EditorView {
  return crepe.editor.action((ctx) => ctx.get(editorViewCtx));
}

/** `text` を含む文字ノードの、`text` の直後の位置 */
export function positionAfter(doc: Node, text: string): number {
  let found = -1;
  doc.descendants((node, position) => {
    const index = node.text?.indexOf(text) ?? -1;
    if (found < 0 && index >= 0) {
      found = position + index + text.length;
    }
  });
  if (found < 0) {
    throw new Error(`"${text}" が編集領域にありません`);
  }
  return found;
}

/** `after` の直後に `typed` を挿入する */
export function insertAfter(crepe: Crepe, after: string, typed: string): void {
  const view = viewOf(crepe);
  view.dispatch(view.state.tr.insertText(typed, positionAfter(view.state.doc, after)));
}

/** 開いて編集してから保存したときに、ファイルへ書かれるMarkdown */
export function saveAfter(crepe: Crepe, original: string, edit: () => void): string {
  const baseline = roundtrip(crepe, original);
  edit();
  return mergeUserEdits(original, cleanupMarkdown(baseline), cleanupMarkdown(crepe.getMarkdown()));
}
