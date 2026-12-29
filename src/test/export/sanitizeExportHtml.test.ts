import * as assert from "assert";
import { generateHtmlForPdf } from "../../export/htmlExporter";
import { sanitizeExportHtml } from "../../export/sanitizeExportHtml";

suite("sanitizeExportHtml", () => {
  suite("スクリプトを実行しないHTMLは、1文字も変えない", () => {
    for (const html of [
      '<p>a &quot;b&quot; &amp; c</p>\n<div class="x" style="color: red">x</div>',
      "<details><summary>s</summary>本文</details>",
      '<img src="data:image/png;base64,AAAA" alt="図"><img src="img/a.png">',
      '<iframe src="https://www.youtube.com/embed/abc" width="560" allowfullscreen></iframe>',
      '<a href="https://example.com">x</a> <a href="#見出し">y</a> <a href="mailto:a@example.com">z</a>',
      '<table><thead><tr><th align="left">a</th></tr></thead></table>',
      '<span class="katex"><math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi></math></span>',
      '<ul>\n<li class="task-list-item"><input disabled="" type="checkbox"> a</li>\n</ul>',
      "<style>.a { color: red; }</style><kbd>Ctrl</kbd>",
    ]) {
      test(html.slice(0, 40), () => {
        assert.strictEqual(sanitizeExportHtml(html), html);
      });
    }
  });

  suite("スクリプトを実行する要素・属性・URLを取り除く", () => {
    const cases: [name: string, html: string, expected: string][] = [
      ["script要素", "<p>a</p><script>alert(1)</script><p>b</p>", "<p>a</p><p>b</p>"],
      ["イベント属性", '<img src="x.png" onerror="alert(1)">', '<img src="x.png">'],
      ["大文字のイベント属性", '<p ONCLICK="alert(1)">a</p>', "<p>a</p>"],
      ["javascript: のリンク", '<a href="javascript:alert(1)">x</a>', "<a>x</a>"],
      ["空白や大文字で崩した javascript:", '<a href=" jAvA\tscript:alert(1)">x</a>', "<a>x</a>"],
      ["文字参照で書いた javascript:", '<a href="&#106;avascript:alert(1)">x</a>', "<a>x</a>"],
      ["data: のリンク", '<a href="data:text/html,<script>alert(1)</script>">x</a>', "<a>x</a>"],
      [
        "iframeのsrcdoc",
        '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
        "<iframe></iframe>",
      ],
      ["iframeの javascript:", '<iframe src="javascript:alert(1)"></iframe>', "<iframe></iframe>"],
      ["object / embed", '<object data="a.swf"></object><embed src="a.swf"><p>a</p>', "<p>a</p>"],
      [
        "base / meta / link",
        '<base href="https://evil.example/"><meta http-equiv="refresh" content="0;url=https://evil.example/"><link rel="stylesheet" href="https://evil.example/a.css"><p>a</p>',
        "<p>a</p>",
      ],
      [
        "フォームの送信先",
        '<form action="javascript:alert(1)"><button formaction="javascript:alert(2)">b</button></form>',
        "<form><button>b</button></form>",
      ],
      [
        "SVGの中のscript",
        '<svg><script>alert(1)</script><circle r="1"></circle></svg>',
        '<svg><circle r="1"></circle></svg>',
      ],
      [
        "SVGのリンクとアニメーション",
        '<svg><a xlink:href="javascript:alert(1)"><animate attributeName="href" values="javascript:alert(1)"></animate><text>x</text></a></svg>',
        "<svg><a><text>x</text></a></svg>",
      ],
      ["bodyへのイベント属性", '<body onload="alert(1)"><p>a</p>', "<p>a</p>"],
    ];
    for (const [name, html, expected] of cases) {
      test(name, () => {
        assert.strictEqual(sanitizeExportHtml(html), expected);
      });
    }

    test("取り除いた結果は、もう一度通しても変わらない", () => {
      for (const [, html] of cases) {
        const once = sanitizeExportHtml(html);
        assert.strictEqual(sanitizeExportHtml(once), once);
      }
    });

    test("テンプレートを途中で閉じるタグを取り除く（Shadow DOM用の出力が途中で切れない）", () => {
      assert.strictEqual(sanitizeExportHtml("<p>a</p></template><p>b</p>"), "<p>a</p><p>b</p>");
    });
  });

  suite("エクスポート", () => {
    test("文書中のスクリプトは、エクスポートしたHTMLに含まれない", () => {
      const markdown = [
        "# 見出し",
        "",
        "<script>alert(1)</script>",
        "",
        '<img src="x" onerror="alert(2)">',
        "",
        "[リンク](javascript:alert(3))",
      ].join("\n");

      const html = generateHtmlForPdf(markdown, "/tmp", { theme: "light", title: "t" });

      assert.ok(!html.includes("alert("), html);
      assert.ok(html.includes('<h1 id="見出し">見出し</h1>'));
      assert.ok(html.includes("リンク"));
    });
  });
});
