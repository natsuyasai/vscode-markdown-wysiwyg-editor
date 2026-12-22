import * as assert from "assert";
import { AnchorReveal } from "../../editor/anchorReveal";

suite("AnchorReveal", () => {
  test("表示中のWebViewには、移動の要求をすぐに送ること", () => {
    const reveal = new AnchorReveal();
    const posted: string[] = [];
    reveal.ready("file:///a.md", (anchor) => posted.push(anchor));

    reveal.request("file:///a.md", "#x");

    assert.deepStrictEqual(posted, ["#x"]);
  });

  test("WebViewの準備ができる前の要求は、準備ができたときに1回だけ送ること", () => {
    const reveal = new AnchorReveal();
    const posted: string[] = [];
    const post = (anchor: string) => posted.push(anchor);

    reveal.request("file:///a.md", "#x");
    reveal.ready("file:///a.md", post);
    reveal.ready("file:///a.md", post);

    assert.deepStrictEqual(posted, ["#x"]);
  });

  test("閉じたWebViewには送らないこと", () => {
    const reveal = new AnchorReveal();
    const posted: string[] = [];
    reveal.ready("file:///a.md", (anchor) => posted.push(anchor));

    reveal.close("file:///a.md");
    reveal.request("file:///a.md", "#x");

    assert.deepStrictEqual(posted, []);
  });
});
