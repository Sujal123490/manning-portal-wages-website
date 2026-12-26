import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shouldIncludeCbaVersionDifference } from '../apps/api/src/cba/cba-version-diff.util.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const service = read('apps/api/src/cba/cba.service.ts');
const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
const manifests = ['package.json', 'apps/api/package.json', 'apps/web/package.json'];

test('real saved Base Total changes remain in version comparison', () => {
  assert.equal(shouldIncludeCbaVersionDifference(
    { componentCode: 'BASE_TOTAL', snapshotRowExists: true, value: '7500.00' },
    { componentCode: 'BASE_TOTAL', snapshotRowExists: true, value: '7600.00' },
  ), true);
});

test('legacy missing Base Total snapshot rows are not reported as mass removals or additions', () => {
  assert.equal(shouldIncludeCbaVersionDifference(
    { componentCode: 'BASE_TOTAL', snapshotRowExists: true, value: '7500.00' },
    { componentCode: 'BASE_TOTAL', snapshotRowExists: false, value: null },
  ), false);
  assert.equal(shouldIncludeCbaVersionDifference(
    { componentCode: 'SUPPLEMENTARY_ALLOWANCE', snapshotRowExists: false, value: null },
    { componentCode: 'SUPPLEMENTARY_ALLOWANCE', snapshotRowExists: true, value: '1200.00' },
  ), false);
});

test('genuine nationality-scope additions and removals remain comparable', () => {
  assert.equal(shouldIncludeCbaVersionDifference(
    null,
    { componentCode: 'BASE_TOTAL', snapshotRowExists: true, value: '7500.00' },
  ), true);
  assert.equal(shouldIncludeCbaVersionDifference(
    { componentCode: 'BASE_TOTAL', snapshotRowExists: true, value: '7500.00' },
    null,
  ), true);
});

test('ordinary fixed wage component additions and removals remain visible', () => {
  assert.equal(shouldIncludeCbaVersionDifference(
    { componentCode: 'BASIC_WAGE' }, null,
  ), true);
  assert.equal(shouldIncludeCbaVersionDifference(
    null, { componentCode: 'FIXED_OVERTIME' },
  ), true);
});

test('snapshot loaders create linked-nationality placeholders for legacy versions', () => {
  assert.match(service, /Create explicit placeholders for every linked nationality\/Rank-Level/);
  assert.match(service, /Backfill comparison-only placeholders for linked nationalities/);
  assert.match(service, /for \(const legacy of legacyRows as any\[\]\)/);
  assert.match(service, /for \(const legacy of \(legacyRowsByVersion\.get\(versionId\) \|\| \[\]\) as any\[\]\)/);
  assert.match(service, /snapshotRowExists: false/);
  assert.match(service, /shouldIncludeCbaVersionDifference\(beforeRow, afterRow\)/);
});

test('version comparison still defaults to changed values only and exports the same filtered result', () => {
  assert.match(workspace, /const \[changedValuesOnly, setChangedValuesOnly\] = useState\(true\)/);
  assert.match(service, /filterCbaVersionComparisonRows/);
  assert.match(service, /filters\.changedValuesOnly === false \|\| item\.changed/);
});

test('release manifests align at v0.7.9.79', () => {
  for (const file of manifests) assert.equal(JSON.parse(read(file)).version, '0.7.9.79');
});
