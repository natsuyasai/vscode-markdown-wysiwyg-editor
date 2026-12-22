import { mathFromMarkdown } from "mdast-util-math";
import { math } from "micromark-extension-math";
import type { Code, Construct, Extension, State, TokenizeContext } from "micromark-util-types";
import type { Processor } from "unified";

const DOLLAR_PADDING = /^\$\s|\s\$$/;
const DIGIT = /^\d$/;

/** "$" 1個の数式のうち、通常の文字とみなすもの（開きの直後か閉じの直前が空白、閉じの直後が数字） */
function isLiteralDollar(raw: string, next: Code): boolean {
  if (raw.startsWith("$$")) {
    return false;
  }
  return DOLLAR_PADDING.test(raw) || (next !== null && DIGIT.test(String.fromCharCode(next)));
}

/** インライン数式の構文に、金額を数式にしないための条件を加える */
function guardMathText(mathText: Construct): Construct {
  return {
    ...mathText,
    tokenize(this: TokenizeContext, effects, ok, nok) {
      const accept: State = (code) => {
        const token = this.events[this.events.length - 1][1];
        // nokで開きの位置まで戻るため、後ろの装飾や数式は通常どおり解釈される
        return isLiteralDollar(this.sliceSerialize(token), code) ? nok(code) : ok(code);
      };
      return mathText.tokenize.call(this, effects, accept, nok);
    },
  };
}

function pandocMathSyntax(): Extension {
  const syntax = math();
  return { ...syntax, text: { 36: guardMathText(syntax.text?.[36] as Construct) } };
}

/**
 * 数式（$…$ と $$…$$）を解析するremarkプラグイン
 *
 * 編集モード（Crepeのlatex機能）と同じく "$5 から $10" は数式にしない。
 * remark-mathは解析後に文字へ戻すため間の装飾が失われるので、解析の段階で除く。
 */
export function remarkPandocMath(this: Processor): void {
  const data = this.data();
  (data.micromarkExtensions ??= []).push(pandocMathSyntax());
  (data.fromMarkdownExtensions ??= []).push(mathFromMarkdown());
}
