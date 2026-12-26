import test from 'node:test';
import assert from 'node:assert/strict';
import { rankIndependentLevelKey, rankIndependentLevelLabel } from '../apps/api/src/cba/rank-level-label.util.ts';

test('rank prefix is removed from historical combined Master Level labels', () => {
  assert.equal(rankIndependentLevelLabel('Master', 'MASTER', 'MASTER · LVL 1'), 'LVL 1');
  assert.equal(rankIndependentLevelLabel('Master', 'MASTER', 'Master - Level 2'), 'LVL 2');
});

test('rank code prefixes are removed when the level label was imported with a code', () => {
  assert.equal(rankIndependentLevelLabel('Chief Engineer', 'CHIEF_ENG', 'CHIEF_ENG / LVL 3'), 'LVL 3');
});

test('standalone levels stay standalone and single-entry rows get a stable label', () => {
  assert.equal(rankIndependentLevelLabel('Master', 'MASTER', 'LVL 4'), 'LVL 4');
  assert.equal(rankIndependentLevelLabel('Master', 'MASTER', null, true), 'Single entry');
});

test('level filter keys are stable and independent of the rank prefix', () => {
  const masterLevel = rankIndependentLevelKey(rankIndependentLevelLabel('Master', 'MASTER', 'MASTER · LVL 1'));
  const chiefLevel = rankIndependentLevelKey(rankIndependentLevelLabel('Chief Engineer', 'CHIEF', 'CHIEF · LVL 1'));
  assert.equal(masterLevel, 'lvl_1');
  assert.equal(chiefLevel, masterLevel);
});
