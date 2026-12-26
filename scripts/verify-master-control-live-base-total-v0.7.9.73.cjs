const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const api = read('apps/api/src/cba/cba.service.ts');
const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');

const detailStart = api.indexOf('async getArchitectureVersion(');
const detailEnd = api.indexOf('\n  private async saveRankLevelArchitectureVersion(', detailStart + 10);
const detail = api.slice(detailStart, detailEnd > detailStart ? detailEnd : undefined);
const wageStart = api.indexOf('private async getRankLevelWageScale(');
const wageEnd = api.indexOf('\n  async getArchitectureWageScale(', wageStart + 10);
const wage = api.slice(wageStart, wageEnd > wageStart ? wageEnd : undefined);
const syncStart = api.indexOf('private async synchronizeOrdinaryCbaDraftsFromMasterControl(');
const syncEnd = api.indexOf('\n  private async captureMasterControlVersion(', syncStart + 10);
const sync = api.slice(syncStart, syncEnd);
const captureStart = api.indexOf('private async captureMasterControlVersion(');
const captureEnd = api.indexOf('\n  private async ensureMasterControllerCbaVersion(', captureStart + 10);
const capture = api.slice(captureStart, captureEnd);

 test('Master Control changes create or refresh Drafts for linked ordinary CBAs', () => {
  assert.match(capture, /changedBaseNationalityIds/);
  assert.match(capture, /synchronizeOrdinaryCbaDraftsFromMasterControl\(/);
  assert.match(sync, /if \(master\.systemKey === 'master-controller'\) continue/);
  assert.match(sync, /where\(eq\(cbaMaster\.organisationId, actor\.organisationId\)\)/);
  assert.match(sync, /const openDraft = versions\.find\(\(item: any\) => item\.status === 'draft'\)/);
  assert.match(sync, /if \(!targetVersion\)/);
  assert.match(sync, /status: 'draft'/);
  assert.match(sync, /cbaVersionNationalities/);
  assert.match(sync, /cbaLevelBaseTotals/);
  assert.match(sync, /cbaLevelComponentAmounts/);
  assert.match(sync, /cbaVersionAccess/);
  assert.match(sync, /fixed wage components were retained/i);
});

test('new automatic Drafts copy prior content and grants while refreshing only affected nationality snapshots', () => {
  assert.match(sync, /sourceBaseRows/);
  assert.match(sync, /sourceDefinitions/);
  assert.match(sync, /copiedLevelAmounts/);
  assert.match(sync, /componentIds: Array\.isArray\(grant\.componentIds\)/);
  assert.match(sync, /inArray\(cbaLevelBaseTotals\.nationalityId, affectedIds\)/);
  assert.match(sync, /currentRowsByNationality/);
  assert.doesNotMatch(sync, /update\(cbaLevelComponentAmounts\)/);
});

test('ordinary CBA detail and schedule views use immutable version Base Total snapshots', () => {
  assert.match(detail, /from\(cbaLevelBaseTotals\)/);
  assert.doesNotMatch(detail, /from\(masterControlBaseTotals\)/);
  assert.match(detail, /const snapshotRow = snapshotBaseByKey\.get\(baseKey\)/);
  assert.match(detail, /const hasBaseSnapshot = Boolean\(snapshotRow\)/);
  assert.match(wage, /const hasVersionSnapshot = baseMap\.has\(baseKey\)/);
  assert.match(wage, /const hasEffectiveBase = associated \? hasVersionSnapshot : usesMasterControlReference/);
  assert.match(wage, /const rawBase = associated \? baseMap\.get\(baseKey\)/);
});

test('Admin-only unlinked Master Control reference remains available without replacing linked CBA snapshots', () => {
  assert.match(wage, /isInternal\(actor\) && !isMasterControllerCba && !associated && hasLiveMasterControlValue/);
  assert.match(wage, /Master Control reference · not linked to this CBA/);
  assert.match(wage, /const liveCandidateBaseRows = isInternal\(actor\) && !isMasterControllerCba/);
  assert.match(wage, /permittedIds = Array\.isArray\(grant\.nationalityIds\)/);
});

test('CBA version comparison captures Base Total, Supplementary Allowance and each fixed wage component', () => {
  const snapshotStart = api.indexOf('private async loadCbaVersionComparisonSnapshot(');
  const snapshotEnd = api.indexOf('private compareCbaSnapshotCells(', snapshotStart + 10);
  const snapshot = api.slice(snapshotStart, snapshotEnd);
  assert.match(snapshot, /componentCode: 'BASE_TOTAL', component: 'Base Total'/);
  assert.match(snapshot, /componentCode: 'SUPPLEMENTARY_ALLOWANCE', component: 'Supplementary Allowance'/);
  assert.match(snapshot, /componentCode: String\(definition\.code\)/);
  assert.match(api.slice(snapshotEnd, api.indexOf('async getCbaVersionComparison(', snapshotEnd)), /changeType = 'increase'/);
  assert.match(api.slice(snapshotEnd, api.indexOf('async getCbaVersionComparison(', snapshotEnd)), /changeType = 'decrease'/);
});

test('Master Control save reports generated Draft versions and preserves Master Controller snapshot handling', () => {
  const saveStart = api.indexOf('async saveRankLevelBaseTotals(');
  const saveEnd = api.indexOf('\n  async deleteRankLevelBaseTotal(', saveStart + 10);
  const save = api.slice(saveStart, saveEnd);
  assert.match(save, /ordinaryCbaDraftsCreated/);
  assert.match(save, /ordinaryCbaDraftsRefreshed/);
  assert.match(save, /ordinaryCbaDrafts: versioning\.ordinaryCbaDrafts/);
  assert.match(save, /captureMasterControlVersion\(tx, actor, 'Master Control Base Totals saved'\)/);
  assert.doesNotMatch(save, /update\(cbaLevelComponentAmounts\)|delete\(cbaLevelComponentAmounts\)/);
});

test('Master Control UI explains CBA Draft versioning, immutable published versions and automatic Supplementary Allowance recalculation', () => {
  assert.match(ui, /Saving a changed nationality Base Total creates a new Draft in each linked ordinary CBA/);
  assert.match(ui, /Published versions remain unchanged/);
  assert.match(ui, /recalculates Supplementary Allowance/);
});

test('Saving Master Control keeps the system-managed Master Controller CBA selection aligned', () => {
  assert.match(ui, /selectedVersion\?\.isMasterControllerCba && result\.masterControllerCba\?\.id/);
  assert.match(ui, /setSelectedVersionId\(String\(result\.masterControllerCba\.id\)\)/);
});
