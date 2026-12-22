import { $remark } from "@milkdown/utils";
import type { Data, Processor } from "unified";

/** remark-parse が使う構文拡張の型（micromark の Extension） */
type SyntaxExtension = Extract<
  NonNullable<Data["micromarkExtensions"]>[number],
  { text?: unknown }
>;
type Construct = Exclude<
  NonNullable<NonNullable<SyntaxExtension["text"]>[number]>,
  readonly unknown[]
>;
type Code = Parameters<Parameters<Construct["tokenize"]>[0]["consume"]>[0];

const DOLLAR = 36;

/** 空白・タブ・改行か（micromarkはタブと改行を負の数で表す） */
function isWhitespace(code: Code): boolean {
  return code !== null && (code < 0 || code === 32);
}

function isDigit(code: Code): boolean {
  return code !== null && code >= 48 && code <= 57;
}

/** 1個の `$` で囲んだ範囲が、数式にする条件（pandocの規則）を満たすか */
function isPandocMath(consumed: Code[], next: Code): boolean {
  const isSingleDollar = consumed[1] !== DOLLAR;
  return (
    !isSingleDollar ||
    (!isWhitespace(consumed[1]) && !isWhitespace(consumed.at(-2) ?? null) && !isDigit(next))
  );
}

/** 条件を満たさなければ、開きの `$` だけを文字にして、その後ろを通常どおり解釈させる */
function restrictToPandocMath(construct: Construct): Construct {
  return {
    ...construct,
    tokenize(effects, ok, nok) {
      const consumed: Code[] = [];
      const recording: typeof effects = {
        ...effects,
        consume(code) {
          consumed.push(code);
          effects.consume(code);
        },
      };
      return construct.tokenize.call(
        this,
        recording,
        (code) => (isPandocMath(consumed, code) ? ok(code) : nok(code)),
        nok
      );
    },
  };
}

function restrictExtension(extension: SyntaxExtension): SyntaxExtension {
  const constructs = [extension.text?.[DOLLAR] ?? []].flat();
  if (!constructs.some((construct) => construct.name === "mathText")) {
    return extension;
  }
  return {
    ...extension,
    text: {
      ...extension.text,
      [DOLLAR]: constructs.map((construct) =>
        construct.name === "mathText" ? restrictToPandocMath(construct) : construct
      ),
    },
  };
}

/**
 * `$5 と **太字** で $10` のような、数式にしない `$` の間を、通常のMarkdownとして読む
 *
 * Crepeは、remark-mathが数式と読んだ範囲のうち条件に合わないものを、元のテキストのままの文字に戻す。
 * それでは間にある装飾やリンクが失われるため、構文解析の時点で数式と読まないようにする。
 * 判定の条件はCrepe（remarkInlineMathGuardPlugin）と同じ。
 */
export const remarkPandocInlineMath = $remark(
  "remarkPandocInlineMath",
  () =>
    function (this: Processor) {
      const data = this.data();
      data.micromarkExtensions = data.micromarkExtensions?.map((extension) =>
        restrictExtension(extension as SyntaxExtension)
      );
    }
);
