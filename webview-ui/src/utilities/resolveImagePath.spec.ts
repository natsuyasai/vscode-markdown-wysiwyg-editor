import { describe, expect, it } from "vitest";
import { resolveImagePath } from "@/utilities/resolveImagePath";

const BASE_URI = "https://base.example/dir";

describe("resolveImagePath", () => {
  it.each([
    ["相対パス", "images/a.png", "https://base.example/dir/images/a.png"],
    ["空文字", "", ""],
    ["httpsのURL", "https://example.com/a.png", "https://example.com/a.png"],
    ["httpのURL", "http://example.com/a.png", "http://example.com/a.png"],
    ["data URL", "data:image/png;base64,AAAA", "data:image/png;base64,AAAA"],
    ["WebViewのURI", "vscode-webview://abc/a.png", "vscode-webview://abc/a.png"],
    ["/で始まる絶対パス", "/a.png", "/a.png"],
    ["ドライブ文字で始まる絶対パス", "C:/a.png", "C:/a.png"],
    ["エンコードされたUNCパス", "%5C%5Cserver/a.png", "%5C%5Cserver/a.png"],
  ])("%s", (_name, src, expected) => {
    expect(resolveImagePath(src, BASE_URI)).toBe(expected);
  });

  it("文書のディレクトリが / で終わっていても、区切りを重ねない", () => {
    expect(resolveImagePath("a.png", `${BASE_URI}/`)).toBe("https://base.example/dir/a.png");
  });

  it("文書のディレクトリが分からなければ、書かれたままにする", () => {
    expect(resolveImagePath("a.png", "")).toBe("a.png");
  });
});
