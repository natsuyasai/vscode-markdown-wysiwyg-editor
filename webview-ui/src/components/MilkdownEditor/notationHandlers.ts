import type { Emphasis, Link, List, ListItem, Strong } from "mdast";
import type { Handle, State } from "mdast-util-to-markdown";
import type {
  Annotated,
  LinkNotation,
  ListItemNotation,
  OrderedListNotation,
} from "./annotateNotation";
import { DEFAULT_MARKERS } from "./annotateNotation";

const BULLETS = ["-", "*", "+"];
const ORDERED_DELIMITERS = [".", ")"];

/** 元の記号。指定がなければ、含まれているリストの記号に合わせる */
function listMarker(node: Annotated<List, OrderedListNotation>, state: State): string {
  const allowed = node.ordered ? ORDERED_DELIMITERS : BULLETS;
  const marker = [node.marker, state.bulletCurrent].find(
    (candidate) => typeof candidate === "string" && allowed.includes(candidate)
  );
  return marker ?? DEFAULT_MARKERS[node.ordered ? "ordered" : "bullet"];
}

function indentLines(value: string, width: number): string {
  return value.replace(/(^|\n)(?=[^\n])/g, `$1${" ".repeat(width)}`);
}

/** リストの記号・番号の付け方・字下げを、元の記法に合わせる */
function keepListNotation(base: Handle): Handle {
  return (node: Annotated<List, OrderedListNotation>, parent, state, info) => {
    const { options } = state;
    const previous = { ...options };
    const marker = listMarker(node, state);
    if (node.ordered) {
      options.bulletOrdered = marker as "." | ")";
      options.incrementListMarker = node.increment !== false;
    } else {
      options.bullet = marker as "-" | "*" | "+";
      options.bulletOther = options.bullet === "-" ? "*" : "-";
    }
    const value = base(node, parent, state, info);
    Object.assign(options, {
      bullet: previous.bullet,
      bulletOther: previous.bulletOther,
      bulletOrdered: previous.bulletOrdered,
      incrementListMarker: previous.incrementListMarker,
    });
    // 直前もリストなら、字下げすると直前のリストの項目の中に入ってしまう
    const index = parent && "children" in parent ? parent.children.findIndex((x) => x === node) : 0;
    const followsList = index > 0 && parent?.children[index - 1].type === "list";
    return followsList ? value : indentLines(value, node.indent ?? 0);
  };
}

/** 項目の記号と中身の間の空白を、元の幅に合わせる */
function keepListItemPadding(base: Handle): Handle {
  return (node: Annotated<ListItem, ListItemNotation>, parent, state, info) => {
    const value = base(node, parent, state, info);
    const extra = (node.padding ?? 1) - 1;
    const [marker] = /^\S+ /.exec(value) ?? [];
    if (extra <= 0 || marker === undefined) {
      return value;
    }
    return marker + indentLines(value.slice(marker.length), extra);
  };
}

const WORD_CHARACTER = /[\p{L}\p{N}_]/u;

/** `_` は単語の途中では強調にならないため、隣が文字なら `*` を使う */
function avoidIntrawordUnderscore(base: Handle): Handle {
  return (node: (Emphasis | Strong) & { marker?: string }, parent, state, info) => {
    const isIntraword =
      WORD_CHARACTER.test(info.before.slice(-1)) || WORD_CHARACTER.test(info.after.slice(0, 1));
    const target = node.marker === "_" && isIntraword ? { ...node, marker: "*" } : node;
    return base(target, parent, state, info);
  };
}

/** `<>` で囲んでも、文字とURLがそのまま読み直せるか */
function isSafeInAngleBrackets({ url }: Link): boolean {
  // `<>` の中ではエスケープが効かず、`\\` が増えたり、`|` で表のセルが分かれたりする
  return /^https?:[^\\|]*$/.test(url);
}

/** 文字とURLが同じリンクを、元が `<>` か、`<>` にしても問題ない場合だけ `<>` で書き出す */
function keepResourceLink(base: Handle): Handle {
  return (node: Annotated<Link, LinkNotation>, parent, state, info) => {
    const { resourceLink } = state.options;
    const isWrittenInAngleBrackets = (node.form ?? null) === null && !/[\\|]/.test(node.url);
    state.options.resourceLink =
      node.form === "resource" || !(isWrittenInAngleBrackets || isSafeInAngleBrackets(node));
    const value = base(node, parent, state, info);
    state.options.resourceLink = resourceLink;
    return value;
  };
}

/**
 * `after: undefined` の条件を、条件なしに直す
 *
 * mdast-util-mathの `$` の条件は値がundefinedのキーを持ち、「次の文字がエスケープされるなら不要」と扱われる。
 * そのままでは `$*x*$` が `$\*x*$` と書き出され、読み直すと数式になってしまう。
 */
function dropUndefinedConditions(state: State): void {
  state.unsafe = state.unsafe.map((pattern) => {
    const { after, ...rest } = pattern;
    return after === undefined ? rest : pattern;
  });
}

/** 登録済みのハンドラを、元の記法を保つものに置き換える */
export function keepNotation(state: State): void {
  dropUndefinedConditions(state);
  const wrappers: Record<string, (base: Handle) => Handle> = {
    link: keepResourceLink,
    list: keepListNotation,
    listItem: keepListItemPadding,
    emphasis: avoidIntrawordUnderscore,
    strong: avoidIntrawordUnderscore,
  };
  const handlers = state.handlers as Record<string, Handle>;
  for (const [type, wrap] of Object.entries(wrappers)) {
    handlers[type] = wrap(handlers[type]);
  }
}
