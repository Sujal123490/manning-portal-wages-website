'use client';

import React, { useCallback, useEffect, useRef } from 'react';
import {
  EXCEL_TABLE_HOLD_SCROLL_PX_PER_MS,
  EXCEL_TABLE_SCROLL_STEP,
  moveExcelTableScroll,
  scrollExcelTableBy,
} from '@/lib/excel-table-scroll';

type Direction = -1 | 1;
type Props = {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  canScrollLeft: boolean;
  canScrollRight: boolean;
  hasOverflow: boolean;
};

type PointerScrollState = {
  direction: Direction;
  active: boolean;
  holding: boolean;
  holdTimer: number | null;
  frame: number | null;
  lastFrameAt: number;
};

function ScrollButton({
  direction,
  targetRef,
  disabled = false,
  className = '',
}: {
  direction: Direction;
  targetRef: Props['scrollRef'];
  disabled?: boolean;
  className?: string;
}) {
  const pointerState = useRef<PointerScrollState>({
    direction,
    active: false,
    holding: false,
    holdTimer: null,
    frame: null,
    lastFrameAt: 0,
  });
  const suppressPointerClick = useRef(false);

  const stopContinuousScroll = useCallback(() => {
    const state = pointerState.current;
    state.active = false;
    state.holding = false;
    state.lastFrameAt = 0;
    if (state.holdTimer !== null) window.clearTimeout(state.holdTimer);
    if (state.frame !== null) window.cancelAnimationFrame(state.frame);
    state.holdTimer = null;
    state.frame = null;
  }, []);

  useEffect(() => () => stopContinuousScroll(), [stopContinuousScroll]);

  const beginPointerScroll = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled || event.button !== 0) return;
    const target = targetRef.current;
    if (!target) return;

    stopContinuousScroll();
    const state = pointerState.current;
    state.direction = direction;
    state.active = true;
    state.holding = false;
    suppressPointerClick.current = false;
    event.currentTarget.setPointerCapture?.(event.pointerId);

    state.holdTimer = window.setTimeout(() => {
      if (!state.active) return;
      state.holding = true;
      const tick = (now: number) => {
        if (!state.active) return;
        const elapsed = state.lastFrameAt ? Math.min(32, now - state.lastFrameAt) : 16;
        state.lastFrameAt = now;
        const moved = moveExcelTableScroll(
          target,
          direction,
          Math.max(1, elapsed * EXCEL_TABLE_HOLD_SCROLL_PX_PER_MS),
        );
        if (!moved) {
          stopContinuousScroll();
          return;
        }
        state.frame = window.requestAnimationFrame(tick);
      };
      state.frame = window.requestAnimationFrame(tick);
    }, 190);
  };

  const finishPointerScroll = (shouldStep: boolean) => {
    const state = pointerState.current;
    if (!state.active) return;
    const wasHeld = state.holding;
    const target = targetRef.current;
    const scrollDirection = state.direction;
    stopContinuousScroll();
    suppressPointerClick.current = true;
    window.setTimeout(() => { suppressPointerClick.current = false; }, 0);
    if (shouldStep && !wasHeld) scrollExcelTableBy(target, scrollDirection, EXCEL_TABLE_SCROLL_STEP);
  };

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    // Pointer clicks are handled on pointer-up; detail=0 covers keyboard and AT activation.
    if (event.detail !== 0 || suppressPointerClick.current || disabled) return;
    scrollExcelTableBy(targetRef.current, direction, EXCEL_TABLE_SCROLL_STEP);
  };

  return (
    <button
      type="button"
      className={`wage-excel-scroll-arrow ${className}`.trim()}
      aria-label={direction === 1 ? 'Scroll table right' : 'Scroll table left'}
      title={`Scroll ${direction === 1 ? 'right' : 'left'} · hold to keep scrolling`}
      disabled={disabled}
      onPointerDown={beginPointerScroll}
      onPointerUp={() => finishPointerScroll(true)}
      onPointerCancel={() => finishPointerScroll(false)}
      onLostPointerCapture={() => finishPointerScroll(false)}
      onClick={handleClick}
    >
      <span aria-hidden="true">{direction === 1 ? '→' : '←'}</span>
    </button>
  );
}

export default function ExcelTableScrollButtons({
  scrollRef,
  canScrollLeft,
  canScrollRight,
  hasOverflow,
}: Props) {
  if (!hasOverflow) return null;

  // Keep navigation in the Excel-style toolbar only. The table itself remains
  // a normal horizontally scrollable viewport; no floating edge controls or
  // frozen Rank/Level columns are rendered.
  return (
    <div className="wage-excel-scroll-toolbar-controls" aria-label="Horizontal table navigation">
      <ScrollButton direction={-1} targetRef={scrollRef} disabled={!canScrollLeft} />
      <ScrollButton direction={1} targetRef={scrollRef} disabled={!canScrollRight} />
    </div>
  );
}
