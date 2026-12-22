import { FC, useEffect, useRef, useState } from "react";
import type { ThemeKind } from "../../constants/themeColors";
import type { HeadingItem } from "../../utilities/extractHeadings";
import { loadViewState, saveViewState } from "../../utilities/viewState";
import styles from "./OutlineSidebar.module.css";
import { useCurrentHeading } from "./useCurrentHeading";

interface OutlineSidebarProps {
  headings: HeadingItem[];
  onHeadingClick: (id: string) => void;
  theme: ThemeKind;
}

export const OutlineSidebar: FC<OutlineSidebarProps> = ({ headings, onHeadingClick, theme }) => {
  // モードの切り替えや再読み込みをまたいで、開閉の状態を保つ
  const [isOpen, setIsOpen] = useState(() => loadViewState().outlineOpen);
  const sidebarRef = useRef<HTMLElement>(null);
  const hamburgerRef = useRef<HTMLButtonElement>(null);

  const { currentIndex, select } = useCurrentHeading(sidebarRef, headings, isOpen);

  useEffect(() => {
    saveViewState({ outlineOpen: isOpen });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (e: KeyboardEvent) => {
      // エディタのメニューや日本語入力がEscを使った場合は、閉じない
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
      setIsOpen(false);
      hamburgerRef.current?.focus();
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        sidebarRef.current &&
        !sidebarRef.current.contains(target) &&
        hamburgerRef.current &&
        !hamburgerRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  const handleToggle = () => {
    setIsOpen((prev) => !prev);
  };

  const handleClick = (index: number, id: string) => {
    select(index);
    onHeadingClick(id);
  };

  return (
    <>
      <button
        ref={hamburgerRef}
        type="button"
        className={`${styles.hamburger} ${isOpen ? styles.hamburgerOpen : ""}`}
        onClick={handleToggle}
        aria-label={isOpen ? "アウトラインを閉じる" : "アウトラインを開く"}
        aria-expanded={isOpen}
      >
        <span data-theme={theme} className={styles.hamburgerLine} />
        <span data-theme={theme} className={styles.hamburgerLine} />
        <span data-theme={theme} className={styles.hamburgerLine} />
      </button>
      <nav
        ref={sidebarRef}
        className={`${styles.sidebar} ${isOpen ? styles.sidebarOpen : ""}`}
        data-theme={theme}
        aria-label="アウトライン"
        // 閉じている間は、画面外の項目にフォーカスを移せないようにする
        inert={!isOpen}
      >
        <div className={styles.header}>
          <h2 className={styles.title}>アウトライン</h2>
        </div>
        {headings.length === 0 && <p className={styles.empty}>見出しがありません</p>}
        <ul className={styles.list}>
          {headings.map((heading, index) => (
            <li key={heading.id} className={styles.item}>
              {/* リンク（a要素）にすると本文のリンク操作の対象になり、移動できないためボタンにする */}
              <button
                type="button"
                className={styles.link}
                style={{ paddingLeft: `${(heading.level - 1) * 12 + 8}px` }}
                data-heading-id={heading.id}
                aria-current={index === currentIndex ? "location" : undefined}
                onClick={() => handleClick(index, heading.id)}
              >
                {heading.text}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
};
