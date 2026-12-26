import test from 'node:test';
import assert from 'node:assert/strict';
import { compareMasterControlVersionCells } from '../apps/api/src/cba/master-control-version-comparison.util.ts';

const cell = (overrides = {}) => ({
  key: 'default',
  rankLevelId: 'rl-1',
  rankName: 'MASTER',
  rankCode: 'MSTR',
  rankSortOrder: 1,
  level: 'LVL 1',
  displayOrder: 1,
  nationalityId: 'nat-1',
  nationality: 'China',
  nationalitySortOrder: 1,
  component: 'Base Total',
  value: 100,
  currency: 'USD',
  ...overrides,
});

test('comparison excludes empty cells on both sides and only counts real wage changes', () => {
  const before = new Map([
    ['unchanged', cell({ key: 'unchanged', value: '100.00' })],
    ['changed', cell({ key: 'changed', value: '200.00' })],
    ['empty', cell({ key: 'empty', value: null })],
    ['removed-value', cell({ key: 'removed-value', nationalityId: 'nat-2', value: 55 })],
  ]);
  const after = new Map([
    ['unchanged', cell({ key: 'unchanged', value: 100 })],
    ['changed', cell({ key: 'changed', value: '225.50' })],
    ['empty', cell({ key: 'empty', value: null })],
    ['added-value', cell({ key: 'added-value', nationalityId: 'nat-3', value: 0 })],
    ['removed-value', cell({ key: 'removed-value', nationalityId: 'nat-2', value: null })],
  ]);

  const changes = compareMasterControlVersionCells(before, after);
  assert.equal(changes.some((row) => row.key === 'empty'), false, 'NULL → NULL must not be shown');
  assert.equal(changes.length, 4, 'numeric values and populated/unpopulated transitions remain comparable');
  assert.equal(changes.find((row) => row.key === 'changed')?.changeType, 'increase');
  assert.equal(changes.find((row) => row.key === 'changed')?.changeAmount, 25.5);
  assert.equal(changes.find((row) => row.key === 'added-value')?.changeType, 'added');
  assert.equal(changes.find((row) => row.key === 'added-value')?.changeAmount, 0);
  assert.equal(changes.find((row) => row.key === 'removed-value')?.changeType, 'removed');
});

test('comparison order matches Master Control rank sort order, level display order and nationality sort order', () => {
  const rows = [
    cell({ key: 'rank-z-level-2', rankName: 'Z MASTER', rankSortOrder: 1, level: 'LVL 2', displayOrder: 2, nationality: 'India', nationalitySortOrder: 2 }),
    cell({ key: 'rank-a-level-1', rankName: 'A CHIEF ENGINEER', rankSortOrder: 2, level: 'LVL 1', displayOrder: 1, nationality: 'China', nationalitySortOrder: 1 }),
    cell({ key: 'rank-z-level-1-india', rankName: 'Z MASTER', rankSortOrder: 1, level: 'LVL 1', displayOrder: 1, nationality: 'India', nationalitySortOrder: 2 }),
    cell({ key: 'rank-z-level-1-china', rankName: 'Z MASTER', rankSortOrder: 1, level: 'LVL 1', nationality: 'China', nationalitySortOrder: 1 }),
  ];
  const before = new Map(rows.map((row) => [row.key, row]));
  const after = new Map(rows.map((row) => [row.key, { ...row }]));
  const ordered = compareMasterControlVersionCells(before, after);
  assert.deepEqual(ordered.map((row) => row.key), [
    'rank-z-level-1-china',
    'rank-z-level-1-india',
    'rank-z-level-2',
    'rank-a-level-1',
  ]);
});

test('standard BASE (TOTAL) appears before nationality Base Total in the same Rank + Level', () => {
  const standard = cell({ key: 'standard', nationalityId: null, nationality: 'Standard', nationalitySortOrder: -1, component: 'BASE (TOTAL)', value: 250 });
  const nationality = cell({ key: 'nationality', nationalityId: 'nat-1', nationality: 'China', nationalitySortOrder: 1, component: 'Base Total', value: 300 });
  const result = compareMasterControlVersionCells(new Map([[nationality.key, nationality], [standard.key, standard]]), new Map([[nationality.key, nationality], [standard.key, standard]]));
  assert.deepEqual(result.map((row) => row.key), ['standard', 'nationality']);
});

import fs from 'node:fs';
import path from 'node:path';
const repositoryRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

test('API comparison loads Master Control sort keys and uses the pure comparison helper', () => {
  const service = fs.readFileSync(path.join(repositoryRoot, 'apps/api/src/cba/cba.service.ts'), 'utf8');
  const methodStart = service.indexOf('async getMasterControlVersionComparison');
  const methodEnd = service.indexOf('async deleteMasterControlVersion', methodStart);
  const method = service.slice(methodStart, methodEnd);
  assert.match(service, /import \{ compareMasterControlVersionCells \} from '\.\/master-control-version-comparison\.util'/);
  assert.match(method, /rankSortOrder: ranks\.sortOrder/);
  assert.match(method, /nationalitySortOrder: wageNationalities\.sortOrder/);
  assert.match(method, /orderBy\(asc\(ranks\.sortOrder\), asc\(rankLevels\.displayOrder\), asc\(wageNationalities\.sortOrder\)\)/);
  assert.match(method, /compareMasterControlVersionCells\(beforeCells, afterCells\)/);
});
