import katex from "katex";
import { FC, useMemo } from "react";
import "katex/dist/katex.min.css";

/** KaTeXで描画する言語。編集モードの latex に、GitHubの記法の math を加える */
const MATH_LANGUAGES = ["math", "latex"];

export function isMathLanguage(language: string): boolean {
  return MATH_LANGUAGES.includes(language.toLowerCase());
}

interface MathFormulaProps {
  tex: string;
  display?: boolean;
}

/** 数式。構文エラーは、KaTeXが元の式を赤字で出力する */
export const MathFormula: FC<MathFormulaProps> = ({ tex, display = false }) => {
  const html = useMemo(() => {
    try {
      // trustは既定のfalseのままにし、リンクやHTML属性を作るコマンドを無効にする
      return katex.renderToString(tex, {
        displayMode: display,
        throwOnError: false,
        strict: "ignore",
      });
    } catch {
      // 構文エラー以外の例外（深すぎる入れ子など）では、元の式をそのまま表示する
      return null;
    }
  }, [tex, display]);

  if (html === null) {
    return <code>{tex}</code>;
  }

  // KaTeXは入力をエスケープして出力するためdangerouslySetInnerHTMLでも安全
  const props = { dangerouslySetInnerHTML: { __html: html } };
  return display ? <div className="markdown-viewer-math" {...props} /> : <span {...props} />;
};
