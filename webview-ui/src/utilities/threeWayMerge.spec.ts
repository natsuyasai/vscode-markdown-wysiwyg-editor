import { describe, it, expect } from "vitest";
import { mergeDocumentEdits, mergeUserEdits } from "@/utilities/threeWayMerge";

describe("mergeUserEdits", () => {
  it("baselineとcurrentが同一（ユーザー編集なし）の場合はoriginalをそのまま返す", () => {
    const original = "* item1\n* item2\n\n\n\n_強調_\n";
    const baseline = "- item1\n- item2\n\n*強調*\n";
    const current = baseline;

    expect(mergeUserEdits(original, baseline, current)).toBe(original);
  });

  it("originalとbaselineが同一（正規化差分なし）の場合はcurrentを返す", () => {
    const original = "- item1\n- item2\n";
    const baseline = original;
    const current = "- item1\n- item2 edited\n";

    expect(mergeUserEdits(original, baseline, current)).toBe(current);
  });

  it("箇条書き記号の正規化がある文書で1行だけ編集した場合、未編集行の記号を保全する", () => {
    const original = "* item1\n* item2\n* item3";
    const baseline = "- item1\n- item2\n- item3";
    const current = "- item1\n- item2 edited\n- item3";

    expect(mergeUserEdits(original, baseline, current)).toBe("* item1\n- item2 edited\n* item3");
  });

  it("強調記号の正規化がある文書で別の行だけ編集した場合、強調行は不変のまま保全する", () => {
    const original = "_強調_\n\nsome text";
    const baseline = "*強調*\n\nsome text";
    const current = "*強調*\n\nsome text edited";

    expect(mergeUserEdits(original, baseline, current)).toBe("_強調_\n\nsome text edited");
  });

  it("エスケープが追加された文書で別の行を編集した場合、エスケープなしのまま保全する", () => {
    const original = "1) test\n\nother line";
    const baseline = "1\\) test\n\nother line";
    const current = "1\\) test\n\nother line edited";

    expect(mergeUserEdits(original, baseline, current)).toBe("1) test\n\nother line edited");
  });

  it("空行圧縮された文書で別の行を編集した場合、3連続空行を保全する", () => {
    const original = "first\n\n\n\nlast";
    const baseline = "first\n\nlast";
    const current = "first\n\nlast edited";

    expect(mergeUserEdits(original, baseline, current)).toBe("first\n\n\n\nlast edited");
  });

  it("行数が変わる正規化（Setext見出し→ATX見出し）でも未編集の見出しを保全する", () => {
    const original = "Title\n=====\n\nbody";
    const baseline = "# Title\n\nbody";
    const current = "# Title\n\nbody edited";

    expect(mergeUserEdits(original, baseline, current)).toBe("Title\n=====\n\nbody edited");
  });

  it("正規化された行そのものを編集した（競合した）場合はcurrentの内容を採用する", () => {
    const original = "* item1\n* item2";
    const baseline = "- item1\n- item2";
    const current = "- item1 edited\n- item2";

    expect(mergeUserEdits(original, baseline, current)).toBe("- item1 edited\n* item2");
  });

  it("複数箇所の編集が同時に適用される", () => {
    const original = "* item1\n\nparagraph\n\n_強調_\n\nfooter";
    const baseline = "- item1\n\nparagraph\n\n*強調*\n\nfooter";
    const current = "- item1\n\nparagraph edited\n\n*強調*\n\nfooter edited";

    expect(mergeUserEdits(original, baseline, current)).toBe(
      "* item1\n\nparagraph edited\n\n_強調_\n\nfooter edited"
    );
  });

  it("currentで追加された行が反映される", () => {
    const original = "* item1\n* item2";
    const baseline = "- item1\n- item2";
    const current = "- item1\n- item2\n- item3";

    expect(mergeUserEdits(original, baseline, current)).toBe("* item1\n* item2\n- item3");
  });

  it("currentで削除された行が反映される", () => {
    const original = "* item1\n* item2\n* item3";
    const baseline = "- item1\n- item2\n- item3";
    const current = "- item1\n- item3";

    expect(mergeUserEdits(original, baseline, current)).toBe("* item1\n* item3");
  });

  it("空行圧縮された箇所の直後に行を挿入しても、行の重複や欠落が起きない", () => {
    const original = "first\n\n\n\nlast";
    const baseline = "first\n\nlast";
    const current = "first\n\nnew line\nlast";

    expect(mergeUserEdits(original, baseline, current)).toBe("first\n\n\n\nnew line\nlast");
  });

  it("すべて空文字列の場合は空文字列を返す", () => {
    expect(mergeUserEdits("", "", "")).toBe("");
  });

  it("originalのみ末尾改行がある場合でも例外を出さず妥当な結果を返す", () => {
    const original = "* item1\n* item2\n";
    const baseline = "- item1\n- item2";
    const current = "- item1\n- item2 edited";

    expect(() => mergeUserEdits(original, baseline, current)).not.toThrow();
    expect(mergeUserEdits(original, baseline, current)).toContain("item2 edited");
  });

  it("currentのみ末尾改行がある場合でも例外を出さず末尾改行が反映される", () => {
    const original = "* item1\n* item2";
    const baseline = "- item1\n- item2";
    const current = "- item1\n- item2\n";

    expect(() => mergeUserEdits(original, baseline, current)).not.toThrow();
    expect(mergeUserEdits(original, baseline, current)).toBe("* item1\n* item2\n");
  });

  it("originalが空でbaseline/currentに内容がある場合でも例外を出さない", () => {
    expect(() => mergeUserEdits("", "text\n", "text edited\n")).not.toThrow();
  });

  it("末尾の行を編集しても、編集していない末尾の改行はoriginalのまま保全する", () => {
    const original = "* item1\n* item2\n";
    const baseline = "- item1\n- item2";
    const current = "- item1\n- item2 edited";

    expect(mergeUserEdits(original, baseline, current)).toBe("* item1\n- item2 edited\n");
  });

  it("編集していなければ、先頭の空行が落ちるbaselineでもoriginalを完全に返す", () => {
    const original = "\n\n# H\n\n本文";
    const baseline = "# H\n\n本文";

    expect(mergeUserEdits(original, baseline, baseline)).toBe(original);
  });

  describe("空行が対応付けの目印にならないこと（#24）", () => {
    it("先頭の空行が落ちる文書で、整形される行を編集しても先頭の空行を保全する", () => {
      const original = "\n* a\n\n* b";
      const baseline = "- a\n\n- b";
      const current = "- a2\n\n- b";

      expect(mergeUserEdits(original, baseline, current)).toBe("\n- a2\n\n* b");
    });

    it("まとめられる連続した空行の手前の行を編集しても、空行と後続の記法を保全する", () => {
      const original = "* a\n\n\n\n* b";
      const baseline = "- a\n\n- b";
      const current = "- a2\n\n- b";

      expect(mergeUserEdits(original, baseline, current)).toBe("- a2\n\n\n\n* b");
    });

    it("まとめられる連続した空行の後ろの行を編集しても、空行と手前の記法を保全する", () => {
      const original = "* a\n\n\n\n* b";
      const baseline = "- a\n\n- b";
      const current = "- a\n\n- b2";

      expect(mergeUserEdits(original, baseline, current)).toBe("* a\n\n\n\n- b2");
    });

    it("先頭の空行が落ち、空行もまとめられる文書で、先頭の行を編集する", () => {
      const original = "\n\n* a\n\n\n* b\n\n\n* c";
      const baseline = "- a\n\n- b\n\n- c";
      const current = "- a2\n\n- b\n\n- c";

      expect(mergeUserEdits(original, baseline, current)).toBe("\n\n- a2\n\n\n* b\n\n\n* c");
    });

    it("中ほどの行を編集しても、前後の空行と記法を保全する", () => {
      const original = "\n* a\n\n\n* b\n\n\n* c\n";
      const baseline = "- a\n\n- b\n\n- c";
      const current = "- a\n\n- b2\n\n- c";

      expect(mergeUserEdits(original, baseline, current)).toBe("\n* a\n\n\n- b2\n\n\n* c\n");
    });

    it("空行だけの編集（箇条書きの間を空ける）も反映する", () => {
      const original = "- a\n- b";
      const baseline = "- a\n- b";
      const current = "- a\n\n- b";

      expect(mergeUserEdits(original, baseline, current)).toBe("- a\n\n- b");
    });
  });

  describe("行数の変わる正規化でも、ブロック単位で対応付けること", () => {
    const edit = (original: string, baseline: string, from: string, to: string) =>
      mergeUserEdits(original, baseline, baseline.replace(from, to));

    it("Setext見出しを編集すると下線ごと置き換わり、次の画像は変わらない", () => {
      const original = "Title\n=====\n\n![my alt](a.png)\n\nend";
      const baseline = "# Title\n\n![1.00](a.png)\n\nend";
      expect(edit(original, baseline, "Title", "Title2")).toBe(
        "# Title2\n\n![my alt](a.png)\n\nend"
      );
    });

    it("字下げコードを編集すると、フェンスを含むコード全体が置き換わる", () => {
      expect(edit("p\n\n    x\n    y\n\n* q", "p\n\n```\nx\ny\n```\n\n- q", "y", "y2")).toBe(
        "p\n\n```\nx\ny2\n```\n\n* q"
      );
    });

    it("~~~ のフェンスのコードの言語を変えると、閉じのフェンスも合わせて置き換わる", () => {
      const original = "~~~js\nx\n~~~\n\n* q";
      const baseline = "```js\nx\n```\n\n- q";
      expect(edit(original, baseline, "```js", "```py")).toBe("```py\nx\n```\n\n* q");
    });

    it("~~~ のフェンスのコードの中身だけを編集しても、フェンスは変わらない", () => {
      const original = "~~~js title\nx\n~~~\n\n* q";
      const baseline = "```js\nx\n```\n\n- q";
      expect(edit(original, baseline, "x", "x2")).toBe("~~~js title\nx2\n~~~\n\n* q");
    });

    it("参照リンクの段落を編集しても、出力されないリンク定義は残る", () => {
      const original = "see [x][r]\n\n[r]: http://e.com\n\n* a";
      const baseline = "see [x](http://e.com)\n\n- a";
      expect(edit(original, baseline, "see", "See")).toBe(
        "See [x](http://e.com)\n\n[r]: http://e.com\n\n* a"
      );
    });

    it("空行なしで続く段落・見出し・リストの1つを編集しても、ほかは変わらない", () => {
      const original = "p_a\n# h_a\nq_a\n* a\n* b";
      const baseline = "p\\_a\n\n# h\\_a\n\nq\\_a\n\n- a\n- b";
      expect(edit(original, baseline, "h\\_a", "h2")).toBe("p_a\n# h2\nq_a\n* a\n* b");
    });
  });

  it("エスケープされたURLだけの段落があってもマージできる", () => {
    // remark-gfmは文字の中のURLもリンクにするが、そのリンクには位置情報がない
    const original = "https\\://example.com/a\\_b\n\n* a\n";
    const baseline = "https://example.com/a_b\n\n- a\n";
    const current = "https://example.com/a_b\n\n- a!\n";
    expect(mergeUserEdits(original, baseline, current)).toBe(
      "https\\://example.com/a\\_b\n\n- a!\n"
    );
  });
});

