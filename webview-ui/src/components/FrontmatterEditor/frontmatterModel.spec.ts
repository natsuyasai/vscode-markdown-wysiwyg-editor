import { describe, expect, it } from "vitest";
import { createModel, nextModel } from "./frontmatterModel";

const prefixOf = (yaml: string) => `---\n${yaml}\n---\n\n`;

describe("frontmatterModel", () => {
  it("行と要素に、互いに異なる識別子を付ける", () => {
    const { rows } = createModel(prefixOf("a: 1\nb: [x, y]"));
    const ids = rows.flatMap((row) => [row.id, ...row.itemIds]);
    expect(rows.map((row) => row.itemIds.length)).toEqual([0, 2]);
    expect(new Set(ids).size).toBe(4);
  });

  it("行を消しても、残った行の識別子は変わらない", () => {
    const before = createModel(prefixOf("a: 1\nb: 2\nc: 3"));
    const after = nextModel(before, prefixOf("a: 1\nc: 3"), { type: "remove-row", row: 1 });
    expect(after.rows.map(({ id }) => id)).toEqual([before.rows[0].id, before.rows[2].id]);
  });

  it("要素を消しても、残った要素の識別子は変わらない", () => {
    const before = createModel(prefixOf("a: [x, y, z]"));
    const after = nextModel(before, prefixOf("a: [y, z]"), {
      type: "remove-item",
      row: 0,
      item: 0,
    });
    expect(after.rows[0].itemIds).toEqual(before.rows[0].itemIds.slice(1));
  });

  it("行や要素が増えたら、既存の識別子を保って新しい識別子を足す", () => {
    const before = createModel(prefixOf("a: [x]"));
    const after = nextModel(before, prefixOf("a: [x, y]\nb: 1"));
    expect(after.rows[0].id).toBe(before.rows[0].id);
    expect(after.rows[0].itemIds[0]).toBe(before.rows[0].itemIds[0]);
    expect(after.rows[0].itemIds).toHaveLength(2);
    expect(after.rows).toHaveLength(2);
  });

  it("空にした後に書き直すと、もとの直後の空行に戻る", () => {
    const before = createModel("---\na: 1\n---\n\n\n");
    const cleared = nextModel(before, "");
    expect(cleared.basePrefix).toBe("---\na: 1\n---\n\n\n");
    expect(createModel("").basePrefix).toBe("");
  });
});
