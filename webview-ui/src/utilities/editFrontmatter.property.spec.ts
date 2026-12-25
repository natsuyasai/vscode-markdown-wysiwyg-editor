import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  addFrontmatterItem,
  addFrontmatterRow,
  getFrontmatterTable,
  removeFrontmatterItem,
  removeFrontmatterRow,
  renameFrontmatterKey,
  setFrontmatterItem,
  setFrontmatterValue,
} from "@/utilities/editFrontmatter";
import type { FrontmatterEditResult } from "@/utilities/editFrontmatter";
import { splitFrontmatter } from "@/utilities/parseFrontmatter";

/**
 * editFrontmatter のプロパティベーステスト。
 *
 * 文書を「行のかたまり」の列として組み立て、書いた値を組み立て側で持つ。検証する性質:
 * 1. 編集は必ず成功し、読み直すと狙った値だけが変わっている
 * 2. 対象外のかたまり（コメントや空行を含む）は、文字列として1文字も変わらない
 */

interface Block {
  source: string;
  value: unknown;
}

const wordArb = fc.stringMatching(/^[a-z]{1,5}$/).map((word) => `w${word}`);
const trailingArb = fc.constantFrom("", "  ", " # note", "   # a: b, [c]");

const scalarArb: fc.Arbitrary<Block> = fc.oneof(
  wordArb.map((word) => ({ source: word, value: word })),
  wordArb.map((word) => ({ source: `'${word}: #'`, value: `${word}: #` })),
  wordArb.map((word) => ({ source: `"${word}\\t"`, value: `${word}\t` })),
  fc.integer({ min: -999, max: 999 }).map((n) => ({ source: String(n), value: n })),
  fc.constantFrom(
    { source: "1.50", value: 1.5 },
    { source: "true", value: true },
    { source: "2024-01-01", value: "2024-01-01" },
    { source: "~", value: null }
  )
);

const scalarRowArb: fc.Arbitrary<Block> = fc.oneof(
  fc
    .tuple(scalarArb, trailingArb)
    .map(([{ source, value }, trailing]) => ({ source: ` ${source}${trailing}`, value })),
  trailingArb.map((trailing) => ({ source: trailing, value: null }))
);

const flowListArb: fc.Arbitrary<Block> = fc
  .tuple(
    fc.array(scalarArb, { maxLength: 4 }),
    fc.constantFrom(", ", ",", " , ", ",\n    ", ", # x\n    "),
    fc.constantFrom("", " "),
    trailingArb
  )
  .map(([items, separator, padding, trailing]) => ({
    source: ` [${padding}${items.map(({ source }) => source).join(separator)}${padding}]${trailing}`,
    value: items.map(({ value }) => value),
  }));

const blockListArb: fc.Arbitrary<Block> = fc
  .tuple(
    fc.array(scalarRowArb, { minLength: 1, maxLength: 4 }),
    fc.constantFrom("", "  "),
    fc.constantFrom("\n", "\n\n", "\n  # between\n"),
    trailingArb
  )
  .map(([items, indent, separator, trailing]) => ({
    source: `${trailing}\n${items.map(({ source }) => `${indent}-${source}`).join(separator)}`,
    value: items.map(({ value }) => value),
  }));

const listRowArb = fc.oneof(flowListArb, blockListArb);

const complexRowArb: fc.Arbitrary<Block> = fc.constantFrom(
  { source: " |\n  a\n\n  # b", value: "a\n\n# b\n" },
  { source: " >-\n  a\n  b", value: "a b" },
  { source: " # c\n  x:\n    - y: 1 # d", value: { x: [{ y: 1 }] } },
  { source: " {x: 1}", value: { x: 1 } },
  { source: " &anchor v", value: "v" }
);

const anyRowArb = fc.oneof(scalarRowArb, listRowArb, complexRowArb);

