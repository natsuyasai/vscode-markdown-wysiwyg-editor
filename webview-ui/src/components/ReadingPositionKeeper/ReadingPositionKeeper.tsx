import { Component, type ReactNode } from "react";
import { getHeadingElements } from "../../utilities/headingElements";
import {
  captureReadingPosition,
  type ReadingLayout,
  type ReadingPosition,
} from "../../utilities/readingPosition";
import { restoreReadingPosition, type Restoring } from "../../utilities/restoreReadingPosition";

interface ReadingPositionKeeperProps {
  /** 本文が描画し直される条件（モードとテーマ）。変わる前後で読んでいる位置を保つ */
  viewKey: string;
  children: ReactNode;
}

function measure(): ReadingLayout {
  const root = document.documentElement;
  return {
    scrollTop: window.scrollY,
    headerHeight: Number.parseFloat(root.style.scrollPaddingTop) || 0,
    viewportHeight: window.innerHeight,
    scrollHeight: root.scrollHeight,
    headings: getHeadingElements(document).map((heading) => ({
      text: heading.textContent ?? "",
      top: heading.getBoundingClientRect().top + window.scrollY,
    })),
  };
}

/**
 * 表示の切り替えをまたいで、読んでいた位置を保つ。
 * 描画を差し替える前の位置が必要なため、getSnapshotBeforeUpdateを持つクラスコンポーネントにしている。
 */
export class ReadingPositionKeeper extends Component<ReadingPositionKeeperProps> {
  private restoring: (Restoring & { position: ReadingPosition }) | undefined;

  getSnapshotBeforeUpdate(prevProps: ReadingPositionKeeperProps): ReadingPosition | null {
    if (prevProps.viewKey === this.props.viewKey) {
      return null;
    }
    // 前の切り替えの復元が済んでいなければ、画面の位置ではなく、その復元先を引き継ぐ
    return this.restoring?.isPending()
      ? this.restoring.position
      : captureReadingPosition(measure());
  }

  componentDidUpdate(_props: unknown, _state: unknown, position?: ReadingPosition | null): void {
    if (!position) {
      return;
    }
    this.restoring?.cancel();
    this.restoring = {
      ...restoreReadingPosition(position, measure, (top) => window.scrollTo(0, top)),
      position,
    };
  }

  componentWillUnmount(): void {
    this.restoring?.cancel();
  }

  render(): ReactNode {
    return this.props.children;
  }
}
