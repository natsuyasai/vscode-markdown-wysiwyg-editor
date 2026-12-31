/**
 * WYSIWYGエディタとテキストエディタの切り替え。
 *
 * 対応するコード: src/editor/editorCommands.ts（openWysiwygEditor、openTextEditor）、src/editor/editorTabs.ts
 *
 * VS Code の動作は次のとおりとみなす（実機ではなく、APIの説明に基づく仮定）。
 * - openWith は、グループにその種類のタブがあればそこへ移り、なければ増やす
 * - reopenActiveEditorWith は、アクティブなタブを別の種類に置き換える
 */
sig Document {}
abstract sig Kind {}
one sig Text, Wysiwyg extends Kind {}
sig Group {}
one sig Active in Group {}

/** 開いているタブ（グループ・文書・種類の組） */
abstract sig State { tabs: Group -> Document -> Kind }
one sig Before, After extends State {}

fun groupsWith[s: State, d: Document, k: Kind]: set Group { s.tabs.k.d }

/** 開く前: 同じ文書のWYSIWYGエディタは1つまで */
fact oneWysiwygAtFirst { all d: Document | lone groupsWith[Before, d, Wysiwyg] }

pred openWysiwyg[g: Group, d: Document] {
  let current = groupsWith[Before, d, Wysiwyg] {
    some current => After.tabs = Before.tabs            // すでにあるタブへ移るだけ
    else (g in groupsWith[Before, d, Text]
      => After.tabs = Before.tabs - g -> d -> Text + g -> d -> Wysiwyg   // 置き換える
      else After.tabs = Before.tabs + g -> d -> Wysiwyg)                 // 開く
  }
}

pred openText[d: Document] {
  let current = groupsWith[Before, d, Wysiwyg] {
    no current => After.tabs = Before.tabs              // 案内を出すだけ
    else After.tabs = Before.tabs - current -> d -> Wysiwyg + current -> d -> Text
  }
}

/** 同じ文書のWYSIWYGエディタが2つにならない */
assert neverTwoWysiwyg {
  all g: Group, d: Document | openWysiwyg[g, d] => all x: Document | lone groupsWith[After, x, Wysiwyg]
}
/** 切り替えた文書は、必ずどちらかのエディタで開いたままである */
assert switchingKeepsDocumentOpen {
  all d: Document | (openText[d] and some Before.tabs[Group][d]) => some After.tabs[Group][d]
}
/** ほかの文書のタブは変わらない */
assert otherTabsUntouched {
  all g: Group, d: Document, x: Document - d |
    (openWysiwyg[g, d] or openText[d]) => all h: Group | h.(Before.tabs)[x] = h.(After.tabs)[x]
}
/** テキストで開き直したら、WYSIWYGエディタは残らない */
assert openTextClosesWysiwyg {
  all d: Document | openText[d] => no groupsWith[After, d, Wysiwyg]
}

check neverTwoWysiwyg for 6 expect 0
check switchingKeepsDocumentOpen for 6 expect 0
check otherTabsUntouched for 6 expect 0
check openTextClosesWysiwyg for 6 expect 0
// 空振りの確認: 別のグループにテキストエディタがある状態で切り替わる
run {
  some disj g, h: Group, d: Document |
    h in groupsWith[Before, d, Text] and openWysiwyg[g, d] and Before.tabs != After.tabs
} for 4 expect 1
