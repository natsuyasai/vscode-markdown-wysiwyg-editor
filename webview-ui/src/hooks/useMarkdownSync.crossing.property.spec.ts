import type { SaveMessage, UpdateMessage } from "@message/messageTypeToExtention";
import type { DocumentState } from "@message/messageTypeToWebview";
import { act, renderHook } from "@testing-library/react";
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMarkdownSync } from "@/hooks/useMarkdownSync";
import { flushPendingEdits } from "@/utilities/pendingEditsFlusher";
import { vscode } from "@/utilities/vscode";
import { DocumentRevisions } from "../../../src/editor/documentRevisions";

/**
 * WebViewの編集と外部の変更が行き違っても、どちらも失わないことを確かめる。
 *
 * formal/quint/documentSync.qnt のモデルと同じ操作を、実際の同期フックと、
 * 拡張機能側の DocumentRevisions（取り込みと番号の管理）に対してでたらめな順で行う。
 * 編集する行は互いに離し、競合は起きないようにする。
 */

const LINES = 12;
const ORIGINAL = Array.from({ length: LINES }, (_, i) => `line${String(i)}\n`).join("\n");

type Operation =
  | { kind: "type"; line: number }
  | { kind: "external"; line: number }
  | { kind: "flush" | "save" | "deliverToHost" | "deliverToWebview" };

const operationArbitrary: fc.Arbitrary<Operation> = fc.oneof(
  fc.record({ kind: fc.constant("type" as const), line: fc.nat(LINES / 2 - 1) }),
  fc.record({ kind: fc.constant("external" as const), line: fc.nat(LINES / 2 - 1) }),
  fc.record({
    kind: fc.constantFrom(
      "flush" as const,
      "save" as const,
      "deliverToHost" as const,
      "deliverToWebview" as const
    ),
  })
);

function append(text: string, line: number, mark: string): string {
  return text.replace(new RegExp(`^(line${String(line)}\\b.*)$`, "m"), `$1${mark}`);
}

function run(operations: readonly Operation[]) {
  const toHost: (UpdateMessage | SaveMessage)[] = [];
  const toWebview: { text: string; state: DocumentState }[] = [];
  vi.spyOn(vscode, "postMessage").mockImplementation((message) => {
    toHost.push(message as UpdateMessage | SaveMessage);
  });

  const revisions = new DocumentRevisions();
  let document = ORIGINAL;
  let saved: string | undefined;
  const sendDocument = () => toWebview.push({ text: document, state: revisions.next() });

  const { result, unmount } = renderHook(() => useMarkdownSync());
  const deliverToWebview = () => {
    const update = toWebview.shift();
    if (update === undefined) {
      return;
    }
    act(() => result.current.updateMarkdownFromExtension(update.text, update.state));
    act(() => result.current.handleBaselineLoaded(result.current.markdown));
  };
  const deliverToHost = () => {
    const message = toHost.shift();
    if (message?.origin === undefined) {
      return;
    }
    const { origin, payload } = message;
    document = revisions.reconcile(payload, origin.base, document, origin).text;
    revisions.acknowledge(origin);
    if (revisions.isStale(origin)) {
      sendDocument();
    }
    if (message.type === "save") {
      saved = document;
    }
  };

  sendDocument();
  deliverToWebview();
  let count = 0;
  const marks: string[] = [];
  for (const operation of operations) {
    const mark = `<${String(count++)}>`;
    switch (operation.kind) {
      case "type":
        // 利用者は偶数の行、外部は奇数の行を変える
        marks.push(mark);
        act(() =>
          result.current.setMarkdown(append(result.current.markdown, operation.line * 2, mark))
        );
        break;
      case "external":
        marks.push(mark);
        document = append(document, operation.line * 2 + 1, mark);
        sendDocument();
        break;
      case "flush":
        act(flushPendingEdits);
        break;
      case "save":
        act(() => result.current.handleApply());
        break;
      case "deliverToHost":
        deliverToHost();
        break;
      case "deliverToWebview":
        deliverToWebview();
        break;
    }
  }
  // すべて送り終え、届き終えるまで進める
  act(() => result.current.handleApply());
  while (toHost.length > 0 || toWebview.length > 0) {
    deliverToHost();
    deliverToWebview();
  }
  const screen = result.current.markdown;
  unmount();
  return { document, screen, saved, marks };
}

describe("編集と外部の変更の行き違い", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("どの順で届いても、画面と文書が一致し、どちらの変更も残ること", () => {
    fc.assert(
      fc.property(fc.array(operationArbitrary, { maxLength: 30 }), (operations) => {
        const { document, screen, marks } = run(operations);
        expect(screen).toBe(document);
        for (const mark of marks) {
          expect(document.split(mark)).toHaveLength(2);
        }
      }),
      { numRuns: 300 }
    );
  });

  it("送った編集と外部の変更が行き違っても、保存した内容に両方が入ること", () => {
    const { saved, screen } = run([
      { kind: "type", line: 0 },
      { kind: "flush" },
      { kind: "external", line: 1 },
      { kind: "deliverToHost" },
      { kind: "deliverToWebview" },
    ]);
    expect(saved).toContain("line0<0>");
    expect(saved).toContain("line3<2>");
    expect(screen).toBe(saved);
  });
});
