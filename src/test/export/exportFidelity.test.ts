import * as assert from "assert";
import { renderMarkdownToHtml } from "../../export/htmlExporter";
import { generateScopedHtmlDocument, generateHtmlDocument } from "../../export/htmlTemplate";

const render = (markdown: string, idPrefix?: string) =>
  renderMarkdownToHtml(markdown, undefined, undefined, undefined, idPrefix);

const headingIds = (html: string) => [...html.matchAll(/<h[1-6] id="([^"]*)"/g)].map((m) => m[1]);

suite("export: 見出しのID", () => {
  const cases: Array<[string, string, string[]]> = [
    [
      "同じ見出しは連番になる",
      "# 見出し1\n\n## 見出し1\n\n### 見出し1",
      ["見出し1", "見出し1-1", "見出し1-2"],
    ],
    [
      "連番を付けたIDがほかの見出しと重なるときは、次の番号にする",
      "# A\n\n# A\n\n# A 1\n\n# A",
      ["a", "a-1", "a-1-1", "a-2"],
    ],
    ["連番と同じ見出しが先にあれば、その番号を飛ばす", "# A 1\n\n# A\n\n# A", ["a-1", "a", "a-2"]],
    [
      "装飾は除いたテキストから作る",
      "## 重複 `code` **太字** [リンク](a.md)",
      ["重複-code-太字-リンク"],
    ],
    ["画像の代替テキストは含めない", "# a ![alt](x.png) b", ["a-b"]],
    ["記号は除き、空白はハイフンにする", "# Hello, World! & <br> C++", ["hello-world-br-c"]],
    ["文字参照は戻してから扱う", "# A &amp; B &#65;", ["a-b-a"]],
    ["数式にしない$の間の記法は解釈してから扱う", "## $5 と [link](x) で $10", ["5-と-link-で-10"]],
    ["数式の中の記号は、外の記号と強調にしない", "# _添字 $x_$ と *$y*$", ["_添字-x_-と-y"]],
    ["記号の文字参照は取り除く", "# &copy; 2 a&nbsp;b", ["-2-a-b"]],
    ["引用やリストの中の見出しも文書順に数える", "> # x\n\n- # x\n\n# x", ["x", "x-1", "x-2"]],
  ];
  for (const [name, markdown, ids] of cases) {
    test(name, () => {
      assert.deepStrictEqual(headingIds(render(markdown)), ids);
    });
  }

  test("IDにできる文字がない見出しにはidを付けない", () => {
    assert.strictEqual(render("# !!!"), "<h1>!!!</h1>\n");
  });

  test("idPrefixを指定すると、見出しのidと見出しへのリンクの両方に付く", () => {
    const html = render(
      '[a](#表) <a href="#表">b</a> [c](#other) [d](x.md#表)\n\n## 表\n\n`<a href="#表">`',
      "mwe-"
    );
    assert.ok(html.includes('<h2 id="mwe-表">'), html);
    assert.ok(html.includes('href="#mwe-%E8%A1%A8"'), html);
    assert.ok(html.includes('<a href="#mwe-表">b</a>'), html);
    assert.ok(html.includes('href="#other"'), html);
    assert.ok(html.includes('href="x.md#%E8%A1%A8"'), html);
    assert.ok(html.includes("&lt;a href=&quot;#表&quot;&gt;"), html);
  });
});

suite("export: 脚注", () => {
  const markdown = "本文[^1]と再参照[^1]、[^注]\n\n[^1]: 脚注の**内容**\n[^注]: 二つ目";

  test("参照と定義が相互にリンクする", () => {
    const html = render(markdown);
    const ids = new Set([...html.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]));
    const hrefs = [...html.matchAll(/ href="#([^"]*)"/g)].map((m) => m[1]);
    assert.strictEqual(hrefs.length, 6, html);
    assert.ok(
      hrefs.every((href) => ids.has(href)),
      html
    );
    assert.ok(html.includes("脚注の<strong>内容</strong>"), html);
    assert.ok(!html.includes("[^1]"), html);
  });

  test("脚注のidは見出しのidと衝突しない", () => {
    const html = render("# fn 1\n\n# footnote 1\n\na[^1]\n\n[^1]: b");
    const ids = [...html.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]);
    assert.strictEqual(new Set(ids).size, ids.length, html);
  });

  test("idPrefixは脚注にも付く", () => {
    const html = render("a[^1]\n\n[^1]: b", "mwe-");
    assert.ok(html.includes('id="mwe-fn:1"'), html);
    assert.ok(html.includes('href="#mwe-fn:1"'), html);
  });

  test("定義のない参照と、コード内の参照は変換しない", () => {
    const html = render("a[^none] `[^1]`\n\n```\n[^1]\n```\n\n[^1]: b");
    assert.ok(html.includes("a[^none] <code>[^1]</code>"), html);
    assert.ok(html.includes("<pre><code>[^1]\n</code></pre>"), html);
    assert.ok(!html.includes("<section"), html);
  });
});

