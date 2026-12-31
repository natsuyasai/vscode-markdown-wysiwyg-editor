/**
 * 画像の「元の表記」と「表示用のURI」の対応。
 *
 * 対応するコード: src/util/imagePathConverter.ts（DisplayPathRegistry、convertPathsForDisplay、
 * restorePathsFromDisplay）
 *
 * 同じファイルを指す別の表記（a.png と ./a.png）や、文書が何度も送り直される場合にも、
 * 保存するときに元の表記へ戻せることを確かめる。
 * Markdownの構文の読み取りは扱わない（imagePathConverter.property.test.ts で確かめる）。
 */
open util/ordering[Moment] as time

sig File {}

/** 文書に書かれた宛先の表記 */
sig Notation { target: lone File }

/** 表示用のURI。variant はファイルごとの別表記 */
sig Display { shows: one File }

/** 変換した時点。文書に出てくる表記の集合と、その時点の対応表 */
sig Moment {
  written: set Notation,
  /** その時点で存在するファイル */
  existing: set File,
  registry: Notation -> Display
}

fun convertible[m: Moment]: set Notation { { n: m.written | some n.target & m.existing } }

/** register: 登録済みならそのまま。なければ、まだ使っていないURIを割り当てる */
fact registering {
  no first.registry
  all m: Moment - last | let m2 = m.next, added = convertible[m2] - m.registry.Display {
    m.registry in m2.registry
    m2.registry.Display = m.registry.Display + added
    all n: added {
      one n.(m2.registry)
      n.(m2.registry).shows = n.target
      // 登録済みのURIと、同時に登録するほかの表記のURIを避ける
      n.(m2.registry) not in (m2.registry.Display - n).(m2.registry)
    }
    m2.registry - m.registry in added -> Display
  }
}

/** 表示用のURIは、それぞれ1つの表記だけに戻る */
assert restoreIsUnambiguous {
  all m: Moment, d: Display | lone m.registry.d
}

/** 過去に送った表示用のURIがWebViewに残っていても、今の対応表で同じ表記に戻る */
assert oldDisplaysStillRestore {
  all m: Moment, later: m.nexts, n: Notation, d: Display |
    n -> d in m.registry => later.registry.d = n
}

/** 表示用のURIは、その表記が指すファイルを表示する */
assert showsTheRightFile {
  all m: Moment, n: Notation | n.(m.registry).shows in n.target
}

check restoreIsUnambiguous for 5 but 4 Moment expect 0
check oldDisplaysStillRestore for 5 but 4 Moment expect 0
check showsTheRightFile for 5 but 4 Moment expect 0
// 空振りの確認: 同じファイルを指す2つの表記が、別々のURIになる例がある
run {
  some disj a, b: Notation | a.target = b.target
    and some a.(last.registry) and some b.(last.registry)
} for 4 expect 1
