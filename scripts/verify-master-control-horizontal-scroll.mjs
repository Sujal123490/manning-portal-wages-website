import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  EXCEL_TABLE_SCROLL_STEP,
  getHorizontalScrollState,
  getScrollViewportMaxHeight,
  moveExcelTableScroll,
  scrollExcelTableBy,
  scrollExcelTableWithShiftWheel,
} from '../apps/web/src/lib/excel-table-scroll.ts';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

function fakeScrollTarget({ scrollLeft = 0, scrollWidth = 2200, clientWidth = 700 } = {}) {
  return {
    scrollLeft,
    scrollWidth,
    clientWidth,
    scrollCalls: [],
    scrollBy(options) {
      this.scrollCalls.push(options);
      this.scrollLeft = Math.max(0, Math.min(this.scrollWidth - this.clientWidth, this.scrollLeft + options.left));
    },
  };
}

test('should size the scroll viewport to the remaining visible window height', () => {
  assert.equal(getScrollViewportMaxHeight(900, 580), 304);
  assert.equal(getScrollViewportMaxHeight(900, 80), 648);
  assert.equal(getScrollViewportMaxHeight(700, 650), 160);
});

test('should show the right arrow when hidden columns remain beyond the viewport', () => {
  const state = getHorizontalScrollState(fakeScrollTarget());
  assert.equal(state.hasOverflow, true);
  assert.equal(state.canScrollLeft, false);
  assert.equal(state.canScrollRight, true);
});

test('should disable the left toolbar arrow at the initial scroll position', () => {
  const state = getHorizontalScrollState(fakeScrollTarget({ scrollLeft: 0 }));
  assert.equal(state.canScrollLeft, false);
});

test('should enable both directions after moving into the table', () => {
  const state = getHorizontalScrollState(fakeScrollTarget({ scrollLeft: 480 }));
  assert.equal(state.canScrollLeft, true);
  assert.equal(state.canScrollRight, true);
});

test('should disable the right toolbar arrow at the far right boundary', () => {
  const target = fakeScrollTarget({ scrollLeft: 1500, scrollWidth: 2200, clientWidth: 700 });
  const state = getHorizontalScrollState(target);
  assert.equal(state.canScrollLeft, true);
  assert.equal(state.canScrollRight, false);
});

test('should report no overflow when all visible columns fit', () => {
  const state = getHorizontalScrollState(fakeScrollTarget({ scrollWidth: 680, clientWidth: 700 }));
  assert.equal(state.hasOverflow, false);
  assert.equal(state.canScrollLeft, false);
  assert.equal(state.canScrollRight, false);
});

test('should move one click by approximately two columns with smooth scrolling', () => {
  const target = fakeScrollTarget();
  assert.equal(scrollExcelTableBy(target, 1), true);
  assert.equal(target.scrollBy.length, 1);
  assert.equal(target.scrollCalls[0].left, EXCEL_TABLE_SCROLL_STEP);
  assert.equal(target.scrollCalls[0].behavior, 'smooth');
  assert.equal(target.scrollLeft, 420);
});

test('should scroll left by the same single-click increment', () => {
  const target = fakeScrollTarget({ scrollLeft: 900 });
  assert.equal(scrollExcelTableBy(target, -1), true);
  assert.equal(target.scrollLeft, 480);
});

test('should clamp single-click movement at either scroll boundary', () => {
  const start = fakeScrollTarget({ scrollLeft: 0 });
  assert.equal(scrollExcelTableBy(start, -1), false);
  const end = fakeScrollTarget({ scrollLeft: 1500, scrollWidth: 2200, clientWidth: 700 });
  assert.equal(scrollExcelTableBy(end, 1), false);
  assert.equal(end.scrollLeft, 1500);
});

test('should continuously advance while a scroll arrow is held and stop at the edge', () => {
  const target = fakeScrollTarget({ scrollLeft: 500 });
  assert.equal(moveExcelTableScroll(target, 1, 16 * 0.9), true);
  assert.equal(target.scrollLeft, 514.4);
  assert.equal(moveExcelTableScroll(target, 1, 10000), true);
  assert.equal(target.scrollLeft, 1500);
  assert.equal(moveExcelTableScroll(target, 1, 16), false);
});

test('should convert Shift+mouse-wheel vertical delta into horizontal movement', () => {
  const target = fakeScrollTarget();
  let prevented = false;
  const handled = scrollExcelTableWithShiftWheel(target, {
    shiftKey: true, deltaX: 0, deltaY: 160, preventDefault: () => { prevented = true; },
  });
  assert.equal(handled, true);
  assert.equal(prevented, true);
  assert.equal(target.scrollLeft, 160);
  assert.equal(target.scrollCalls[0].behavior, 'auto');
});

