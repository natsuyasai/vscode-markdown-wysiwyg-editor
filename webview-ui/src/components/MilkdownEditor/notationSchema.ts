import type { Ctx, SliceType } from "@milkdown/kit/ctx";
import { bulletListSchema, orderedListSchema } from "@milkdown/kit/preset/commonmark";
import { extendListItemSchemaForTask, tableSchema } from "@milkdown/kit/preset/gfm";
import type { AttributeSpec, Attrs, DOMOutputSpec, TagParseRule } from "@milkdown/kit/prose/model";
import type {
  MarkSchema,
  MarkdownNode,
  NodeSchema,
  ParserState,
  SerializerState,
} from "@milkdown/kit/transformer";
import { linkHrefSchema } from "./linkPlugin";

/** スキーマに足す属性。HTML（コピーと貼り付けで使う）には `data-` を付けた名前で残す */
type NotationAttrs = Record<string, AttributeSpec & { default: string | number | boolean | null }>;

/** `methods` だけを差し替えた state。もとの処理をそのまま使い、渡す属性だけを足すために使う */
function withMethods<State extends object>(state: State, methods: Partial<State>): State {
  return Object.assign(Object.create(state) as State, methods);
}

function pick(attrs: NotationAttrs, from: Attrs | MarkdownNode): Attrs {
  return Object.fromEntries(
    Object.entries(attrs).map(([name, spec]) => [name, (from[name] as unknown) ?? spec.default])
  );
}

function toDataAttributes(attrs: NotationAttrs, values: Attrs): Record<string, string> {
  return Object.fromEntries(
    Object.entries(attrs)
      .filter(([name, spec]) => values[name] !== spec.default)
      .map(([name]) => [`data-${name}`, JSON.stringify(values[name])])
  );
}

function fromDataAttributes(attrs: NotationAttrs, dom: HTMLElement): Attrs {
  return Object.fromEntries(
    Object.entries(attrs).map(([name, spec]) => {
      try {
        const value: unknown = JSON.parse(dom.getAttribute(`data-${name}`) ?? "null");
        const isExpected = typeof value === typeof spec.default || spec.default === null;
        return [
          name,
          isExpected && (value === null || typeof value !== "object") ? value : spec.default,
        ];
      } catch {
        return [name, spec.default];
      }
    })
  );
}

function extendDom<Schema extends NodeSchema | MarkSchema>(schema: Schema, attrs: NotationAttrs) {
  return {
    attrs: { ...schema.attrs, ...attrs },
    parseDOM: (schema.parseDOM as TagParseRule[] | undefined)?.map((rule) => ({
      ...rule,
      getAttrs: (dom: HTMLElement) => {
        const base = rule.getAttrs ? rule.getAttrs(dom) : null;
        return base === false ? false : { ...base, ...fromDataAttributes(attrs, dom) };
      },
    })),
  };
}

function addDataAttributes(spec: DOMOutputSpec, data: Record<string, string>): DOMOutputSpec {
  const [tag, attributes, ...rest] = spec as [string, Record<string, unknown>, ...unknown[]];
  return [tag, { ...attributes, ...data }, ...rest];
}

/** ノードのスキーマに、構文木から読み取って書き出しで戻す属性を足す */
function extendNode(schema: NodeSchema, attrs: NotationAttrs): NodeSchema {
  const { toDOM } = schema;
  return {
    ...schema,
    ...extendDom(schema, attrs),
    toDOM: toDOM && ((node) => addDataAttributes(toDOM(node), toDataAttributes(attrs, node.attrs))),
    parseMarkdown: {
      ...schema.parseMarkdown,
      runner: (state: ParserState, node, type) => {
        const openNode: ParserState["openNode"] = (nodeType, base) =>
          state.openNode(nodeType, { ...base, ...pick(attrs, node) });
        schema.parseMarkdown.runner(withMethods(state, { openNode }), node, type);
      },
    },
    toMarkdown: {
      ...schema.toMarkdown,
      runner: (state: SerializerState, node) => {
        const openNode: SerializerState["openNode"] = (type, value, props) =>
          state.openNode(type, value, { ...props, ...pick(attrs, node.attrs) });
        schema.toMarkdown.runner(withMethods(state, { openNode }), node);
      },
    },
  };
}

function extendMark(schema: MarkSchema, attrs: NotationAttrs): MarkSchema {
  const { toDOM } = schema;
  return {
    ...schema,
    ...extendDom(schema, attrs),
    toDOM:
      toDOM &&
      ((mark, inline) =>
        addDataAttributes(toDOM(mark, inline), toDataAttributes(attrs, mark.attrs))),
    parseMarkdown: {
      ...schema.parseMarkdown,
      runner: (state: ParserState, node, type) => {
        const openMark: ParserState["openMark"] = (markType, base) =>
          state.openMark(markType, { ...base, ...pick(attrs, node) });
        schema.parseMarkdown.runner(withMethods(state, { openMark }), node, type);
      },
    },
    toMarkdown: {
      ...schema.toMarkdown,
      runner: (state: SerializerState, mark, node) => {
        const withMark: SerializerState["withMark"] = (target, type, value, props) =>
          state.withMark(target, type, value, { ...props, ...pick(attrs, mark.attrs) });
        return schema.toMarkdown.runner(withMethods(state, { withMark }), mark, node);
      },
    },
  };
}

const MARKER = { default: null, validate: "string|null" };
const INDENT = { default: 0, validate: "number" };
const INCREMENT = { default: true, validate: "boolean" };
const PADDING = { default: 1, validate: "number" };
const FORM = { default: null, validate: "string|null" };
const PADDED = { default: true, validate: "boolean" };

/**
 * リスト・リンク・表のスキーマに、利用者が書いた記法（annotateNotation）を持たせる
 *
 * 登録済みのスキーマを更新するため、ほかの拡張（`ctx.update(schema.key, ...)`）と併用できる。
 */
export function extendSchemasWithNotation(ctx: Ctx): void {
  const extend = <Schema, Name extends string>(
    key: SliceType<(ctx: Ctx) => Schema, Name>,
    apply: (schema: Schema, attrs: NotationAttrs) => Schema,
    attrs: NotationAttrs
  ) => {
    ctx.update(key, (previous) => (inner) => apply(previous(inner), attrs));
  };
  extend(bulletListSchema.key, extendNode, { marker: MARKER, indent: INDENT });
  extend(orderedListSchema.key, extendNode, {
    marker: MARKER,
    indent: INDENT,
    increment: INCREMENT,
  });
  extend(extendListItemSchemaForTask.key, extendNode, { padding: PADDING });
  extend(linkHrefSchema.key, extendMark, { form: FORM, label: FORM, referenceType: FORM });
  extend(tableSchema.key, extendNode, { padded: PADDED });
}
