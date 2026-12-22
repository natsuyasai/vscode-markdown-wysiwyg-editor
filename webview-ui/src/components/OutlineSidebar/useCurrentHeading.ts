import { RefObject, useEffect, useState } from "react";
import type { HeadingItem } from "../../utilities/extractHeadings";
import { getHeadingElements } from "../../utilities/headingElements";
import { onNavigation } from "../../utilities/navigationEvent";

/** 見出しを通り過ぎたとみなす、固定ツールバー下端からの余裕（px） */
const PASSED_MARGIN = 8;
/** 利用者がスクロール位置を変え始めたとみなす操作 */
const USER_EVENTS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** 画面の上端を通り過ぎた最後の見出し。文書の末尾まで来たら最後の見出し */
function findCurrentIndex(headings: HTMLElement[]): number {
  const root = document.documentElement;
  if (window.scrollY > 0 && window.scrollY + window.innerHeight >= root.scrollHeight - 2) {
    return headings.length - 1;
  }
  const readLine = (Number.parseFloat(root.style.scrollPaddingTop) || 0) + PASSED_MARGIN;
  return Math.max(
    0,
    headings.findLastIndex((heading) => heading.getBoundingClientRect().top <= readLine)
  );
}

/**
 * アウトラインで強調する、現在位置の見出しの順番。
 * 項目を選んだ直後は、末尾で上端まで移動できない見出しでも、利用者が操作するまで選んだ項目にする。
 */
export function useCurrentHeading(
  sidebarRef: RefObject<HTMLElement | null>,
  headings: HeadingItem[],
  active: boolean
): { currentIndex: number; select: (index: number) => void } {
  const [scrolledIndex, setScrolledIndex] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!active) return;

    const update = () => {
      const content = sidebarRef.current?.parentElement;
      if (content) {
        setScrolledIndex(findCurrentIndex(getHeadingElements(content)));
      }
    };
    const release = (event: Event) => {
      // アウトラインの中の操作（項目を選ぶ）では解除しない
      if (!sidebarRef.current?.contains(event.target as Node)) {
        setSelectedIndex(null);
      }
    };

    update();
    const unsubscribe = onNavigation(() => setSelectedIndex(null));
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    for (const type of USER_EVENTS) {
      window.addEventListener(type, release, true);
    }
    return () => {
      unsubscribe();
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      for (const type of USER_EVENTS) {
        window.removeEventListener(type, release, true);
      }
    };
  }, [sidebarRef, headings, active]);

  return { currentIndex: selectedIndex ?? scrolledIndex, select: setSelectedIndex };
}
