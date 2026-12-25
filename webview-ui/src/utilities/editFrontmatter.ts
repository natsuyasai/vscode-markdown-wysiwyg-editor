import {
  isAlias,
  isMap,
  isNode,
  isScalar,
  isSeq,
  LineCounter,
  parseDocument,
  Scalar,
  visit,
} from "yaml";
import type { Document, Node, Pair, YAMLSeq } from "yaml";
import { formatFrontmatterValue } from "@/utilities/formatFrontmatterValue";
import { splitFrontmatter } from "@/utilities/parseFrontmatter";

/**
 * フロントマターのYAML（区切りの "---" を含まない文字列）を、書式を保ったまま編集する純粋関数。
 *
 * オブジェクトから書き出し直すとコメントや引用符が失われるため、該当箇所の文字列だけを差し替える。
 * 差し替えた結果は必ず読み直し、狙った値だけが変わったことを確かめてから返す。
 * 行と要素は、`getFrontmatterTable` が返した配列の添字で指定する。
 */

export type FrontmatterScalar = string | number | boolean | null;

export interface FrontmatterItem {
  value: FrontmatterScalar;
  /** 入力欄に出す文字列。数値・真偽値は元の表記（`1.0` など）、nullは空文字列 */
  text: string;
}

interface FrontmatterRowBase {
  key: string;
  canRename: boolean;
  canRemove: boolean;
}

export type FrontmatterRow =
  | (FrontmatterRowBase & FrontmatterItem & { kind: "scalar" })
  | (FrontmatterRowBase & { kind: "list"; items: FrontmatterItem[] })
  | (FrontmatterRowBase & { kind: "readonly"; text: string });

export interface FrontmatterTable {
  rows: FrontmatterRow[];
  canAddRow: boolean;
}

/** `unsupported` は、書式を保ったまま安全に編集できない形（YAMLとして編集してもらう） */
export type FrontmatterEditFailure = "empty-key" | "duplicate-key" | "unsupported";

export type FrontmatterEditResult =
  { ok: true; yaml: string } | { ok: false; reason: FrontmatterEditFailure };

export interface FrontmatterYamlError {
  reason: "syntax" | "not-mapping" | "duplicate-key" | "empty-key";
  /** 1始まりの行番号。場所を特定できないときはない */
  line?: number;
  /** yamlライブラリの説明（英語） */
  detail?: string;
}

export type FrontmatterYamlValidation = { ok: true } | { ok: false; error: FrontmatterYamlError };

/** 差し替える文字列と、それを読み直したときに得られるべき値 */
interface Candidate {
  source: string;
  value: unknown;
}

interface Entry {
  key: string;
  value: unknown;
}

interface ParsedYaml {
  doc: Document.Parsed;
  pairs: Pair[];
  entries: Entry[];
  /** 行単位で編集できる形（ブロック記法のマッピング）か */
  editable: boolean;
}

type EditableScalar = Scalar<FrontmatterScalar> & { range: [number, number, number] };

const UNSUPPORTED: FrontmatterEditResult = { ok: false, reason: "unsupported" };

// 文書の区切り・終端やディレクティブがあると、末尾への追加や末尾の削除で文書の構造が変わる
const DOCUMENT_MARKER_REGEX = /^(?:---|\.\.\.)(?:\s|$)|^%/m;

/** データとして読んだときのキー名（オブジェクトのキーと同じ規則） */
function keyName(key: unknown, doc: Document): string {
  const value: unknown = isNode(key) ? key.toJS(doc) : key;
  if (typeof value === "object" && value !== null) {
    return JSON.stringify(value);
  }
  return formatFrontmatterValue(value);
}

/** 文書に戻したとき、全体が1つのフロントマターとして読めるか */
function isReadableInMarkdown(yaml: string): boolean {
  const markdown = `---\n${yaml}\n---\n`;
  return yaml.trim() === "" || splitFrontmatter(markdown).raw === markdown;
}

