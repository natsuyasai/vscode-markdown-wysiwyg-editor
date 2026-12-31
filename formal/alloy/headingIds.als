/**
 * 見出しのID（アウトライン、閲覧モード、エクスポート、別の文書からの #見出し リンク）。
 *
 * 対応するコード:
 * - src/export/headingIds.ts（エクスポートと、テキストエディタでの移動先）
 * - webview-ui/src/utilities/extractHeadings.ts（アウトラインと閲覧モード）
 * - webview-ui/src/utilities/findAnchorTarget.ts（編集モードでの移動先）
 *
 * 見出しのテキストから作った文字列（base）が前の見出しと同じなら、"-1"、"-2" … を付ける。
 * 「A 1」のように、連番を付けた文字列と同じになる見出しがありうる。
 */
open util/ordering[Heading] as position

sig Slug {
  /** 連番を付けた文字列。suffixed[1] が "…-1" */
  suffixed: Int -> lone Slug
}

fact slugs {
  // 連番は1から始まる
  all slug: Slug | slug.suffixed.Slug in { n: Int | n >= 1 }
  // 文字列と連番の組が違えば、できる文字列も違う
  all disj a, b: Slug, m, n: Int | no a.suffixed[m] & b.suffixed[n]
  all a: Slug, disj m, n: Int | no a.suffixed[m] & a.suffixed[n]
  // 連番を付けると長くなるため、元の文字列には戻らない
  no slug: Slug | slug in slug.^{ a, b: Slug | b in a.suffixed[Int] }
}

sig Heading {
  base: one Slug,
  /** v0.1.10 の規則で決めたID */
  oldId: lone Slug,
  /** 修正後の規則で決めたID */
  newId: lone Slug
}

fun earlier[h: Heading]: set Heading { h.prevs }
fun sameBefore[h: Heading]: Int { #{ e: earlier[h] | e.base = h.base } }

/** v0.1.10: 同じ base の、前にある見出しの数を連番にする */
fact assignBefore {
  all h: Heading |
    let count = sameBefore[h] |
      h.oldId = (count = 0 => h.base else h.base.suffixed[count])
}

/** 修正後: まだ使っていない、最も小さい連番にする */
fact assignAfter {
  all h: Heading |
    let used = earlier[h].newId |
      h.base not in used
        => h.newId = h.base
        else some n: Int {
          n >= 1
          h.newId = h.base.suffixed[n]
          h.newId not in used
          all m: Int | (m >= 1 and m < n) => (some h.base.suffixed[m] and h.base.suffixed[m] in used)
        }
}

/** 扱う範囲の見出しすべてに、IDを付けられる例だけを調べる */
pred complete { all h: Heading | one h.oldId and one h.newId }

assert uniqueBefore { complete => all disj a, b: Heading | a.oldId != b.oldId }
assert uniqueAfter { complete => all disj a, b: Heading | a.newId != b.newId }
/** 重複のなかった文書では、これまでのリンクが変わらない */
assert existingLinksKept {
  (complete and all disj a, b: Heading | a.oldId != b.oldId)
    => all h: Heading | h.newId = h.oldId
}

// 反例が見つかる: 「A」「A」「A 1」
check uniqueBefore for 4 Heading, 6 Slug, 4 Int expect 1
check uniqueAfter for 6 Heading, 7 Slug, 4 Int expect 0
check existingLinksKept for 6 Heading, 7 Slug, 4 Int expect 0
// 空振りの確認: 連番の付いた例が作れる
run { complete and some disj a, b, c: Heading | a.base = b.base and c.base = b.newId } for 4 Heading, 6 Slug, 4 Int expect 1