/** 入力欄に入りうる文字列。YAMLで意味を持つ文字を多めに混ぜる */
const inputArb = fc.oneof(
  fc.string({ unit: "grapheme", maxLength: 12 }),
  fc.string({ unit: fc.constantFrom(..."ab1 :#-?,[]{}&*!|>'\"%@`~.\\\n\t"), maxLength: 8 }),
  fc.constantFrom("", "null", "true", "0x1F", "1e3", ".nan", "---", "...", "<<", "[a, b]")
);

interface Scenario {
  yaml: string;
  /** 対象の行の前後にある、変わってはいけない文字列 */
  before: string;
  after: string;
  targetIndex: number;
  blocks: Block[];
}

/** 対象の行の前後に任意の行を並べた文書。キーは k0, k1, … とする */
function scenarioArb(targetArb: fc.Arbitrary<Block>): fc.Arbitrary<Scenario> {
  return fc
    .tuple(
      fc.array(anyRowArb, { maxLength: 3 }),
      targetArb,
      fc.array(anyRowArb, { maxLength: 3 }),
      fc.constantFrom("", "\n", "\n# comment", "\n\n# comment\n")
    )
    .map(([beforeRows, target, afterRows, gap]) => {
      const blocks = [...beforeRows, target, ...afterRows];
      const lines = blocks.map(({ source }, index) => `k${index}:${source}${gap}`);
      const targetIndex = beforeRows.length;
      return {
        yaml: lines.join("\n"),
        before: lines
          .slice(0, targetIndex)
          .map((line) => `${line}\n`)
          .join(""),
        after:
          gap +
          lines
            .slice(targetIndex + 1)
            .map((line) => `\n${line}`)
            .join(""),
        targetIndex,
        blocks,
      };
    });
}

function read(yaml: string): [string, unknown][] {
  const markdown = `---\n${yaml}\n---\n`;
  const { raw, data } = splitFrontmatter(markdown);
  expect(raw).toBe(markdown);
  return Object.entries(data ?? {});
}

function expectedEntries({ blocks }: Scenario): [string, unknown][] {
  return blocks.map(({ value }, index) => [`k${index}`, value]);
}

function yamlOf(result: FrontmatterEditResult): string {
  if (!result.ok) {
    throw new Error(`編集に失敗した: ${result.reason}`);
  }
  return result.yaml;
}

function expectSurroundingsKept(yaml: string, { before, after }: Scenario) {
  expect(yaml.startsWith(before)).toBe(true);
  expect(yaml.endsWith(after)).toBe(true);
}

/** 対象の行以外の値が、組み立てたときの値のまま読めることを確かめ、対象の値を返す */
function readTarget(yaml: string, scenario: Scenario): unknown {
  const { targetIndex } = scenario;
  const entries = read(yaml);
  const expected = expectedEntries(scenario);
  const target = entries[targetIndex];
  expected[targetIndex] = target;
  expect(entries).toEqual(expected);
  expect(target[0]).toBe(`k${targetIndex}`);
  return target[1];
}

function listOf({ blocks, targetIndex }: Scenario): unknown[] {
  const { value } = blocks[targetIndex];
  return Array.isArray(value) ? value : [];
}

