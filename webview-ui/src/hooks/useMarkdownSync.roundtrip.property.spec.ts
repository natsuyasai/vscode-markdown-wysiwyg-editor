import { Crepe } from "@milkdown/crepe";
import { editorViewCtx, remarkStringifyOptionsCtx } from "@milkdown/kit/core";
import { replaceAll } from "@milkdown/utils";
import { act, renderHook } from "@testing-library/react";
import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { htmlBlockSchema, htmlSchema } from "@/components/MilkdownEditor/htmlPlugin";
import { createRemarkStringifyOptions } from "@/components/MilkdownEditor/remarkConfig";
import { useMarkdownSync } from "@/hooks/useMarkdownSync";
import { vscode } from "@/utilities/vscode";

/**
 * 実際のエディタ（Crepe）に読み込ませて編集し、保存されるテキストを検証するプロパティベーステスト。
 *
 * - 編集していなければ、保存するテキストは元のテキストと完全に一致する
 * - 1つの段落の末尾に入力したら、変わるのは入力した文字だけである
 * - どのブロックに入力しても、ほかのブロックと空行は1文字も変わらない
 * - 空の段落を足しただけなら、元のテキストのままである
 */

/** 編集の対象にする段落。エディタが出力し直しても記法が変わらないものにする */
const EDITABLE = [
  "plain",
  "use `<br>` and `a&nbsp;b`",
  "x<br>y<br />z",
  "a&nbsp;b",
  "one  \ntwo",
  "back\\\\\nslash",
];

/** エディタが出力し直すと記法・行数・内容が変わるブロック */
const OTHERS = [
  "Title\n=====",
  "Sub\n---",
  "* a\n* b",
  "1) a\n2) b",
  "+ a\n\n  <br>\n\n+ b",
  "- a\n-\n- b",
  // 字下げコードは続くと1つのブロックになるため、段落で始める
  "code:\n\n    ls -l \\\n\n\n    a<br>b",
  '~~~bash\nls -l \\\n  -a\n\n\n\n<br />\n\necho "a&nbsp;b<br>c"\n~~~',
  "|a|b|\n|---|:-:|\n|1|x<br>y|\n|&nbsp;||",
  '![my alt](a%20b.png "ttl")',
  "<br>",
  "<br />",
  "&nbsp;",
  "one\n<br />\ntwo",
  "a\\\nb_c_d",
  "***",
  "> q\n>\n> <br>\n>\n> * r",
  "<div>\n<br>\n</div>",
  "<!-- c -->",
  "see [x][ref]\n\n[ref]: http://example.com",
  "__s__ and _e_ \u00A0 z",
];

const documentArbitrary = fc
  .record({
    leading: fc.integer({ min: 0, max: 2 }),
    blocks: fc.array(
      fc.record({
        text: fc.oneof(fc.constantFrom(...EDITABLE), fc.constantFrom(...OTHERS)),
        gap: fc.constantFrom("\n\n", "\n\n\n\n"),
      }),
      { maxLength: 6 }
    ),
    target: fc.constantFrom(...EDITABLE),
    at: fc.nat(),
    trailing: fc.integer({ min: 0, max: 2 }),
  })
  .map(({ leading, blocks, target, at, trailing }) => {
    const index = at % (blocks.length + 1);
    const all = blocks.toSpliced(index, 0, { text: `${target} TARGET`, gap: "\n\n" });
    // 先頭の空行、ブロック、間の空行、ブロック、…、末尾の改行の順に並べる
    return [
      "\n".repeat(leading),
      ...all.flatMap(({ text, gap }) => [text, gap]).slice(0, -1),
      "\n".repeat(trailing),
    ];
  });

