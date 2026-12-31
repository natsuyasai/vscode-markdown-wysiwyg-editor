# QuintとAlloyのモデル

順番や組み合わせによってだけ起きる不具合を見つけるための、設計のモデルです。
通常の `pnpm test` とCIには含めていません。対応する動作を変えるときに、モデルも直して検証します。

```mermaid
flowchart LR
  subgraph WebView
    E[編集画面]
    H[アウトライン<br>見出しのID]
  end
  subgraph 拡張機能
    Q[メッセージ列]
    S[文書への反映と保存]
    P[PlantUMLサーバー]
    T[エディタの切り替え]
    I[画像のパス]
  end
  D[(文書)]
  X[ほかのエディタ<br>整形・Git・AI]
  E -- update / save --> Q --> S --> D
  X --> D
  D -- 更新 --> E
  Q --> P
```

| モデル | 確かめること | v0.1.10 の結果 | 修正後 |
| --- | --- | --- | --- |
| `quint/documentSync.qnt` | 編集と外部の変更が行き違っても、どちらも失われず、画面と文書が一致する | 反例あり | 成り立つ |
| `quint/messageQueue.qnt` | 保存に直前の編集が入り、時間のかかる処理を待たない | 反例あり | 成り立つ |
| `quint/plantUmlServer.qnt` | ウィンドウを閉じた後にJavaが残らず、自分で止めたせいで描画が失敗しない | 反例あり | 成り立つ |
| `alloy/headingIds.als` | 見出しのIDが重ならず、重複のなかった文書のリンクは変わらない | 反例あり | 成り立つ |
| `alloy/displayPaths.als` | 画像の表示用のURIが、必ず元の表記に戻る | 成り立つ | 変更なし |
| `alloy/editorTabs.als` | 切り替えで、同じ文書のWYSIWYGエディタが2つにならず、ほかのタブを変えない | 成り立つ | 変更なし |

Quintのモデルは、定数（`MERGE_STALE` など）で修正前と修正後の動作を切り替えます。
`…_before` のモジュールは、見つかった不具合の反例を再現するために残しています。

## 検証のしかた

[Quint](https://quint-lang.org/)（0.35.1で確認）、[Alloy](https://alloytools.org/)（6.2.0で確認）、Java 17以降が必要です。

```bash
npm install -g @informalsystems/quint@0.35.1
ALLOY_JAR=/path/to/org.alloytools.alloy.dist.jar ./formal/verify.sh
```

反例の手順は、個別に実行すると表示されます。

```bash
quint verify --backend tlc --main documentSync_before --invariant noEditIsLost formal/quint/documentSync.qnt
```

## 範囲と限界

- Quintのモデルは、TLCで、次の上限の中のすべての状態を調べます（でたらめに試すシミュレーションではありません）。上限を超える場合の証明ではありません。
  - 同期: 編集3回、外部の変更2回、元に戻す1回、WebViewからの送信5回
  - メッセージの順番: 編集3回、時間のかかる処理2回、保存3回
  - PlantUML: 同時に3件の描画、設定の変更2回、終了1回
- Alloyのモデルは、各ファイルの `for` に書いた個数までのすべての組み合わせを調べます（見出しは6個まで）。
- 同期のモデルは、変更どうしが別の箇所にあるとみなします。同じ箇所の競合は `mergeExternalChange` のテストで確かめます。
- VS Codeの動作（届く順番、古い版への編集を拒否すること、タブの置き換え）は仮定です。実機では確かめていません。
- モデルとコードのずれは、`webview-ui/src/hooks/useMarkdownSync.crossing.property.spec.ts` が、実際の同期フックに同じ操作をでたらめな順で行って確かめます。
