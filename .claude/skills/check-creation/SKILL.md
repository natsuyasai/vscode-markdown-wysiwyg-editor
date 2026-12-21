---
description: "実装完了時の品質チェック（format, typecheck, lint, test, build）をルートとwebview-uiの両方に対して実行"
user-invocable: true
---

# 品質チェック

ルートで実行する。ルートの `format` / `lint` / `test` はwebview-uiも対象に含むが、`check-types` は含まないため個別に実行する。

```bash
pnpm run format
pnpm run check-types
pnpm -C webview-ui run check-types
pnpm run lint
pnpm test
pnpm run package
```

- エラー・警告がすべてなくなるまで修正する。修正した場合は、最後に全体を再実行する。
- `eslint-disable` や `@ts-ignore` / `@ts-expect-error` で回避しない。やむを得ない場合は、理由をコメントに書く（例: `// eslint-disable-next-line <rule> -- <理由>`）。
