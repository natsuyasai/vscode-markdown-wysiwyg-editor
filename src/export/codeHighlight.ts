import hljs from "highlight.js/lib/common";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import powershell from "highlight.js/lib/languages/powershell";
import { escapeHtml } from "./escapeHtml";

hljs.registerLanguage("dockerfile", dockerfile);
hljs.registerLanguage("powershell", powershell);
hljs.registerAliases("objective-c", { languageName: "objectivec" });

/**
 * コードブロックを色分けしたHTMLにする。
 * 対応していない言語のときは undefined を返す（呼び出し側で通常の出力にする）。
 */
export function highlightCodeBlock(code: string, language: string): string | undefined {
  if (!hljs.getLanguage(language)) {
    return undefined;
  }
  const { value } = hljs.highlight(code.replace(/\n$/, ""), { language, ignoreIllegals: true });
  return `<pre><code class="hljs language-${escapeHtml(language)}">${value}\n</code></pre>\n`;
}
