import test from 'node:test';
import assert from 'node:assert/strict';
import { isCalendarDate } from '../apps/api/src/common/calendar-date.util.ts';

test('accepts valid month-end dates and leap years', () => {
  for (const value of ['2026-02-28', '2024-02-29', '2000-02-29', '1900-02-28', '2026-12-31', '0001-01-01', '9999-12-31']) {
    assert.equal(isCalendarDate(value), true, `${value} should be accepted`);
  }
});

test('rejects impossible dates and invalid calendar components', () => {
  for (const value of ['2026-02-30', '2025-02-29', '1900-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '2026-01-00', '0000-01-01', '2026-2-01', '2026-01-1', '2026/01/01', '', null, undefined, 20260101]) {
    assert.equal(isCalendarDate(value), false, `${String(value)} should be rejected`);
  }
});
