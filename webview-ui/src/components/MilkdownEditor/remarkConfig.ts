import type { Handle } from "mdast-util-to-markdown";
import type { Options } from "remark-stringify";

/**
 * カスタムbreakハンドラ
 * デフォルトの`\\\n`（バックスラッシュ改行）の代わりに`  \n`（trailing spaces）を出力する。
 * テーブルセル内など改行不可の文脈ではスペースを返す（デフォルト動作を維持）。
 */
const hardBreakHandler: Handle = (_node, _parent, state, info) => {
  for (const pattern of state.unsafe) {
    if (pattern.character === "\n" && patternMatchesScope(state.stack, pattern)) {
      return /[ \t]/.test(info.before) ? "" : " ";
    }
  }

  return "  \n";
};

/**
 * カスタムtextハンドラ
 * Milkdownデフォルトのtextハンドラを改善し、テーブルセル内での安全性を確保する。
 * - 末尾の空白を`&#x20;`に変換しない（Milkdownの本来の目的）。空白で終わる文字もエスケープは行う
 * - テーブルセル内など改行が不正となる文脈では`state.safe()`を使用して安全に処理する
 * - ノーブレークスペースは、通常の空白と見分けられるように`&nbsp;`で出力する
 *   （利用者が書いた`&nbsp;`を、同じ行を編集しても保つため）
 */
const textHandler: Handle = (node, parent, state, info) =>
  serializeText(node, parent, state, info).replaceAll("\u00A0", "&nbsp;");

const serializeText: Handle = (node, _parent, state, info) => {
  const value = (node as { value: string }).value;

  // テーブルセル内の場合はstate.safe()を使用して改行文字等を適切にエスケープする
  if (state.stack.includes("tableCell")) {
    return state.safe(value, { ...info, encode: [] });
  }

  // 末尾の空白は、行末にあると `&#x20;` に変換されるため、分けてそのまま出力する
  const [trailing] = /[ \t]*$/.exec(value) ?? [""];
  if (trailing === "") {
    return state.safe(value, { ...info, encode: [] });
  }
  const body = value.slice(0, -trailing.length);
  return state.safe(body, { ...info, after: trailing, encode: [] }) + trailing;
};

/**
 * unsafeパターンがスコープに一致するか判定する
 * mdast-util-to-markdownのpatternInScopeと同等のロジック
 */
function patternMatchesScope(
  stack: string[],
  pattern: {
    inConstruct?: string | string[] | null | undefined;
    notInConstruct?: string | string[] | null | undefined;
  }
): boolean {
  return (
    listInScope(stack, pattern.inConstruct, true) &&
    !listInScope(stack, pattern.notInConstruct, false)
  );
}

function listInScope(
  stack: string[],
  list: string | string[] | null | undefined,
  none: boolean
): boolean {
  if (typeof list === "string") {
    list = [list];
  }

  if (!list || list.length === 0) {
    return none;
  }

  return list.some((item) => stack.includes(item));
}

/**
 * remark-stringifyのカスタムオプションを生成する
 */
export function createRemarkStringifyOptions(): Options {
  return {
    bullet: "-",
    bulletOther: "*",
    rule: "-",
    emphasis: "*",
    strong: "*",
    fences: true,
    listItemIndent: "one",
    handlers: {
      break: hardBreakHandler,
      text: textHandler,
    },
  };
}
