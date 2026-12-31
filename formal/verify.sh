#!/usr/bin/env bash
# QuintとAlloyのモデルを検証する。使い方は formal/README.md を参照。
#   QUINT      quint のコマンド（既定: quint）
#   ALLOY_JAR  Alloy の jar のパス
#   JOBS       同時に実行する数（既定: 4）
set -u
cd "$(dirname "$0")" || exit 1
QUINT=${QUINT:-quint}
JOBS=${JOBS:-4}
results=$(mktemp -d)

# 期待する結果 / ファイル / モジュール / 性質
#   holds: すべての状態で成り立つ   violated: 反例が見つかる（修正前の不具合か、空振りの確認）
CHECKS="
violated documentSync   documentSync_before   screenMatchesDocument
violated documentSync   documentSync_before   noEditIsLost
violated documentSync   documentSync_before   undoneStaysUndone
holds    documentSync   documentSync_after    safety
violated documentSync   documentSync_after    neverSettlesAfterCrossing
violated messageQueue   messageQueue_before   menuSaveIsComplete
violated messageQueue   messageQueue_before   saveIsNotBlocked
holds    messageQueue   messageQueue_after    safety
violated messageQueue   messageQueue_after    neverSavesDuringSlowWork
violated plantUmlServer plantUmlServer_before noOrphanProcess
violated plantUmlServer plantUmlServer_before noSelfInflictedFailure
holds    plantUmlServer plantUmlServer_after  safety
violated plantUmlServer plantUmlServer_after  neverDrawsAfterRetry
"

check() {
  local index=$1 expected=$2 file=$3 module=$4 property=$5 actual states log="$results/$1.log"
  # 同時に実行できるよう、Apalacheのサーバーのポートを分ける
  $QUINT verify --backend tlc --server-endpoint "localhost:$((18800 + index))" \
    --main "$module" --invariant "$property" "quint/$file.qnt" >"$log" 2>&1
  if grep -q '^\[ok\]' "$log"; then actual=holds
  elif grep -q '^\[violation\]' "$log"; then actual=violated
  else actual=error; fi
  states=$(grep -oE '[0-9]+ distinct states found' "$log" | tail -1)
  [ "$actual" = "$expected" ] && mark=OK || mark=NG
  printf '%s %-8s %-22s %-26s %s\n' "$mark" "$actual" "$module" "$property" "$states" | tee "$results/$index.result"
}

index=0
while read -r expected file module property; do
  [ -z "$expected" ] && continue
  index=$((index + 1))
  while [ "$(jobs -rp | wc -l)" -ge "$JOBS" ]; do wait -n; done
  check "$index" "$expected" "$file" "$module" "$property" &
done <<<"$CHECKS"
wait

check_alloy() {
  local name=$1 expected actual mark
  java -jar "$ALLOY_JAR" exec -f -o "$results/$name" "alloy/$name.als" >"$results/$name.log" 2>&1
  # 各コマンドの expect（1: 例が見つかる、0: 見つからない）と、実際の結果を順に比べる
  expected=$(grep -E '^(check|run|\} for)' "alloy/$name.als" | grep -oE 'expect [01]' | cut -d' ' -f2 | tr -d '\n')
  actual=$(grep -E '^[0-9]+\. ' "$results/$name.log" | grep -oE '(UNSAT|SAT)$' | sed 's/UNSAT/0/; s/SAT/1/' | tr -d '\n')
  [ -n "$actual" ] && [ "$actual" = "$expected" ] && mark=OK || mark=NG
  printf '%s alloy    %-22s %s\n' "$mark" "$name" "期待 $expected / 結果 $actual" | tee "$results/$name.result"
}

if [ -n "${ALLOY_JAR:-}" ]; then
  for name in headingIds displayPaths editorTabs; do check_alloy "$name" & done
  wait
else
  echo "ALLOY_JAR が未指定のため、Alloyのモデルは検証していません"
fi

echo "ログ: $results"
! grep -q '^NG' "$results"/*.result
