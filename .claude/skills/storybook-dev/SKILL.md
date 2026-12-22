---
description: "webview-uiのReactコンポーネントを新規作成・変更するときの、Storybook MCPの確認手順とコンポーネント・Storyの規約"
user-invocable: true
arg: "開発対象のコンポーネント名や機能の説明"
---

# Storybook駆動UI開発

1. Storybook MCP（`webview-ui/.mcp.json` の `storybook-mcp`、Storybook起動中のみ有効）が使えれば、その指示に従う。使えなければ以下の規約で進める。
2. Storyを先に書くか更新し、それを満たすようにコンポーネントを実装する。
3. `webview-ui` で `pnpm run test:story` を実行する。

## コンポーネントの構成

`webview-ui/src/components/<Name>/` に、本体の `<Name>.tsx`、`<Name>.module.scss`、`<Name>.stories.tsx`、公開する値と型を再エクスポートする `index.ts` を置く。Storyで検証しにくいロジックがあれば `<Name>.spec.tsx` も作る。構成は `EditorToolbar` を参考にする。

## Storyの規約

- 操作や状態変化があるStoryには、play functionで検証を書く。
- テーマで見た目が変わるコンポーネントには、Light/Dark両方のStoryを用意する。テーマは `data-theme` で切り替える。

  ```tsx
  decorators: [
    (Story) => (
      <div data-theme="dark" style={{ backgroundColor: "#1e1e1e" }}>
        <Story />
      </div>
    ),
  ],
  ```

- 参考: `webview-ui/src/components/EditorToolbar/EditorToolbar.stories.tsx`（play function・テーマ）、`webview-ui/src/App.*.stories.tsx`（画面結合）
