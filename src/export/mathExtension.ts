import { type TokenizerAndRendererExtension, type Tokens } from "marked";
import katex from "katex";
import { escapeHtml } from "./escapeHtml";

/*
 * 数式の解釈は、編集モードに合わせる。
 * - 区切りの切り出しは remark-math（micromark-extension-math）と同じ
 * - インラインの "$" 1個の数式は、Crepeのlatex機能と同じく次のときは通常の文字にする
 *   （開きの直後が空白、閉じの直前が空白、閉じの直後が数字）。"$5 から $10" を数式にしないため
 */

/** MathMLで出力するため、CSSやフォントは不要。構文エラーは元の式を赤字で出力する */
function renderMath(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, {
      displayMode,
      output: "mathml",
      throwOnError: false,
      strict: "ignore",
    });
  } catch {
    return `<code>${escapeHtml(tex)}</code>`;
  }
}

/** 独立した行に表示する数式 */
export function renderDisplayMath(tex: string): string {
  return `<div class="math-display">${renderMath(tex, true)}</div>\n`;
}

/** 通常の文字として出力するトークン（中身はMarkdownとして解釈しない） */
function literal(raw: string): Tokens.Text {
  return { type: "text", raw, text: raw };
}

/** 開きと同じ長さの "$" の並びを探し、その直後の位置を返す */
function findClosingEnd(src: string, size: number): number | undefined {
  const sequences = /\$+/g;
  sequences.lastIndex = size;
  for (let match = sequences.exec(src); match; match = sequences.exec(src)) {
    if (match[0].length === size) {
      return sequences.lastIndex;
    }
  }
  return undefined;
}

function stripPadding(content: string): string {
  const padded = /^[ \n][\s\S]*[ \n]$/.test(content) && /[^ \n]/.test(content);
  return padded ? content.slice(1, -1) : content;
}

/** "$" で始まる文字列の先頭を、インライン数式か通常の文字に切り出す */
function tokenizeInlineMath(src: string): Tokens.Generic | undefined {
  const size = /^\$*/.exec(src)?.[0].length ?? 0;
  if (size === 0) {
    return undefined;
  }
  const end = findClosingEnd(src, size);
  if (end === undefined) {
    return literal(src.slice(0, size));
  }
  const raw = src.slice(0, end);
  if (size === 1 && (/^\$\s|\s\$$/.test(raw) || /\d/.test(src[end] ?? ""))) {
    // 開きの "$" だけを文字にし、後ろの装飾・リンク・数式は通常どおり解釈する
    return literal("$");
  }
  return { type: "inlineMath", raw, text: stripPadding(raw.slice(size, -size)) };
}

const inlineMath: TokenizerAndRendererExtension = {
  name: "inlineMath",
  level: "inline",
  start(src) {
    return /(?<!\\)\$/.exec(src)?.index;
  },
  tokenizer: tokenizeInlineMath,
  renderer(token) {
    return renderMath(token.text as string, false);
  },
};

/** 開きの行。"$" は2個以上で、同じ行の後ろに "$" がないもの */
const BLOCK_OPENING = /^( {0,3})(\$\$+)[^$\n]*(?:\n|$)/;

const blockMath: TokenizerAndRendererExtension = {
  name: "blockMath",
  level: "block",
  start(src) {
    return /(?<=\n) {0,3}\$\$+[^$\n]*(?=\n|$)/.exec(src)?.index;
  },
  tokenizer(src) {
    const opening = BLOCK_OPENING.exec(src);
    if (!opening) {
      return undefined;
    }
    const [head, indent, fence] = opening;
    const rest = src.slice(head.length);
    const closing = new RegExp(`^ {0,3}\\${fence.split("").join("\\")}\\$*[ \\t]*(?:\\n|$)`, "m");
    // 閉じがなければ、編集モードと同じく末尾までを数式にする
    const end = closing.exec(rest);
    const content = end ? rest.slice(0, end.index) : rest;
    const text = content
      .replace(new RegExp(`^ {0,${String(indent.length)}}`, "gm"), "")
      .replace(/\n$/, "");
    const raw = end ? src.slice(0, head.length + end.index + end[0].length) : src;
    return { type: "blockMath", raw, text };
  },
  renderer(token) {
    return renderDisplayMath(token.text as string);
  },
};

/**
 * 強調の区切りを探す前に、インライン数式の中身を伏せる。
 * 数式の中の "_" や "*" が、外の記号と強調の組にならないようにする（文字数は変えない）。
 */
export function maskInlineMath(src: string): string {
  // "\$" を読み飛ばしながら、"$" の並びを順に調べる
  const candidates = /\\[\s\S]|\$+/g;
  let masked = src;
  for (let match = candidates.exec(src); match; match = candidates.exec(src)) {
    if (!match[0].startsWith("$")) {
      continue;
    }
    const token = tokenizeInlineMath(src.slice(match.index));
    if (token?.type !== "inlineMath") {
      continue;
    }
    const size = match[0].length;
    const end = match.index + token.raw.length;
    masked =
      masked.slice(0, match.index + size) +
      "a".repeat(token.raw.length - size * 2) +
      masked.slice(end - size);
    candidates.lastIndex = end;
  }
  return masked;
}

export const mathExtensions = [blockMath, inlineMath];
