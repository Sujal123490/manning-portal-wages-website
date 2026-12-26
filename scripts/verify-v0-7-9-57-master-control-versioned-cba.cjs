const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const service = read('apps/api/src/cba/cba.service.ts');
const schema = read('apps/api/src/database/schema.ts');
const controller = read('apps/api/src/cba/cba.controller.ts');
const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
const migration = read('apps/api/drizzle/0016_master_control_versioning_and_controller_cba.sql');
const journal = read('apps/api/drizzle/meta/_journal.json');

test('Master Control version tables and immutable snapshot constraints exist', () => {
  assert.match(schema, /export const masterControlVersions = pgTable\('master_control_versions'/);
  assert.match(schema, /export const masterControlVersionBaseTotals = pgTable\('master_control_version_base_totals'/);
  assert.match(schema, /masterControlVersionUnique: uniqueIndex\('cba_versions_master_control_version_unique'\)/);
  assert.match(schema, /masterControlVersionId: uuid\('master_control_version_id'\).*masterControlVersions/);
});

test('migration creates snapshot tables and backfills baseline Master Control values', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS master_control_versions/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS master_control_version_base_totals/);
  assert.match(migration, /ON DELETE RESTRICT/);
  assert.match(migration, /Baseline snapshot created during Master Control versioning rollout/);
  assert.match(migration, /FROM master_control_versions v\s+CROSS JOIN master_control_base_totals mc/);
  assert.match(journal, /0016_master_control_versioning_and_controller_cba/);
});

test('every Master Control snapshot is compared and created under an advisory transaction lock', () => {
  assert.match(service, /captureMasterControlVersion\(tx: any, actor: AuthenticatedUser, reason: string, force = false\)/);
  assert.match(service, /pg_advisory_xact_lock\(731240019\)/);
  assert.match(service, /masterControlVersionBaseTotals\.masterControlVersionId, latest\.id/);
  assert.match(service, /versionNumber: latest \? Number\(latest\.versionNumber\) \+ 1 : 1/);
  assert.match(service, /await tx\.insert\(masterControlVersionBaseTotals\)\.values\(batch\)/);
});

test('one system-managed Master Controller CBA is generated per Master Control version', () => {
  assert.match(service, /systemKey: 'master-controller'/);
  assert.match(service, /title: 'Master Controller CBA'/);
  assert.match(service, /where\(eq\(cbaVersions\.masterControlVersionId, masterControlVersion\.id\)\)/);
  assert.match(service, /status: 'published'/);
  assert.match(service, /masterControlVersionId: masterControlVersion\.id/);
  assert.match(service, /supplementaryVisible = record\.master\.systemKey !== 'master-controller'/);
});

test('Master Controller CBA includes active nationalities and the matching Base Total snapshot', () => {
  assert.match(service, /from\(wageNationalities\)[\s\S]{0,200}where\(eq\(wageNationalities\.isActive, true\)\)/);
  assert.match(service, /from\(masterControlVersionBaseTotals\)[\s\S]{0,160}where\(eq\(masterControlVersionBaseTotals\.masterControlVersionId, masterControlVersion\.id\)\)/);
  assert.match(service, /baseTotal: item\.baseTotal, currency: item\.currency \|\| 'USD'/);
});

test('partner access is carried forward with the same nationality and component restrictions', () => {
  assert.match(service, /const previousGrants = await tx\.select\(\)\.from\(cbaVersionAccess\)/);
  assert.match(service, /nationalityIds: grant\.nationalityIds \?\? null/);
  assert.match(service, /componentIds: grant\.componentIds \?\? null/);
  assert.match(service, /No partner is granted new[\s\S]{0,45}access automatically/);
});

test('Master Control edit, import and nationality lifecycle paths create versions', () => {
  assert.match(service, /Master Control Base Totals saved/);
  assert.match(service, /Master Control Base Total deleted/);
  assert.match(service, /Master Control Base Totals imported from Excel/);
  assert.match(service, /Master Control populated by the one-time initial load/);
  assert.match(service, /Nationality register changed:/);
  assert.match(service, /Nationality \$\{isActive \? 'activated' : 'deactivated'\}:/);
});

test('API exposes Admin-only Master Control history, snapshot preview and explicit sync endpoints', () => {
  assert.match(controller, /@Get\('architecture\/master-control\/versions'\)/);
  assert.match(controller, /@Get\('architecture\/master-control\/versions\/:versionId'\)/);
  assert.match(controller, /@Post\('architecture\/master-control\/controller-cba\/sync'\)/);
});

test('system-managed Master Controller CBA cannot be edited, reopened, versioned or deleted as a regular CBA', () => {
  assert.match(service, /Master Controller CBA is read-only/);
  assert.match(service, /Master Controller CBA versions are created automatically/);
  assert.match(service, /Master Controller CBA is immutable/);
  assert.match(service, /The Master Controller CBA is system-managed and cannot be deleted/);
});

test('Master Control descriptions are read-only and displayed from Rank Register', () => {
  const saveStart = workspace.indexOf('const saveRankLevelMasterControl');
  const saveEnd = workspace.indexOf('const addRankLevel', saveStart);
  const saveFn = workspace.slice(saveStart, saveEnd);
  assert.doesNotMatch(saveFn, /descriptionChanges/);
  assert.doesNotMatch(saveFn, /architecture\/rank-levels/);
  assert.match(workspace, /wage-master-description-readonly/);
  assert.match(workspace, /title="Managed in Rank Register"/); // Keep the read-only source hint on cells; the redundant heading subtitle is intentionally removed.
});

test('Admin can preview Master Control history and saved immutable snapshots', () => {
  assert.match(workspace, /openMasterControlHistory/);
  assert.match(workspace, /previewMasterControlVersion/);
  assert.match(workspace, /master-control\/versions/);
  assert.match(workspace, /masterControlHistorySnapshot\.rows/);
  assert.match(workspace, /id=\"master-history-title\">Master Control version history/);
  assert.match(workspace, />Preview<\/button>/);
});

test('CBA Register presents one current Master Controller CBA and provides a Partner Access shortcut', () => {
  assert.match(workspace, /latestMasterControllerCbaVersionId/);
  assert.match(workspace, /Manage Partner Access/);
  assert.match(workspace, /System-managed · Base Totals only/);
});

test('Master Controller CBA editor hides regular CBA details/components and keeps Partner Access save', () => {
  assert.match(workspace, /!viewDetail\.isMasterControllerCba && <>/);
  assert.match(workspace, /Partner Access/);
  assert.match(workspace, /onClick=\{saveAccess\}/);
  assert.match(workspace, /Every Master Control update creates a new version automatically/);
});

test('deleting rank/rank-level records is blocked when immutable Master Control history references them', () => {
  assert.match(service, /masterHistoryRows/);
  assert.match(service, /masterControlVersionBaseTotals\.rankLevelId/);
  assert.match(service, /historical Master Control\/CBA wage records/);
});
