const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const service = read('apps/api/src/cba/cba.service.ts');
const cbaUi = read('apps/web/src/components/WageArchitectureWorkspace.tsx');

const start = service.indexOf('async getVersion(');
const end = service.indexOf('\n  async updateVersion(', start + 10);
const getVersion = service.slice(start, end > start ? end : undefined);
const syncStart = service.indexOf('private async synchronizeOrdinaryCbaDraftsFromMasterControl(');
const syncEnd = service.indexOf('\n  private async captureMasterControlVersion(', syncStart + 10);
const sync = service.slice(syncStart, syncEnd);

test('ordinary CBA detail uses the selected version snapshot, not the latest Master Control value', () => {
  assert.match(getVersion, /from\(cbaLevelBaseTotals\)/);
  assert.doesNotMatch(getVersion, /from\(masterControlBaseTotals\)/);
  assert.doesNotMatch(getVersion, /effectiveBaseNationalityIds/);
});

test('system-managed Master Controller CBA retains its exact immutable Master Control version snapshot', () => {
  assert.match(getVersion, /row\.master\.systemKey === 'master-controller' && row\.version\.masterControlVersionId/);
  assert.match(getVersion, /historicalBaseRows/);
  assert.match(getVersion, /masterControlVersionBaseTotals/);
});

test('Master Control sync creates a new Draft or refreshes the existing open Draft for linked nationalities', () => {
  assert.match(sync, /const openDraft = versions\.find\(\(item: any\) => item\.status === 'draft'\)/);
  assert.match(sync, /if \(!targetVersion\)/);
  assert.match(sync, /status: 'draft'/);
  assert.match(sync, /affectedIds = linkedIds\.filter/);
  assert.match(sync, /review, submit, approve and publish this Draft/i);
});

test('automatic Draft synchronisation retains fixed component snapshots and partner grants', () => {
  assert.match(sync, /cbaLevelComponentAmounts/);
  assert.match(sync, /cbaVersionAccess/);
  assert.match(sync, /componentIds: Array\.isArray\(grant\.componentIds\)/);
  assert.match(sync, /fixed wage components were retained/i);
  assert.doesNotMatch(sync, /update\(cbaLevelComponentAmounts\)/);
});

test('CBA detail UI explains version snapshots and the review/publish lifecycle', () => {
  assert.match(cbaUi, /This CBA version uses its own immutable Base Total snapshot/);
  assert.match(cbaUi, /The Draft must pass review and publication before partners see the update/);
});
