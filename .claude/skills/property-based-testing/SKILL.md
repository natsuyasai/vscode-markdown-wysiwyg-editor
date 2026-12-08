---
description: "アプリ開発フローのフェーズ4。実装完了後、仕様が明確かつ対応コードから実装可能ならfast-checkでプロパティベーステストを作成する"
user-invocable: true
arg: "プロパティテストの対象"
---

# プロパティベーステスト（フェーズ4）

実装完了後、対象が以下の**両方**を満たす場合に限り、`fast-check` でプロパティベーステストを作成する。

- 仕様が明確である（満たすべき性質を言語化できる）
- 対応コードの内容からその性質を実装・検証可能である

満たさない場合はこのフェーズをスキップし、フェーズ5へ進む（無理に作らない）。

## 適用判断

```dot
digraph judge {
  rankdir=TB;
  "仕様が明確に言語化できる?" [shape=diamond];
  "コードからその性質を検証可能?" [shape=diamond];
  "プロパティテストを作成" [shape=box];
  "スキップしてフェーズ5へ" [shape=box];

  "仕様が明確に言語化できる?" -> "スキップしてフェーズ5へ" [label="no"];
  "仕様が明確に言語化できる?" -> "コードからその性質を検証可能?" [label="yes"];
  "コードからその性質を検証可能?" -> "スキップしてフェーズ5へ" [label="no"];
  "コードからその性質を検証可能?" -> "プロパティテストを作成" [label="yes"];
}
```

## 向いている対象（例）

- 入出力に不変条件・対称性がある関数（例: 変換と逆変換の往復で元に戻る = ラウンドトリップ）
- 入力の範囲が広く、例示ベースでは網羅しづらいロジック（パース、正規化、整形）
- 冪等性・可換性・境界条件などの性質を持つ純粋関数

## 配置・命名・実行

- 配置: 対象ソースと同じディレクトリ（コロケーション）
- 命名: `<name>.property.spec.ts`（`test:property` が `property.spec` を対象にするため必須）
- 実行:
  ```bash
  cd ./webview-ui
  pnpm run test:property
  ```

## 書き方

```typescript
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { encode, decode } from "@/utilities/example"; // 対象に置き換える

describe("example プロパティ", () => {
  it("encode→decode で元の値に戻る（ラウンドトリップ）", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        expect(decode(encode(input))).toBe(input);
      })
    );
  });
});
```

- 性質（プロパティ）を1つずつ明確に表現する
- 失敗時に最小反例が出るので、反例が出たら仕様と実装のどちらが正しいかを検討する

## 完了条件

- 対象の満たすべき性質がプロパティテストとして表現され、`pnpm run test:property` が通る
- 適用対象がない場合は、その判断を明示してスキップする

## 禁止事項

- 仕様が曖昧なまま無理にプロパティテストをでっち上げること
- 実装をそのままなぞるだけ（性質を検証していない）のテストにすること