describe("editFrontmatter プロパティ", () => {
  it("組み立てた文書の値を、そのまま表の行として読める", () => {
    fc.assert(
      fc.property(scenarioArb(fc.oneof(scalarRowArb, listRowArb)), (scenario) => {
        const { blocks, targetIndex, yaml } = scenario;
        expect(read(yaml)).toEqual(expectedEntries(scenario));
        const row = getFrontmatterTable(yaml).rows[targetIndex];
        const value =
          row.kind === "list" ? row.items.map((item) => item.value) : "value" in row && row.value;
        expect(value).toEqual(blocks[targetIndex].value);
      })
    );
  });

  it("1つの値を変えると、その値だけが変わり、文字列だった値は入力どおりの文字列になる", () => {
    fc.assert(
      fc.property(scenarioArb(scalarRowArb), inputArb, (scenario, text) => {
        const { blocks, targetIndex, yaml } = scenario;
        const edited = yamlOf(setFrontmatterValue(yaml, targetIndex, text));
        expectSurroundingsKept(edited, scenario);
        const value = readTarget(edited, scenario);
        if (typeof blocks[targetIndex].value === "string") {
          expect(value).toBe(text);
        }
      })
    );
  });

  it("配列の1要素を変えると、その要素だけが変わる", () => {
    fc.assert(
      fc.property(scenarioArb(listRowArb), fc.nat(), inputArb, (scenario, seed, text) => {
        const list = listOf(scenario);
        fc.pre(list.length > 0);
        const item = seed % list.length;
        const { targetIndex, yaml } = scenario;
        const edited = yamlOf(setFrontmatterItem(yaml, targetIndex, item, text));
        expectSurroundingsKept(edited, scenario);
        const value = readTarget(edited, scenario) as unknown[];
        expect(value).toHaveLength(list.length);
        expect(value.toSpliced(item, 1)).toEqual(list.toSpliced(item, 1));
        if (typeof list[item] === "string") {
          expect(value[item]).toBe(text);
        }
      })
    );
  });

  it("配列に要素を足すと末尾に1つ増え、消すとその要素だけがなくなる", () => {
    fc.assert(
      fc.property(scenarioArb(listRowArb), fc.nat(), inputArb, (scenario, seed, text) => {
        const list = listOf(scenario);
        const { targetIndex, yaml } = scenario;

        const added = yamlOf(addFrontmatterItem(yaml, targetIndex, text));
        expectSurroundingsKept(added, scenario);
        const addedValue = readTarget(added, scenario) as unknown[];
        expect(addedValue).toHaveLength(list.length + 1);
        expect(addedValue.slice(0, -1)).toEqual(list);

        if (list.length > 0) {
          const item = seed % list.length;
          const removed = yamlOf(removeFrontmatterItem(yaml, targetIndex, item));
          expectSurroundingsKept(removed, scenario);
          expect(readTarget(removed, scenario)).toEqual(list.toSpliced(item, 1));
        }
      })
    );
  });

  it("キー名を変えると、値も順序も保ったままキー名だけが変わる", () => {
    fc.assert(
      fc.property(scenarioArb(anyRowArb), inputArb, (scenario, input) => {
        // 整数のキーはオブジェクトの先頭に並び替わり、順序を比べられない
        const name = `x${input.trimEnd()}`;
        const { blocks, targetIndex, yaml } = scenario;
        const renamed = yamlOf(renameFrontmatterKey(yaml, targetIndex, name));
        const rest = blocks[targetIndex].source + scenario.after;
        expect(renamed.startsWith(scenario.before)).toBe(true);
        expect(renamed.endsWith(`:${rest}`)).toBe(true);
        const expected = expectedEntries(scenario);
        expected[targetIndex][0] = name;
        expect(read(renamed)).toEqual(expected);
      })
    );
  });

  it("行を足すと最後に1つ増え、その行を消すと元の文字列に戻る", () => {
    fc.assert(
      fc.property(scenarioArb(anyRowArb), inputArb, inputArb, (scenario, input, text) => {
        const name = `x${input.trimEnd()}`;
        const added = yamlOf(addFrontmatterRow(scenario.yaml, name, text));
        const entries = read(added);
        expect(entries.slice(0, -1)).toEqual(expectedEntries(scenario));
        expect(entries.at(-1)?.[0]).toBe(name);
        expect(yamlOf(removeFrontmatterRow(added, scenario.blocks.length))).toBe(scenario.yaml);
      })
    );
  });

  it("行を消すと、その行だけがなくなる", () => {
    fc.assert(
      fc.property(scenarioArb(anyRowArb), (scenario) => {
        const { targetIndex, yaml, before, after, blocks } = scenario;
        fc.pre(blocks.length > 1);
        const removed = yamlOf(removeFrontmatterRow(yaml, targetIndex));
        const isLastLine = after === "";
        expect(removed).toBe(isLastLine ? before.slice(0, -1) : before + after.slice(1));
        expect(read(removed)).toEqual(expectedEntries(scenario).toSpliced(targetIndex, 1));
      })
    );
  });
});
