export type HorizontalScrollTarget = {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
  scrollBy?: (options: { left: number; behavior?: ScrollBehavior }) => void;
};

export type HorizontalScrollState = {
  hasOverflow: boolean;
  canScrollLeft: boolean;
  canScrollRight: boolean;
  maxScrollLeft: number;
};

export const EXCEL_TABLE_SCROLL_STEP = 420;
export const EXCEL_TABLE_HOLD_SCROLL_PX_PER_MS = 0.9;

export function getHorizontalScrollState(
  target: HorizontalScrollTarget | null | undefined,
  tolerance = 2,
): HorizontalScrollState {
  if (!target) {
    return { hasOverflow: false, canScrollLeft: false, canScrollRight: false, maxScrollLeft: 0 };
  }

  const maxScrollLeft = Math.max(0, target.scrollWidth - target.clientWidth);
  const scrollLeft = Math.max(0, Math.min(maxScrollLeft, target.scrollLeft));
  const hasOverflow = maxScrollLeft > tolerance;

  return {
    hasOverflow,
    canScrollLeft: hasOverflow && scrollLeft > tolerance,
    canScrollRight: hasOverflow && maxScrollLeft - scrollLeft > tolerance,
    maxScrollLeft,
  };
}

export function scrollExcelTableBy(
  target: HorizontalScrollTarget | null | undefined,
  direction: -1 | 1,
  distance = EXCEL_TABLE_SCROLL_STEP,
): boolean {
  if (!target) return false;
  const state = getHorizontalScrollState(target);
  const next = Math.max(0, Math.min(state.maxScrollLeft, target.scrollLeft + direction * distance));
  const delta = next - target.scrollLeft;
  if (Math.abs(delta) < 1) return false;

  if (typeof target.scrollBy === 'function') {
    target.scrollBy({ left: delta, behavior: 'smooth' });
  } else {
    target.scrollLeft = next;
  }
  return true;
}

export function moveExcelTableScroll(
  target: HorizontalScrollTarget | null | undefined,
  direction: -1 | 1,
  distance: number,
): boolean {
  if (!target || !Number.isFinite(distance) || distance <= 0) return false;
  const state = getHorizontalScrollState(target);
  const next = Math.max(0, Math.min(state.maxScrollLeft, target.scrollLeft + direction * distance));
  if (Math.abs(next - target.scrollLeft) < 0.5) return false;
  target.scrollLeft = next;
  return true;
}

export function scrollExcelTableWithShiftWheel(
  target: HorizontalScrollTarget | null | undefined,
  event: { shiftKey: boolean; deltaX: number; deltaY: number; preventDefault: () => void },
): boolean {
  if (!target || !event.shiftKey) return false;
  const delta = event.deltaY || event.deltaX;
  if (!delta) return false;
  event.preventDefault();
  if (typeof target.scrollBy === 'function') {
    target.scrollBy({ left: delta, behavior: 'auto' });
  } else {
    moveExcelTableScroll(target, delta > 0 ? 1 : -1, Math.abs(delta));
  }
  return true;
}
