import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SanitizedMarkdown } from "@/components/SanitizedMarkdown";

describe("SanitizedMarkdown", () => {
  it("生HTMLを、無害化してから描画する", () => {
    const { container } = render(
      <SanitizedMarkdown>
        {'<div class="note" onclick="alert(1)">本文<script>alert(2)</script></div>'}
      </SanitizedMarkdown>
    );

    expect(container.innerHTML).toBe('<div class="note">本文</div>');
  });

  it("相対パスの画像を、文書のディレクトリで解決する", () => {
    const { container } = render(
      <SanitizedMarkdown baseUri="https://base.example/dir">
        {'<img src="a.png" alt="代替">'}
      </SanitizedMarkdown>
    );

    expect(container.querySelector("img")).toHaveAttribute("src", "https://base.example/dir/a.png");
  });

  it("要素の描画方法を差し替えられる", () => {
    const { container } = render(
      <SanitizedMarkdown components={{ pre: () => <output>差し替え</output> }}>
        {"<pre>コード</pre>"}
      </SanitizedMarkdown>
    );

    expect(container.innerHTML).toBe("<output>差し替え</output>");
  });
});
