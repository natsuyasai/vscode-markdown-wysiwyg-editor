import { describe, expect, it, vi } from "vitest";
import {
  addFrontmatterItem,
  addFrontmatterRow,
  getFrontmatterTable,
  getFrontmatterYaml,
  removeFrontmatterItem,
  removeFrontmatterRow,
  renameFrontmatterKey,
  replaceFrontmatterYaml,
  setFrontmatterItem,
  setFrontmatterValue,
  validateFrontmatterYaml,
} from "@/utilities/editFrontmatter";
import type { FrontmatterEditResult } from "@/utilities/editFrontmatter";

const ok = (yaml: string): FrontmatterEditResult => ({ ok: true, yaml });
const unsupported: FrontmatterEditResult = { ok: false, reason: "unsupported" };

describe("getFrontmatterTable", () => {
  it("単純な値を、元の型と入力欄に出す文字列を持つ行にする", () => {
    const { rows } = getFrontmatterTable('title: Hello\nver: 1.0\ndraft: true\nid: "1"\nempty:');
    expect(rows).toEqual(
      [
        { key: "title", value: "Hello", text: "Hello" },
        { key: "ver", value: 1, text: "1.0" },
        { key: "draft", value: true, text: "true" },
        { key: "id", value: "1", text: "1" },
        { key: "empty", value: null, text: "" },
      ].map((row) => ({ ...row, kind: "scalar", canRename: true, canRemove: true }))
    );
  });

  it("単純な値だけの配列は、要素ごとの値を持つ行にする", () => {
    const { rows } = getFrontmatterTable("a: [x, 1]\nb:\n  - y\n  - true\nc: []");
    expect(rows).toMatchObject([
      {
        kind: "list",
        items: [
          { value: "x", text: "x" },
          { value: 1, text: "1" },
        ],
      },
      {
        kind: "list",
        items: [
          { value: "y", text: "y" },
          { value: true, text: "true" },
        ],
      },
      { kind: "list", items: [] },
    ]);
  });

  it.each([
    ["ネストしたマッピング", "k:\n  x: 1", '{"x":1}'],
    ["マッピングを含む配列", "k:\n  - x: 1", '{"x":1}'],
    ["配列の配列", "k: [[a]]", "a"],
    ["ブロックスカラー（|）", "k: |\n  a\n  b", "a\nb\n"],
    ["ブロックスカラー（>-）", "k: >-\n  a\n  b", "a b"],
    ["改行を含む文字列", 'k: "a\\nb"', "a\nb"],
    ["改行を含む要素を持つ配列", 'k: ["a\\nb"]', "a\nb"],
    ["アンカー付きの値", "k: &x v", "v"],
    ["タグ付きの値", "k: !!str 1", "1"],
    ["値のない明示的なキー", "? k", ""],
  ])("%sは読み取り専用にする", (_name, yaml, text) => {
    expect(getFrontmatterTable(yaml).rows).toMatchObject([{ key: "k", kind: "readonly", text }]);
  });

  it("エイリアスは読み取り専用にし、参照されているアンカーを持つ行は削除できない", () => {
    expect(getFrontmatterTable("a: &x v\nb: *x").rows).toMatchObject([
      { kind: "readonly", canRemove: false },
      { kind: "readonly", text: "v", canRemove: true },
    ]);
  });

  it.each([
    ["全体がフロー記法のマッピング", "{k: 1}"],
    ["文書の区切りがある", "---\nk: 1"],
    ["文書の終端がある", "k: 1\n..."],
  ])("%s場合は、行の追加も編集もできない", (_name, yaml) => {
    expect(getFrontmatterTable(yaml)).toEqual({
      rows: [{ key: "k", kind: "readonly", text: "1", canRename: false, canRemove: false }],
      canAddRow: false,
    });
  });

  it("空の内容には行がなく、行を追加できる", () => {
    expect(getFrontmatterTable("")).toEqual({ rows: [], canAddRow: true });
  });

  it("YAMLとして読めない内容には行がなく、行を追加できない", () => {
    expect(getFrontmatterTable("a: [1")).toEqual({ rows: [], canAddRow: false });
  });
});