suite("export: 数式", () => {
  const tex = (html: string) =>
    [...html.matchAll(/<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/g)].map(
      (m) => m[1]
    );

  // 編集モード（remark-math + Crepeのinline mathの判定）と同じ解釈にする
  const inline: Array<[string, string, string[]]> = [
    ["インライン数式", "数式 $x^2$ です", ["x^2"]],
    ["価格は数式にしない", "価格 $5 から $10 まで", []],
    ["数式と価格の混在", "数式 $x^2$ と価格 $5 から $10 まで", ["x^2"]],
    ["開きの直後が空白", "$ a$", []],
    ["閉じの直前が空白", "$a $", []],
    ["閉じの直後が数字", "$a$1", []],
    ["2個の$は空白があっても数式", "a $$ x $$ b", ["x"]],
    ["1行の$$はインライン数式", "$$x^2$$", ["x^2"]],
    ["エスケープした$", "\\$a$ と $b\\$", []],
    ["閉じがない", "$$a と $b", []],
    ["数式内の記号はMarkdownとして解釈しない", "$a_1 * b_2 * c$", ["a_1 * b_2 * c"]],
  ];
  for (const [name, markdown, expected] of inline) {
    test(name, () => {
      const html = render(markdown);
      assert.deepStrictEqual(tex(html), expected, html);
      assert.ok(!html.includes('display="block"'), html);
    });
  }

  test("数式にしない$はそのまま残る", () => {
    assert.strictEqual(render("価格 $5 から $10 まで"), "<p>価格 $5 から $10 まで</p>\n");
    assert.strictEqual(render("\\$a$"), "<p>$a$</p>\n");
  });

  test("数式にしない$の後ろの装飾とリンクは失わない", () => {
    assert.strictEqual(
      render("$5 と **太字** と [link](x) で $10"),
      '<p>$5 と <strong>太字</strong> と <a href="x">link</a> で $10</p>\n'
    );
  });

  test("数式にしない$の後ろにある数式は数式にする", () => {
    const html = render("$5 と $x$");
    assert.deepStrictEqual(tex(html), ["x"], html);
    assert.ok(html.startsWith("<p>$5 と <span"), html);
  });

  const block: Array<[string, string, string]> = [
    ["複数行のブロック数式", "$$\n\\int_0^1 x dx\n$$", "\\int_0^1 x dx"],
    ["段落の直後でもブロック数式", "本文\n$$\ny\n$$\n後", "y"],
    ["引用の中", "> $$\n> y\n> $$", "y"],
    ["閉じがなければ末尾まで", "$$\ny", "y"],
  ];
  for (const [name, markdown, expected] of block) {
    test(name, () => {
      const html = render(markdown);
      assert.deepStrictEqual(tex(html), [expected], html);
      assert.ok(html.includes('display="block"'), html);
    });
  }

  test("コード内の$は変換しない", () => {
    const html = render("`$x$`\n\n```\n$$\ny\n$$\n```\n\n    $z$\n\n$a `b$c`");
    assert.ok(html.includes("<code>$x$</code>"), html);
    assert.ok(html.includes("<pre><code>$$\ny\n$$\n</code></pre>"), html);
    assert.ok(html.includes("<pre><code>$z$\n</code></pre>"), html);
    assert.deepStrictEqual(tex(html), ["a `b"]);
  });

  test("構文エラーがあっても書き出しは失敗せず、元の式が残る", () => {
    const html = render("$\\frac{$\n\n$$\n\\nope{\n$$\n\n後の段落");
    assert.ok(html.includes("katex-error"), html);
    assert.ok(html.includes("\\frac{"), html);
    assert.ok(html.includes("<p>後の段落</p>"), html);
  });
});

suite("export: シンタックスハイライト", () => {
  for (const lang of ["js", "c++", "c#", "objective-c", "bash", "powershell", "dockerfile"]) {
    test(`${lang}をハイライトする`, () => {
      const html = render("```" + lang + '\nif (true) { return "a"; } # RUN echo\n```');
      assert.ok(html.includes(`<pre><code class="hljs language-${lang}">`), html);
      assert.ok(html.includes("hljs-"), html);
    });
  }

  test("コードの文字列は失わずにエスケープする", () => {
    const html = render('```html\n<br>&nbsp; "$x$" [^1]\n```');
    const text = html.replace(/<[^>]*>/g, "");
    assert.strictEqual(text, "&lt;br&gt;&amp;nbsp; &quot;$x$&quot; [^1]\n\n");
  });

  test("知らない言語はハイライトしない", () => {
    assert.strictEqual(
      render("```nope\na<b\n```"),
      '<pre><code class="language-nope">a&lt;b\n</code></pre>\n'
    );
  });
});

suite("export: テンプレート", () => {
  const documents = {
    HTML: generateHtmlDocument("", "t", "dark"),
    CSSスコープ: generateScopedHtmlDocument("", "t", "dark", false),
    ShadowDOM: generateScopedHtmlDocument("", "t", "dark", true),
  };
  for (const [name, html] of Object.entries(documents)) {
    test(`${name}にハイライトと脚注のスタイルがある`, () => {
      assert.ok(html.includes(".hljs-keyword"), html);
      assert.ok(html.includes(".sr-only"), html);
    });
  }

  test("CSSスコープ方式で@mediaの宣言が壊れない", () => {
    const html = documents.CSSスコープ;
    assert.ok(html.includes("@media print {"), html);
    assert.ok(!html.includes("@.mwe-content"), html);
    assert.ok(html.includes(".mwe-content .hljs-keyword"), html);
  });
});