function parseYaml(yaml: string): ParsedYaml | null {
  return isReadableInMarkdown(yaml) ? parseMapping(yaml) : null;
}

function readEntries(pairs: Pair[], doc: Document): Entry[] | null {
  try {
    return pairs.map(({ key, value }) => ({
      key: keyName(key, doc),
      value: isNode(value) ? (value.toJS(doc) as unknown) : null,
    }));
  } catch {
    // 定義のないエイリアスなどは、構文エラーではなく値を読むときの例外になる
    return null;
  }
}

function parseMapping(yaml: string): ParsedYaml | null {
  const doc = parseDocument(yaml, { keepSourceTokens: true });
  if (doc.errors.length > 0) {
    return null;
  }
  if (doc.contents === null) {
    return { doc, pairs: [], entries: [], editable: true };
  }
  if (!isMap(doc.contents)) {
    return null;
  }
  const pairs: Pair[] = doc.contents.items;
  const entries = readEntries(pairs, doc);
  return (
    entries && {
      doc,
      pairs,
      entries,
      editable: !doc.contents.flow && !DOCUMENT_MARKER_REGEX.test(yaml),
    }
  );
}

function isSameValue(a: unknown, b: unknown): boolean {
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
    return Object.is(a, b);
  }
  const aEntries = Object.entries(a);
  const bEntries = Object.entries(b);
  return (
    Array.isArray(a) === Array.isArray(b) &&
    aEntries.length === bEntries.length &&
    aEntries.every(
      ([key, value], index) => key === bEntries[index][0] && isSameValue(value, bEntries[index][1])
    )
  );
}

function readsAs(yaml: string, expected: Entry[]): boolean {
  // 先に値を比べる。splitFrontmatterは、不採用の候補についてもYAMLの警告を出力してしまう
  const entries = parseMapping(yaml)?.entries;
  return entries !== undefined && isSameValue(entries, expected) && isReadableInMarkdown(yaml);
}

/** 候補を順に試し、読み直して期待どおりになった最初の結果を採用する */
function applyFirstSafe(
  candidates: Candidate[],
  build: (source: string) => string,
  expect: (value: unknown) => Entry[]
): FrontmatterEditResult {
  for (const { source, value } of candidates) {
    const yaml = build(source);
    if (readsAs(yaml, expect(value))) {
      return { ok: true, yaml };
    }
  }
  return UNSUPPORTED;
}

function isEditableScalar(node: unknown): node is EditableScalar {
  if (!isScalar(node) || node.anchor !== undefined || node.tag !== undefined || !node.range) {
    return false;
  }
  if (node.type === Scalar.BLOCK_LITERAL || node.type === Scalar.BLOCK_FOLDED) {
    return false;
  }
  const { value } = node;
  // 1行の入力欄に出すと改行が失われる
  return (
    (typeof value === "string" && !value.includes("\n")) ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    value === null
  );
}

function isEditableList(node: unknown): node is YAMLSeq<EditableScalar> {
  return (
    isSeq(node) &&
    node.anchor === undefined &&
    node.tag === undefined &&
    node.items.every(isEditableScalar)
  );
}

function toItem(yaml: string, { value, range }: EditableScalar): FrontmatterItem {
  if (value === null) {
    return { value, text: "" };
  }
  return { value, text: typeof value === "string" ? value : yaml.slice(range[0], range[1]) };
}

/** 値の前の ":" の位置。`? key` だけの行などにはない */
function colonOffset(pair: Pair): number | undefined {
  return pair.srcToken?.sep?.find((token) => token.type === "map-value-ind")?.offset;
}

function isExplicitKey(pair: Pair): boolean {
  return pair.srcToken?.start.some((token) => token.type === "explicit-key-ind") ?? false;
}

function canRenameKey(pair: Pair): boolean {
  return isEditableScalar(pair.key) && !isExplicitKey(pair) && colonOffset(pair) !== undefined;
}

