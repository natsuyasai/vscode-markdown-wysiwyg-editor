import * as assert from "assert";
import { renderMarkdownToHtml } from "../../export/htmlExporter";
import { generateHtmlDocument, generateScopedHtmlDocument } from "../../export/htmlTemplate";

const documents = {
  HTML: generateHtmlDocument("", "t", "light"),
  CSSスコープ: generateScopedHtmlDocument("", "t", "light", false),
  ShadowDOM: generateScopedHtmlDocument("", "t", "light", true),
};

suite("export: タスクリスト", () => {
  test("タスクの項目だけに印を付け、通常の項目と入れ子は変えない", () => {
    const html = renderMarkdownToHtml("- [x] done\n  - child\n- item");

    assert.strictEqual(
      html,
      '<ul>\n<li class="task-list-item"><input checked="" disabled="" type="checkbox"> done<ul>\n<li>child</li>\n</ul>\n</li>\n<li>item</li>\n</ul>\n'
    );
  });

  test("項目の間に空行があるタスクにも印を付ける", () => {
    const html = renderMarkdownToHtml("- [ ] a\n\n- [ ] b");

    assert.strictEqual(html.match(/<li class="task-list-item">/g)?.length, 2, html);
    assert.ok(!html.includes("<li>"), html);
  });

  for (const [name, html] of Object.entries(documents)) {
    test(`${name}: 箇条書きのタスクは中黒を出さない（番号は残す）`, () => {
      assert.match(html, /ul > li\.task-list-item \{[^}]*list-style-type: none;/);
      // flexにすると、入れ子のリストが項目の右に並ぶ
      assert.doesNotMatch(html, /task-list-item[^{}]*\{[^}]*display: flex/);
    });
  }
});

suite("export: 表の配置", () => {
  for (const [name, html] of Object.entries(documents)) {
    test(`${name}: 配置の指定がない見出しは左寄せにし、指定がある列は上書きしない`, () => {
      assert.match(html, /th:not\(\[align\]\) \{\s*text-align: left;/);
      assert.doesNotMatch(html, /(th|td)[ ,{][^{}]*\{[^}]*text-align: (center|right)/);
    });
  }
});