describe("mergeDocumentEdits", () => {
  const prefixes = [
    "",
    "---\na: 1\n---\n\n",
    "---\na: 1\nb:\n  - x\n---\n",
    "---\nt: z\n---\n\n\n",
  ];
  const bodies = [
    ["* x\n* y\n", "- x\n- y\n"],
    ["T\n===\n\nb", "# T\n\nb\n"],
    ["***\n\nq\n", "---\n\nq\n"],
    ["\n\nhello", "hello\n"],
    ["", ""],
  ];

  it("フロントマターだけを変えたら、正規化される本文も含めて、本文は元の文字列のまま残る", () => {
    for (const before of prefixes) {
      for (const after of prefixes) {
        for (const [original, baseline] of bodies) {
          // 直後の空行はフロントマター側に含まれるため、元の本文の先頭の空行は対象にしない
          const body = before === "" ? original : original.trimStart();
          expect(mergeDocumentEdits(before + body, before + baseline, after + baseline)).toBe(
            after + body
          );
        }
      }
    }
  });

  it("フロントマターと本文を両方変えたら、変えた行だけが変わる", () => {
    expect(
      mergeDocumentEdits(
        "---\na: 1\n---\n\n* x\n* y\n",
        "---\na: 1\n---\n\n- x\n- y\n",
        "---\na: 2\n---\n\n- x\n- z\n"
      )
    ).toBe("---\na: 2\n---\n\n* x\n- z\n");
  });

  it("閉じの区切りで終わる文書に本文を足せる", () => {
    const original = "---\na: 1\n---";
    expect(mergeDocumentEdits(original, original, `${original}\n本文\n`)).toBe(
      `${original}\n本文\n`
    );
  });
});