/** ほかの行から参照されているアンカーを含む行は、削除すると参照先がなくなる */
function isReferencedElsewhere(pairs: Pair[], target: Pair): boolean {
  const anchors = new Set<string>();
  const visitNodes = (pair: Pair, onNode: (node: Node) => void) => {
    for (const root of [pair.key, pair.value]) {
      if (isNode(root)) {
        visit(root, { Node: (_key, node) => onNode(node) });
      }
    }
  };
  visitNodes(target, (node) => {
    if (!isAlias(node) && node.anchor) {
      anchors.add(node.anchor);
    }
  });
  let referenced = false;
  if (anchors.size > 0) {
    for (const pair of pairs) {
      if (pair !== target) {
        visitNodes(pair, (node) => {
          referenced ||= isAlias(node) && anchors.has(node.source);
        });
      }
    }
  }
  return referenced;
}

export function getFrontmatterTable(yaml: string): FrontmatterTable {
  const parsed = parseYaml(yaml);
  if (!parsed) {
    return { rows: [], canAddRow: false };
  }
  const { pairs, entries, editable } = parsed;
  const rows = pairs.map((pair, index): FrontmatterRow => {
    const base = {
      key: entries[index].key,
      canRename: editable && canRenameKey(pair),
      canRemove: editable && !isReferencedElsewhere(pairs, pair),
    };
    if (editable && colonOffset(pair) !== undefined) {
      if (isEditableScalar(pair.value)) {
        return { ...base, kind: "scalar", ...toItem(yaml, pair.value) };
      }
      if (isEditableList(pair.value)) {
        const items = pair.value.items.map((item) => toItem(yaml, item));
        return { ...base, kind: "list", items };
      }
    }
    return { ...base, kind: "readonly", text: formatFrontmatterValue(entries[index].value) };
  });
  return { rows, canAddRow: editable };
}

/** 文字列として書く候補。元の引用符を優先し、読み直せないときは二重引用符にする */
function stringCandidates(value: string, style?: Scalar["type"]): Candidate[] {
  const double = { source: JSON.stringify(value), value };
  switch (style) {
    case Scalar.QUOTE_DOUBLE:
      return [double];
    case Scalar.QUOTE_SINGLE:
      return [{ source: `'${value.replaceAll("'", "''")}'`, value }, double];
    default:
      return [{ source: value, value }, double];
  }
}

/** 入力をYAMLの値として読む。全体が1つの単純な値（または単純な値の配列）でなければnull */
function interpretAsYaml(text: string): Candidate | null {
  const source = text.trim();
  if (source.includes("\n")) {
    return null;
  }
  const doc = parseDocument(source);
  const node = doc.contents;
  if (doc.errors.length > 0 || !(isEditableScalar(node) || isEditableList(node))) {
    return null;
  }
  // 範囲が全体と一致しなければ、コメントなど値以外のものが混ざっている
  if (node.range?.[0] !== 0 || node.range[1] !== source.length) {
    return null;
  }
  return { source, value: node.toJS(doc) };
}

/** 新しく書く値の候補。通常のYAMLとして解釈し、できなければ文字列にする */
function newValueCandidates(text: string): Candidate[] {
  const interpreted = interpretAsYaml(text);
  const strings = stringCandidates(text);
  const losesSpaces = typeof interpreted?.value === "string" && text !== text.trim();
  return interpreted && !losesSpaces ? [interpreted, ...strings] : strings;
}

/** 既存の値を書き換える候補。元の型を保つ */
function replacementCandidates(node: EditableScalar, text: string): Candidate[] {
  if (node.value === null) {
    return newValueCandidates(text);
  }
  if (typeof node.value === "string") {
    return stringCandidates(text, node.type);
  }
  const interpreted = interpretAsYaml(text);
  return interpreted && typeof interpreted.value === typeof node.value
    ? [interpreted]
    : stringCandidates(text);
}

function splice(text: string, start: number, end: number, inserted: string): string {
  return text.slice(0, start) + inserted + text.slice(end);
}

