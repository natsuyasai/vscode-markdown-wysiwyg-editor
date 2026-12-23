/** 選択画面を開いた場所（画面上の座標） */
export interface AnchorRect {
  left: number;
  top: number;
  bottom: number;
}

interface Dimensions {
  width: number;
  height: number;
}

const GAP = 4;
const VIEWPORT_MARGIN = 8;

/** 選択画面を、開いた場所のすぐ下に置く。下に入らなければ上に置き、どちらでも画面からはみ出さないようにする */
export function placePicker(
  anchor: AnchorRect,
  picker: Dimensions,
  viewport: Dimensions
): { left: number; top: number } {
  const maxLeft = viewport.width - picker.width - VIEWPORT_MARGIN;
  const maxTop = viewport.height - picker.height - VIEWPORT_MARGIN;
  const below = anchor.bottom + GAP;
  const above = anchor.top - GAP - picker.height;
  const top = below > maxTop && above >= VIEWPORT_MARGIN ? above : below;
  return {
    left: Math.max(VIEWPORT_MARGIN, Math.min(anchor.left, maxLeft)),
    top: Math.max(VIEWPORT_MARGIN, Math.min(top, maxTop)),
  };
}