describe("setFrontmatterValue", () => {
  it("対象の値だけを差し替え、コメント・空白・引用符を保つ", () => {
    const yaml = "# head\na:   old   # note\nb: 'x'\n\nc: [ 1,2 ]\n# tail";
    expect(setFrontmatterValue(yaml, 0, "new")).toEqual(
      ok("# head\na:   new   # note\nb: 'x'\n\nc: [ 1,2 ]\n# tail")
    );
    expect(setFrontmatterValue(yaml, 1, "it's")).toEqual(
      ok("# head\na:   old   # note\nb: 'it''s'\n\nc: [ 1,2 ]\n# tail")
    );
  });

  it("表示と同じ文字列を渡したときは何も変えない", () => {
    expect(setFrontmatterValue("a: 0x10", 0, "0x10")).toEqual(ok("a: 0x10"));
    expect(setFrontmatterValue("a: ~", 0, "")).toEqual(ok("a: ~"));
  });

  it.each([
    ["数値に見える文字列", "123", '"123"'],
    ["真偽値に見える文字列", "true", '"true"'],
    ["nullに見える文字列", "null", '"null"'],
    ["空文字列", "", '""'],
    ["コロンと空白", "a: b", '"a: b"'],
    ["コメントに見える部分", "a #b", '"a #b"'],
    ["先頭の記号", "*x", '"*x"'],
    ["先頭の@", "@x", '"@x"'],
    ["先頭の角括弧", "[x]", '"[x]"'],
    ["前後の空白", " x ", '" x "'],
    ["改行", "a\nb", '"a\\nb"'],
    ["引用符が要らない記号", "a:b#c, d", "a:b#c, d"],
    ["日付", "2024-01-02", "2024-01-02"],
  ])("元が文字列なら文字列のまま保つ（%s）", (_name, text, written) => {
    expect(setFrontmatterValue("k: v # c", 0, text)).toEqual(ok(`k: ${written} # c`));
  });

  it.each([
    ["1", "2.50", "2.50"],
    ["1", " 2 ", "2"],
    ["1", "abc", "abc"],
    ["1", "true", '"true"'],
    ["1", "", '""'],
    ["true", "False", "False"],
    ["true", "1", '"1"'],
  ])("元が数値・真偽値（%s）のとき、%sは%sと書く", (before, text, written) => {
    expect(setFrontmatterValue(`k: ${before}`, 0, text)).toEqual(ok(`k: ${written}`));
  });

  it.each([
    ["k:", "1", "k: 1"],
    ["k: ", "x", "k: x"],
    ["k: # note", "x", "k: x # note"],
    ["k: ~", "[a, b]", "k: [a, b]"],
    ["k:\nz: 1", "a: b", 'k: "a: b"\nz: 1'],
  ])("値のない %j に %s を入れると、通常のYAMLとして解釈する", (yaml, text, expected) => {
    expect(setFrontmatterValue(yaml, 0, text)).toEqual(ok(expected));
  });

  it("複数行にわたる引用符なしの文字列は、全体を差し替える", () => {
    expect(setFrontmatterValue("a: x\n  y\nb: 1", 0, "z")).toEqual(ok("a: z\nb: 1"));
  });

  it("採用しなかった書き方について、YAMLの警告を出さない", () => {
    const warn = vi.spyOn(process, "emitWarning").mockImplementation(() => undefined);
    try {
      expect(setFrontmatterValue("a: x", 0, "!foo bar")).toEqual(ok('a: "!foo bar"'));
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("単純な値でない行と、存在しない行は変更できない", () => {
    expect(setFrontmatterValue("a: {x: 1}", 0, "z")).toEqual(unsupported);
    expect(setFrontmatterValue("a: [x]", 0, "z")).toEqual(unsupported);
    expect(setFrontmatterValue("a: 1", 1, "z")).toEqual(unsupported);
    expect(setFrontmatterValue("a: 1", -1, "z")).toEqual(unsupported);
  });
});

describe("setFrontmatterItem", () => {
  it("対象の要素だけを差し替え、配列の書式とコメントを保つ", () => {
    expect(setFrontmatterItem("t: [ a,'b' , 1 ] # c", 0, 1, "x")).toEqual(
      ok("t: [ a,'x' , 1 ] # c")
    );
    expect(setFrontmatterItem("t:\n- a # 1\n\n-   b # 2\nu: 1", 0, 1, "x")).toEqual(
      ok("t:\n- a # 1\n\n-   x # 2\nu: 1")
    );
  });

  it("元の型を保ち、配列の中で区切りになる文字は引用符で囲む", () => {
    expect(setFrontmatterItem("t: [a, 1]", 0, 0, "1")).toEqual(ok('t: ["1", 1]'));
    expect(setFrontmatterItem("t: [a, 1]", 0, 1, "2")).toEqual(ok("t: [a, 2]"));
    expect(setFrontmatterItem("t: [a, 1]", 0, 0, "x, y")).toEqual(ok('t: ["x, y", 1]'));
    expect(setFrontmatterItem("t:\n  - a", 0, 0, "x, y")).toEqual(ok("t:\n  - x, y"));
  });

  it("値のない要素に書き足せる。配列に見える入力は文字列にする", () => {
    expect(setFrontmatterItem("t:\n  -\n  - b", 0, 0, "x")).toEqual(ok("t:\n  - x\n  - b"));
    expect(setFrontmatterItem("t:\n  - # c\n  - b", 0, 0, "[x]")).toEqual(
      ok('t:\n  - "[x]" # c\n  - b')
    );
  });

  it("配列でない行と、存在しない要素は変更できない", () => {
    expect(setFrontmatterItem("t: a", 0, 0, "x")).toEqual(unsupported);
    expect(setFrontmatterItem("t: [a]", 0, 1, "x")).toEqual(unsupported);
  });
});

describe("addFrontmatterItem", () => {
  it.each([
    ["フロー配列", "t: [a, 'b' ] # c", "t: [a, 'b', x ] # c"],
    ["末尾にカンマのあるフロー配列", "t: [a,]", "t: [a, x,]"],
    ["空のフロー配列", "t: []", "t: [x]"],
    ["複数行のフロー配列", "t: [\n  a, # 1\n  b # 2\n]", "t: [\n  a, # 1\n  b, x # 2\n]"],
    ["ブロック配列", "t:\n  - a\n  - b # c\n# d\nu: 1", "t:\n  - a\n  - b # c\n  - x\n# d\nu: 1"],
    ["字下げのないブロック配列", "t:\n- a\nu: 1", "t:\n- a\n- x\nu: 1"],
    ["値のない要素で終わる配列", "t:\n  - a\n  - # c\n\nu: 1", "t:\n  - a\n  - # c\n  - x\n\nu: 1"],
  ])("%sの末尾に、同じ書式で要素を足す", (_name, yaml, expected) => {
    expect(addFrontmatterItem(yaml, 0, "x")).toEqual(ok(expected));
  });

  it("入力は通常のYAMLとして解釈し、解釈できなければ文字列にする", () => {
    expect(addFrontmatterItem("t: [a]", 0, "1")).toEqual(ok("t: [a, 1]"));
    expect(addFrontmatterItem("t: [a]", 0, "[x]")).toEqual(ok('t: [a, "[x]"]'));
    expect(addFrontmatterItem("t: [a]", 0, "")).toEqual(ok('t: [a, ""]'));
    expect(addFrontmatterItem("t:\n  - a", 0, "")).toEqual(ok('t:\n  - a\n  - ""'));
  });

  it("配列でない行には足せない", () => {
    expect(addFrontmatterItem("t: a", 0, "x")).toEqual(unsupported);
  });
});

describe("removeFrontmatterItem", () => {
  it.each([
    ["フロー配列の先頭", "t: [a, b, c]", 0, "t: [b, c]"],
    ["フロー配列の途中", "t: [ a,b , c ]", 1, "t: [ a,c ]"],
    ["フロー配列の末尾", "t: [a, b ] # c", 1, "t: [a ] # c"],
    ["末尾にカンマのあるフロー配列の末尾", "t: [a, b,]", 1, "t: [a,]"],
    ["複数行のフロー配列の途中", "t: [\n  a,\n  b,\n  c\n]", 1, "t: [\n  a,\n  c\n]"],
    ["コメントの後ろにある末尾", "t: [\n  a, # 1\n  b\n]", 1, "t: [\n  a, # 1\n]"],
    ["直後にコメントのあるフロー配列の先頭", "t: [a, # 1\n  b]", 0, "t: [ # 1\n  b]"],
    ["ブロック配列の先頭", "t: # 0\n  - a # 1\n  - b", 0, "t: # 0\n  - b"],
    ["ブロック配列の末尾（文書の末尾）", "t:\n  - a\n  - b # c", 1, "t:\n  - a"],
    ["値のない要素", "t:\n  - a\n  - # c\n  - b", 1, "t:\n  - a\n  - b"],
  ])("%sの要素だけを消す", (_name, yaml, item, expected) => {
    expect(removeFrontmatterItem(yaml, 0, item)).toEqual(ok(expected));
  });

  it.each([
    ["t: [a] # c", "t: [] # c"],
    ["t: [ a, ]", "t: []"],
    ["t: # c\n  - a\nu: 1", "t: [] # c\nu: 1"],
    ["t:\n  - a", "t: []"],
  ])("最後の1要素を消すと空の配列にする（%j）", (yaml, expected) => {
    expect(removeFrontmatterItem(yaml, 0, 0)).toEqual(ok(expected));
  });

  it("配列でない行と、存在しない要素は消せない", () => {
    expect(removeFrontmatterItem("t: a", 0, 0)).toEqual(unsupported);
    expect(removeFrontmatterItem("t: [a]", 0, 1)).toEqual(unsupported);
  });
});

describe("renameFrontmatterKey", () => {
  it("キー名だけを差し替え、値・コメント・引用符を保つ", () => {
    expect(renameFrontmatterKey("a :  1 # c\n'b': |\n  x", 0, "z")).toEqual(
      ok("z :  1 # c\n'b': |\n  x")
    );
    expect(renameFrontmatterKey("a: 1\n'b': |\n  x", 1, "z")).toEqual(ok("a: 1\n'z': |\n  x"));
  });

  it.each([
    ["a: b", '"a: b"'],
    ["#a", '"#a"'],
    ["- a", '"- a"'],
    ["null", '"null"'],
    ["0x10", '"0x10"'],
    ["123", "123"],
    ["2024-01-01", "2024-01-01"],
    ["my key", "my key"],
    [" trimmed ", "trimmed"],
  ])("キー名 %j は %s と書く", (name, written) => {
    expect(renameFrontmatterKey("k: v", 0, name)).toEqual(ok(`${written}: v`));
  });

  it("空のキー名と、ほかの行と重なるキー名は拒否する", () => {
    expect(renameFrontmatterKey("a: 1", 0, " ")).toEqual({ ok: false, reason: "empty-key" });
    expect(renameFrontmatterKey("a: 1\n2: x", 0, "2")).toEqual({
      ok: false,
      reason: "duplicate-key",
    });
  });

  it("同じキー名を渡したときは何も変えない", () => {
    expect(renameFrontmatterKey("a: 1", 0, "a")).toEqual(ok("a: 1"));
  });

  it("明示的なキー（?）と、存在しない行は変更できない", () => {
    expect(renameFrontmatterKey("? a\n: 1", 0, "b")).toEqual(unsupported);
    expect(renameFrontmatterKey("a: 1", 1, "b")).toEqual(unsupported);
  });
});

describe("addFrontmatterRow", () => {
  it.each([
    ["空の内容", "", "k: v"],
    ["1行の内容", "a: 1", "a: 1\nk: v"],
    ["行末のコメント", "a: 1 # c", "a: 1 # c\nk: v"],
    ["値のない最終行", "a: # c", "a: # c\nk: v"],
    ["末尾のコメントと空行", "a: 1\n\n# tail\n", "a: 1\nk: v\n\n# tail\n"],
    ["ブロックスカラーの最終行", "a: |\n  x\n  # y", "a: |\n  x\n  # y\nk: v"],
    ["ネストした最終行", "a:\n  b:\n    - c:\n", "a:\n  b:\n    - c:\nk: v\n"],
    ["字下げされた内容", "  a: 1", "  a: 1\n  k: v"],
  ])("%sの、最後の項目の後ろに足す", (_name, yaml, expected) => {
    expect(addFrontmatterRow(yaml, "k", "v")).toEqual(ok(expected));
  });

  it.each([
    ["", "k:"],
    ["1", "k: 1"],
    ['"1"', 'k: "1"'],
    ["[a, 1]", "k: [a, 1]"],
    ["a: b", 'k: "a: b"'],
    ["# a", 'k: "# a"'],
    ["{a: 1}", 'k: "{a: 1}"'],
    ["&a b", 'k: "&a b"'],
    ["|", 'k: "|"'],
    ["a # b", 'k: "a # b"'],
  ])("値 %j は通常のYAMLとして解釈し、単純な値と配列以外は文字列にする", (text, line) => {
    expect(addFrontmatterRow("", "k", text)).toEqual(ok(line));
  });

  it("引用が必要なキー名は引用符で囲む", () => {
    expect(addFrontmatterRow("a: 1", "b: c", "1")).toEqual(ok('a: 1\n"b: c": 1'));
  });

  it("空のキー名・重複するキー名・追加できない形は拒否する", () => {
    expect(addFrontmatterRow("a: 1", "", "1")).toEqual({ ok: false, reason: "empty-key" });
    expect(addFrontmatterRow("a: 1", "a", "1")).toEqual({ ok: false, reason: "duplicate-key" });
    expect(addFrontmatterRow("{a: 1}", "b", "1")).toEqual(unsupported);
  });
});

describe("removeFrontmatterRow", () => {
  it.each([
    ["先頭の行", "a: 1 # c\nb: 2", 0, "b: 2"],
    ["行コメント付きの最終行", "a: 1\nb: 2 # c", 1, "a: 1"],
    ["末尾にコメントのある最終行", "a: 1\nb: 2\n# tail", 1, "a: 1\n# tail"],
    ["ネストした行", "a:\n  b:\n    - c # x\n\n# next\nd: 1", 0, "\n# next\nd: 1"],
    ["ブロックスカラーの行", "a: |\n  x\n\n  # y\nb: 1", 0, "b: 1"],
    ["値のない要素で終わる、字下げのない配列の行", "a:\n-\nb: 1", 0, "b: 1"],
    ["値のない行", "a: # c\nb: 1", 0, "b: 1"],
    ["複数行のフロー配列の行", "a: [\n  x, # c\n]\nb: 1", 0, "b: 1"],
    ["明示的なキーの行", "? a\n: 1\nb: 1", 0, "b: 1"],
    ["値もない明示的なキーの行", "? a\nb: 1", 0, "b: 1"],
  ])("%sだけを消す", (_name, yaml, row, expected) => {
    expect(removeFrontmatterRow(yaml, row)).toEqual(ok(expected));
  });

  it("最後の1行を消すと、コメントが残っていても空にする", () => {
    expect(removeFrontmatterRow("# head\na: 1\n# tail", 0)).toEqual(ok(""));
  });

  it("参照されているアンカーを持つ行と、存在しない行は消せない", () => {
    expect(removeFrontmatterRow("a: &x v\nb: *x", 0)).toEqual(unsupported);
    expect(removeFrontmatterRow("a: 1", 1)).toEqual(unsupported);
  });
});

describe("validateFrontmatterYaml", () => {
  it.each(["a: 1", "a: 1\n", "a: {b: [1]}", "a: &x 1\nb: *x", "{}", "", " \n"])(
    "%j は正しい",
    (yaml) => {
      expect(validateFrontmatterYaml(yaml)).toEqual({ ok: true });
    }
  );

  it.each([
    ["閉じ忘れ", "a: 1\nb: [1", "syntax", 2],
    ["本文との区切りになる行", "a: 1\n---\nb: 2", "syntax", 2],
    ["末尾の区切り", "a: 1\n---", "syntax", 2],
    ["配列だけ", "- a", "not-mapping", undefined],
    ["文字列だけ", "a", "not-mapping", undefined],
    ["コメントだけ", "# a", "not-mapping", undefined],
    ["重複キー", "a: 1\na: 2", "duplicate-key", 2],
    ["データとして重複するキー", '1: a\n"1": b', "duplicate-key", 2],
    ["空のキー名", "a: 1\n: b", "empty-key", 2],
    ["空文字列のキー名", '"": b', "empty-key", 1],
  ])("%sは不正とし、理由と行番号を返す", (_name, yaml, reason, line) => {
    const result = validateFrontmatterYaml(yaml);
    expect(result).toMatchObject({ ok: false, error: { reason } });
    expect(result.ok ? undefined : result.error.line).toBe(line);
  });

  it("定義されていないエイリアスは不正とする", () => {
    expect(validateFrontmatterYaml("a: *x")).toMatchObject({
      ok: false,
      error: { reason: "syntax" },
    });
  });
});

describe("getFrontmatterYaml / replaceFrontmatterYaml", () => {
  it("区切りの行と直後の空行を除いたYAMLを取り出す", () => {
    expect(getFrontmatterYaml("---\na: 1\n# c\n---\n\n\n")).toBe("a: 1\n# c");
    expect(getFrontmatterYaml("")).toBe("");
  });

  it("YAMLだけを差し替え、直後の空行を保つ", () => {
    expect(replaceFrontmatterYaml("---\na: 1\n---\n\n\n", "b: $&")).toBe("---\nb: $&\n---\n\n\n");
    expect(replaceFrontmatterYaml("---\na: 1\n---", "b: 2")).toBe("---\nb: 2\n---");
  });

  it("フロントマターがなければ、直後に空行を1つ付けて新しく作る", () => {
    expect(replaceFrontmatterYaml("", "a: 1")).toBe("---\na: 1\n---\n\n");
  });

  it("空にするとブロックごとなくなる", () => {
    expect(replaceFrontmatterYaml("---\na: 1\n---\n\n", " \n")).toBe("");
  });
});