// 実際のエディタを動かすため、並列実行中は既定の5秒を超えることがある
describe("実際のエディタを通した保存のプロパティ", { timeout: 60_000 }, () => {
  let crepe: Crepe;

  beforeAll(async () => {
    const observer = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    };
    vi.stubGlobal("IntersectionObserver", observer);
    vi.stubGlobal("ResizeObserver", observer);
    crepe = new Crepe({ root: document.body.appendChild(document.createElement("div")) });
    crepe.editor
      .use(htmlSchema)
      .use(htmlBlockSchema)
      .config((ctx) => {
        const options = createRemarkStringifyOptions();
        ctx.update(remarkStringifyOptionsCtx, (previous) => ({
          ...previous,
          ...options,
          handlers: { ...previous.handlers, ...options.handlers },
        }));
      });
    await crepe.create();
  });

  afterAll(async () => {
    await crepe.destroy();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** originalを開き、editで編集してから保存したときに送られるテキスト */
  function save(original: string, edit: () => void): string {
    const sent: { type: string; payload: string }[] = [];
    vi.spyOn(vscode, "postMessage").mockImplementation((message) => {
      sent.push(message as unknown as { type: string; payload: string });
    });
    crepe.editor.action(replaceAll(original, true));
    const { result, unmount } = renderHook(() => useMarkdownSync());
    act(() => result.current.updateMarkdownFromExtension(original));
    act(() => result.current.handleBaselineLoaded(crepe.getMarkdown()));
    edit();
    act(() => result.current.setMarkdown(crepe.getMarkdown()));
    act(() => result.current.handleApply());
    unmount();
    return sent.at(-1)?.payload ?? "";
  }

  function targetEnd(): number {
    const { doc } = crepe.editor.action((ctx) => ctx.get(editorViewCtx).state);
    let end = -1;
    doc.descendants((node, position) => {
      if (node.isTextblock && node.textContent.endsWith("TARGET")) {
        end = position + node.nodeSize - 1;
      }
    });
    return end;
  }

  it("編集していなければ、元のテキストと完全に一致する", () => {
    fc.assert(
      fc.property(documentArbitrary, (parts) => {
        const original = parts.join("");
        expect(save(original, () => undefined)).toBe(original);
      })
    );
  });

  it("段落の末尾に入力したら、入力した文字だけが変わる", () => {
    fc.assert(
      fc.property(documentArbitrary, (parts) => {
        const original = parts.join("");
        const saved = save(original, () => {
          crepe.editor.action((ctx) => {
            const view = ctx.get(editorViewCtx);
            view.dispatch(view.state.tr.insertText("!", targetEnd()));
          });
        });
        expect(saved).toBe(original.replace("TARGET", "TARGET!"));
      }),
      { numRuns: 100 }
    );
  });

  it("どのブロックに入力しても、ほかのブロックと空行は1文字も変わらない", () => {
    fc.assert(
      fc.property(documentArbitrary, fc.nat(), (parts, seed) => {
        const saved = save(parts.join(""), () => {
          crepe.editor.action((ctx) => {
            const { state, dispatch } = ctx.get(editorViewCtx);
            const ends: number[] = [];
            state.doc.descendants((node, position) => {
              if (node.isTextblock && node.textContent !== "") {
                ends.push(position + node.nodeSize - 1);
              }
            });
            dispatch(state.tr.insertText("!EDITED", ends[seed % ends.length]));
          });
        });
        expect(saved).toContain("!EDITED");
        const changedParts = parts.filter((part, i) => {
          const before = parts.slice(0, i).join("");
          const after = parts.slice(i + 1).join("");
          return part !== "" && saved.startsWith(before) && saved.endsWith(after);
        });
        expect(changedParts, `保存されたテキスト: ${JSON.stringify(saved)}`).not.toEqual([]);
      }),
      { numRuns: 100 }
    );
  });

  it("段落の後ろに空の段落を足しただけなら、元のテキストのままである", () => {
    fc.assert(
      fc.property(documentArbitrary, (parts) => {
        const original = parts.join("");
        const saved = save(original, () => {
          crepe.editor.action((ctx) => {
            const { state, dispatch } = ctx.get(editorViewCtx);
            dispatch(state.tr.insert(targetEnd() + 1, state.schema.nodes.paragraph.create()));
          });
        });
        expect(saved).toBe(original);
      })
    );
  });
});