/** 値を差し替える。値が書かれていないときは、直前の記号（":" や "-"）の後ろに書き足す */
function writeScalar(
  yaml: string,
  { range }: EditableScalar,
  indicatorOffset: number,
  source: string
): string {
  if (range[1] > range[0]) {
    return splice(yaml, range[0], range[1], source);
  }
  const afterIndicator = indicatorOffset + 1;
  const blankToLineEnd = /^[ \t]+(?=\n|$)/.exec(yaml.slice(afterIndicator))?.[0].length ?? 0;
  const position = afterIndicator + blankToLineEnd;
  return splice(yaml, position, position, blankToLineEnd > 0 ? source : ` ${source}`);
}

function replaceEntry(entries: Entry[], index: number, change: Partial<Entry>): Entry[] {
  return entries.map((entry, i) => (i === index ? { ...entry, ...change } : entry));
}

/** 位置を含む行の先頭 */
function lineStart(text: string, position: number): number {
  return position === 0 ? 0 : text.lastIndexOf("\n", position - 1) + 1;
}

/** 位置を含む行の末尾（改行の手前） */
function lineEnd(text: string, position: number): number {
  const newline = text.indexOf("\n", position);
  return newline === -1 ? text.length : newline;
}

function removeLines(text: string, start: number, end: number): string {
  const from = lineStart(text, start);
  const to = lineEnd(text, end);
  // 最終行には後ろの改行がないので、前の改行を消す
  return to === text.length ? text.slice(0, Math.max(from - 1, 0)) : splice(text, from, to + 1, "");
}

function insertLineAfter(text: string, position: number, line: string): string {
  const end = lineEnd(text, position);
  return splice(text, end, end, `\n${line}`);
}

interface ScalarTarget {
  parsed: ParsedYaml;
  node: EditableScalar;
  colon: number;
}

interface ListTarget {
  parsed: ParsedYaml;
  node: YAMLSeq<EditableScalar>;
  colon: number;
}

function findValue(yaml: string, rowIndex: number) {
  const parsed = parseYaml(yaml);
  const pair = parsed?.pairs.find((_pair, index) => index === rowIndex);
  const colon = pair && colonOffset(pair);
  return parsed?.editable && pair && colon !== undefined
    ? { parsed, node: pair.value, colon }
    : null;
}

function findScalar(yaml: string, rowIndex: number): ScalarTarget | null {
  const found = findValue(yaml, rowIndex);
  return found && isEditableScalar(found.node) ? { ...found, node: found.node } : null;
}

function findList(yaml: string, rowIndex: number): ListTarget | null {
  const found = findValue(yaml, rowIndex);
  return found && isEditableList(found.node) ? { ...found, node: found.node } : null;
}

export function setFrontmatterValue(
  yaml: string,
  rowIndex: number,
  text: string
): FrontmatterEditResult {
  const target = findScalar(yaml, rowIndex);
  if (!target) {
    return UNSUPPORTED;
  }
  const { parsed, node, colon } = target;
  if (toItem(yaml, node).text === text) {
    return { ok: true, yaml };
  }
  return applyFirstSafe(
    replacementCandidates(node, text),
    (source) => writeScalar(yaml, node, colon, source),
    (value) => replaceEntry(parsed.entries, rowIndex, { value })
  );
}

/** 配列の要素の前にある記号（ブロック配列の "-"、フロー配列の ","）の位置 */
function itemTokenOffset(
  list: YAMLSeq,
  itemIndex: number,
  type: "seq-item-ind" | "comma"
): number | undefined {
  const token = list.srcToken;
  if (token?.type !== "block-seq" && token?.type !== "flow-collection") {
    return undefined;
  }
  const item = token.items.find((_item, index) => index === itemIndex);
  return item?.start.find((part) => part.type === type)?.offset;
}

/** ブロック配列の要素の末尾。値が書かれていなければ "-" の位置 */
function blockItemEnd({ range }: EditableScalar, dash: number): number {
  return range[1] > range[0] ? range[1] : dash;
}

/** 要素の候補。配列の中に配列は作らない */
function scalarsOnly(candidates: Candidate[]): Candidate[] {
  return candidates.filter(({ value }) => !Array.isArray(value));
}

