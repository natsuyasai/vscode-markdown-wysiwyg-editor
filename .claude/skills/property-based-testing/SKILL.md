---
description: "ラウンドトリップ・冪等性・不変条件など、満たすべき性質を言語化できるロジック（パース、正規化、変換、マージ等）にfast-checkのプロパティベーステストを作成する"
user-invocable: true
arg: "プロパティテストの対象"
---

# プロパティベーステスト

- 満たすべき性質を言語化でき、コードから検証できる場合だけ作る。当てはまらなければ、その判断を伝えてスキップする。
- 実装をなぞるのではなく、性質を検証する。
- 対象ソースと同じディレクトリに `<name>.property.spec.ts(x)` として置く。`test:property` が `property.spec` でファイルを絞り込むため、この命名は必須。
- `webview-ui` で `pnpm run test:property` を実行する。
- 反例が出たら、仕様と実装のどちらが正しいかを判断してから直す。
- 参考: `webview-ui/src/utilities/threeWayMerge.property.spec.ts`