test('should leave ordinary mouse-wheel scrolling untouched', () => {
  const target = fakeScrollTarget();
  let prevented = false;
  const handled = scrollExcelTableWithShiftWheel(target, {
    shiftKey: false, deltaX: 0, deltaY: 160, preventDefault: () => { prevented = true; },
  });
  assert.equal(handled, false);
  assert.equal(prevented, false);
  assert.equal(target.scrollLeft, 0);
});

test('should recalculate scroll availability after column visibility or width changes', () => {
  const target = fakeScrollTarget({ scrollWidth: 2500, clientWidth: 800 });
  assert.equal(getHorizontalScrollState(target).canScrollRight, true);
  target.scrollWidth = 760;
  target.scrollLeft = 0;
  assert.equal(getHorizontalScrollState(target).hasOverflow, false);
  target.scrollWidth = 1600;
  assert.equal(getHorizontalScrollState(target).canScrollRight, true);
  target.scrollLeft = 800;
  assert.equal(getHorizontalScrollState(target).canScrollRight, false);
});

test('should observe viewport, table size and column definitions after toggle or resize', async () => {
  const source = await read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(source, /new ResizeObserver\(refresh\)/);
  assert.match(source, /getScrollViewportMaxHeight\(window\.innerHeight, top\)/);
  assert.match(source, /window\.addEventListener\('resize', handleWindowResize\)/);
  assert.match(source, /resizeObserver\?\.observe\(viewport\)/);
  assert.match(source, /resizeObserver\?\.observe\(table\)/);
  assert.match(source, /new MutationObserver\(refresh\)/);
  assert.match(source, /columnGroup\) columnObserver\?\.observe/);
  assert.match(source, /excelColumnPreferences\['master-control'\]/);
});

test('should render accessible toolbar arrows only and keep click/hold handlers', async () => {
  const source = await read('apps/web/src/components/ExcelTableScrollButtons.tsx');
  assert.match(source, /aria-label=\{direction === 1 \? 'Scroll table right' : 'Scroll table left'\}/);
  assert.match(source, /onPointerDown=\{beginPointerScroll\}/);
  assert.match(source, /onPointerUp=\{\(\) => finishPointerScroll\(true\)\}/);
  assert.match(source, /requestAnimationFrame\(tick\)/);
  assert.match(source, /disabled=\{disabled\}/);
  assert.match(source, /wage-excel-scroll-toolbar-controls/);
  assert.doesNotMatch(source, /is-floating|left-edge|right-edge/);
});

test('should keep the Columns manager, resize handles, row handles and editable wage inputs', async () => {
  const source = await read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(source, /renderExcelColumnManager\('master-control', masterExcelColumns\)/);
  assert.match(source, /renderExcelResizeHandle\('master-control', column\)/);
  assert.match(source, /renderExcelRowResizeHandle\('master-control', row\.id\)/);
  assert.match(source, /className="wage-currency-input"/);
  assert.match(source, /scrollExcelTableWithShiftWheel\(viewport, event\)/);
  assert.match(source, /addEventListener\('wheel', handleShiftWheel, \{ passive: false \}\)/);
  assert.equal((source.match(/<ExcelTableScrollButtons/g) || []).length, 1);
  assert.doesNotMatch(source, /layout=\"left-edge\"|layout=\"right-edge\"/);
});

test('should keep horizontal scrolling while Rank and Level columns remain unfrozen and single-line', async () => {
  const css = await read('apps/web/src/app/globals.css');
  assert.match(css, /\.wage-master-ranklevel-wrap \.wage-master-excel-grid thead th[\s\S]*?position: sticky !important;[\s\S]*?top: 0;/);
  assert.match(css, /\.wage-master-ranklevel-wrap \.wage-master-excel-grid tbody td\.wage-master-rank-cell[\s\S]*?position: relative !important;[\s\S]*?left: auto !important;[\s\S]*?box-shadow: none !important;/);
  assert.match(css, /\.wage-master-ranklevel-wrap \.wage-master-excel-grid th:nth-child\(-n\+2\)[\s\S]*?white-space: nowrap !important;[\s\S]*?overflow-wrap: normal !important;/);
  assert.match(css, /\.wage-master-scroll-shell[\s\S]*?display: block;/);
  assert.match(css, /max-height: min\(72vh, calc\(100dvh - 600px\)\)/);
});