export function setFrontmatterItem(
  yaml: string,
  rowIndex: number,
  itemIndex: number,
  text: string
): FrontmatterEditResult {
  const target = findList(yaml, rowIndex);
  const item = target?.node.items.find((_item, index) => index === itemIndex);
  if (!target || !item) {
    return UNSUPPORTED;
  }
  const { parsed, node } = target;
  const items = node.items.map(({ value }) => value);
  if (toItem(yaml, item).text === text) {
    return { ok: true, yaml };
  }
  const dash = itemTokenOffset(node, itemIndex, "seq-item-ind") ?? item.range[0];
  return applyFirstSafe(
    scalarsOnly(replacementCandidates(item, text)),
    (source) => writeScalar(yaml, item, dash, source),
    (value) =>
      replaceEntry(parsed.entries, rowIndex, {
        value: items.map((current, index): unknown => (index === itemIndex ? value : current)),
      })
  );
}

function insertItem(yaml: string, list: YAMLSeq<EditableScalar>, source: string): string {
  const last = list.items.at(-1);
  if (!last) {
    const inside = (list.range?.[0] ?? 0) + 1;
    return splice(yaml, inside, inside, source);
  }
  const dash = itemTokenOffset(list, list.items.length - 1, "seq-item-ind");
  if (dash === undefined) {
    return splice(yaml, last.range[1], last.range[1], `, ${source}`);
  }
  const indent = yaml.slice(lineStart(yaml, dash), dash);
  return insertLineAfter(yaml, blockItemEnd(last, dash), `${indent}- ${source}`);
}

export function addFrontmatterItem(
  yaml: string,
  rowIndex: number,
  text: string
): FrontmatterEditResult {
  const target = findList(yaml, rowIndex);
  if (!target) {
    return UNSUPPORTED;
  }
  const { parsed, node } = target;
  const items = node.items.map(({ value }) => value);
  return applyFirstSafe(
    scalarsOnly(newValueCandidates(text)),
    (source) => insertItem(yaml, node, source),
    (value) => replaceEntry(parsed.entries, rowIndex, { value: [...items, value] })
  );
}

function deleteFlowItem(yaml: string, list: YAMLSeq<EditableScalar>, itemIndex: number): string {
  let [start, end] = list.items[itemIndex].range;
  if (itemIndex < list.items.length - 1) {
    end = (itemTokenOffset(list, itemIndex + 1, "comma") ?? end) + 1;
    // 直後のコメントまで詰めると、"[#" のようにコメントとして読めなくなる
    end += /^[ \t]*(?![ \t#])/.exec(yaml.slice(end))?.[0].length ?? 0;
  } else {
    const comma = itemTokenOffset(list, itemIndex, "comma");
    // 間に前の要素のコメントがあるときは、カンマごと消さずに残す（末尾のカンマは書式として正しい）
    if (comma !== undefined && yaml.slice(comma + 1, start).trim() === "") {
      start = comma;
    }
  }
  const removed = splice(yaml, start, end, "");
  const leftOnLine = removed.slice(lineStart(removed, start), lineEnd(removed, start));
  return leftOnLine.trim() === "" ? removeLines(removed, start, start) : removed;
}

function deleteItem(yaml: string, { node, colon }: ListTarget, itemIndex: number): string {
  const item = node.items[itemIndex];
  const dash = itemTokenOffset(node, itemIndex, "seq-item-ind");
  const isOnlyItem = node.items.length === 1;
  if (dash === undefined) {
    return isOnlyItem && node.range
      ? splice(yaml, node.range[0], node.range[1], "[]")
      : deleteFlowItem(yaml, node, itemIndex);
  }
  const removed = removeLines(yaml, dash, blockItemEnd(item, dash));
  // "[]" を書かないと、空の配列ではなくnullになる
  return isOnlyItem ? splice(removed, colon + 1, colon + 1, " []") : removed;
}

export function removeFrontmatterItem(
  yaml: string,
  rowIndex: number,
  itemIndex: number
): FrontmatterEditResult {
  const target = findList(yaml, rowIndex);
  if (!target?.node.items.some((_item, index) => index === itemIndex)) {
    return UNSUPPORTED;
  }
  const value = target.node.items
    .map((item) => item.value)
    .filter((_value, index) => index !== itemIndex);
  return applyFirstSafe(
    [{ source: "", value }],
    () => deleteItem(yaml, target, itemIndex),
    () => replaceEntry(target.parsed.entries, rowIndex, { value })
  );
}

/** 追加・変更後のキー名として使えない理由。使えるならnull */
function keyNameFailure(name: string, otherEntries: Entry[]): FrontmatterEditFailure | null {
  if (name === "") {
    return "empty-key";
  }
  return otherEntries.some(({ key }) => key === name) ? "duplicate-key" : null;
}

export function renameFrontmatterKey(
  yaml: string,
  rowIndex: number,
  newKey: string
): FrontmatterEditResult {
  const found = findValue(yaml, rowIndex);
  if (!found) {
    return UNSUPPORTED;
  }
  const { pairs, entries } = found.parsed;
  const pair = pairs[rowIndex];
  const node = pair.key;
  if (!canRenameKey(pair) || !isEditableScalar(node)) {
    return UNSUPPORTED;
  }
  const name = newKey.trim();
  if (name === entries[rowIndex].key) {
    return { ok: true, yaml };
  }
  const failure = keyNameFailure(
    name,
    entries.filter((_entry, index) => index !== rowIndex)
  );
  if (failure) {
    return { ok: false, reason: failure };
  }
  return applyFirstSafe(
    stringCandidates(name, node.type),
    (source) => splice(yaml, node.range[0], node.range[1], source),
    () => replaceEntry(entries, rowIndex, { key: name })
  );
}

/** ノードの内容の末尾。後ろに続くコメントや空行は含まない。値が書かれていなければ fallback */
function contentEnd(node: unknown, fallback: number): number {
  if (isMap(node) && !node.flow) {
    const last = node.items.at(-1);
    return last ? pairEnd(last, fallback) : fallback;
  }
  if (isSeq(node) && !node.flow) {
    const lastIndex = node.items.length - 1;
    const dash = itemTokenOffset(node, lastIndex, "seq-item-ind");
    return contentEnd(node.items[lastIndex], dash === undefined ? fallback : dash + 1);
  }
  const range = isNode(node) ? node.range : undefined;
  // 値が書かれていないノードの範囲は、コメントの後ろなど離れた位置を指すことがある
  return range && range[1] > range[0] ? range[1] : fallback;
}

function pairEnd(pair: Pair, fallback: number): number {
  const colon = colonOffset(pair);
  return colon === undefined ? contentEnd(pair.key, fallback) : contentEnd(pair.value, colon + 1);
}

function rowStart(pair: Pair): number {
  const explicit = pair.srcToken?.start.find((token) => token.type === "explicit-key-ind");
  return explicit?.offset ?? (isNode(pair.key) ? (pair.key.range?.[0] ?? 0) : 0);
}

/** 行の内容の末尾。ブロックスカラーの範囲は末尾の改行を含むため、その手前にする */
function rowEnd(yaml: string, pair: Pair): number {
  const end = pairEnd(pair, rowStart(pair) + 1);
  return yaml[end - 1] === "\n" ? end - 1 : end;
}

export function addFrontmatterRow(yaml: string, key: string, text: string): FrontmatterEditResult {
  const parsed = parseYaml(yaml);
  if (!parsed?.editable) {
    return UNSUPPORTED;
  }
  const { pairs, entries } = parsed;
  const name = key.trim();
  const failure = keyNameFailure(name, entries);
  if (failure) {
    return { ok: false, reason: failure };
  }
  const values = text.trim() === "" ? [{ source: "", value: null }] : newValueCandidates(text);
  const lines = stringCandidates(name).flatMap(({ source: keySource }) =>
    values.map(({ source, value }) => ({ source: `${keySource}: ${source}`.trimEnd(), value }))
  );
  const last = pairs.at(-1);
  return applyFirstSafe(
    lines,
    (line) => {
      if (!last) {
        return line;
      }
      const start = rowStart(last);
      const indent = yaml.slice(lineStart(yaml, start), start);
      return insertLineAfter(yaml, rowEnd(yaml, last), indent + line);
    },
    (value) => [...entries, { key: name, value }]
  );
}

export function removeFrontmatterRow(yaml: string, rowIndex: number): FrontmatterEditResult {
  const parsed = parseYaml(yaml);
  const pair = parsed?.pairs.find((_pair, index) => index === rowIndex);
  if (!parsed?.editable || !pair) {
    return UNSUPPORTED;
  }
  if (parsed.pairs.length === 1) {
    // コメントだけのブロックは、フロントマターとして読み直せず本文に出てしまう
    return { ok: true, yaml: "" };
  }
  return applyFirstSafe(
    [{ source: "", value: null }],
    () => removeLines(yaml, rowStart(pair), rowEnd(yaml, pair)),
    () => parsed.entries.filter((_entry, index) => index !== rowIndex)
  );
}

/** YAML欄の入力を、文書へ反映してよいか調べる。空の内容は「フロントマターなし」として正しい */
export function validateFrontmatterYaml(yaml: string): FrontmatterYamlValidation {
  if (yaml.trim() === "") {
    return { ok: true };
  }
  const lineCounter = new LineCounter();
  const doc = parseDocument(yaml, { keepSourceTokens: true, lineCounter, prettyErrors: false });
  const fail = (
    reason: FrontmatterYamlError["reason"],
    offset?: number,
    detail?: string
  ): FrontmatterYamlValidation => ({
    ok: false,
    error: {
      reason,
      ...(offset !== undefined && { line: lineCounter.linePos(offset).line }),
      ...(detail !== undefined && { detail }),
    },
  });

  const syntaxError = doc.errors.at(0);
  if (syntaxError) {
    const reason = syntaxError.code === "DUPLICATE_KEY" ? "duplicate-key" : "syntax";
    return fail(reason, syntaxError.pos[0], syntaxError.message);
  }
  if (!isMap(doc.contents)) {
    return fail("not-mapping");
  }
  // 区切りの行を含む内容や展開できないエイリアスなど、文書に戻すと読み直せないもの
  if (!parseYaml(yaml)) {
    return fail("syntax");
  }
  const names = new Set<string>();
  for (const pair of doc.contents.items) {
    const name = keyName(pair.key, doc);
    if (name.trim() === "") {
      return fail("empty-key", rowStart(pair));
    }
    if (names.has(name)) {
      return fail("duplicate-key", rowStart(pair));
    }
    names.add(name);
  }
  return { ok: true };
}

/** `splitForEditor` の prefix を、開始の区切り・YAML・終了の区切り以降に分ける */
function splitPrefix(prefix: string): { open: string; yaml: string; close: string } | null {
  const { raw } = splitFrontmatter(prefix);
  const match = /^(---\r?\n)([\s\S]*)(\r?\n---(?:\r?\n)?)$/.exec(raw);
  return match && { open: match[1], yaml: match[2], close: match[3] + prefix.slice(raw.length) };
}

/** `splitForEditor` の prefix からYAMLを取り出す。フロントマターがなければ空文字列 */
export function getFrontmatterYaml(prefix: string): string {
  return splitPrefix(prefix)?.yaml ?? "";
}

/**
 * `splitForEditor` の prefix のYAMLを差し替える。直後の空行は保つ
 * - フロントマターがなければ新しく作り、空にしたらブロックごと消す
 */
export function replaceFrontmatterYaml(prefix: string, yaml: string): string {
  if (yaml.trim() === "") {
    return "";
  }
  const { open, close } = splitPrefix(prefix) ?? { open: "---\n", close: "\n---\n\n" };
  return open + yaml + close;
}
