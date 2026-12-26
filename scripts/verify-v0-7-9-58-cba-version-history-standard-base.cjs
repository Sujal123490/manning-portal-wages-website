const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const service = read('apps/api/src/cba/cba.service.ts');
const controller = read('apps/api/src/cba/cba.controller.ts');
const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
const css = read('apps/web/src/app/globals.css');
const schema = read('apps/api/src/database/schema.ts');
const migration = read('apps/api/drizzle/0017_cba_version_history_and_standard_base_total.sql');
const journal = read('apps/api/drizzle/meta/_journal.json');

test('version history is available for each CBA and returns lifecycle metadata', () => {
  assert.match(service, /async listCbaVersionHistory\(cbaId: string, actor: AuthenticatedUser\)/);
  assert.match(service, /createdByName:/);
  assert.match(service, /submittedByName:/);
  assert.match(service, /approvedByName:/);
  assert.match(service, /publishedByName:/);
  assert.match(service, /changeSummary/);
  assert.match(service, /changes in \$\{changedLevelCount\} levels/);
  assert.match(controller, /architecture\/cbas\/:cbaId\/version-history/);
});

test('version comparison uses stable Rank-Level, component and nationality identities', () => {
  assert.match(service, /loadCbaVersionComparisonSnapshot\(versionId: string\)/);
  assert.match(service, /level:\$\{level\.id\}\|component:\$\{String\(definition\.code\)\.toUpperCase\(\)\}/);
  assert.match(service, /nationality:\$\{nationalityId\}\|component:BASE_TOTAL/);
  assert.match(service, /component:BASE_TOTAL_STANDARD/);
  assert.match(service, /Choose two versions from the same CBA/);
  assert.match(service, /Changes from \$\{versionName\(fromVersion\)\} to \$\{versionName\(toSnapshot\.record\.version\)\}/);
});

test('standard BASE TOTAL is saved and snapshotted with each Master Control version', () => {
  assert.match(schema, /export const masterControlStandardBaseTotals = pgTable\('master_control_standard_base_totals'/);
  assert.match(schema, /export const masterControlVersionStandardBaseTotals = pgTable\('master_control_version_standard_base_totals'/);
  assert.match(service, /currentStandardRows/);
  assert.match(service, /masterControlVersionStandardBaseTotals\)\.values\(batch\)/);
  assert.match(service, /standardBaseRows/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS master_control_standard_base_totals/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS master_control_version_standard_base_totals/);
  assert.match(journal, /0017_cba_version_history_and_standard_base_total/);
});

test('Master Controller CBA comparison includes the standard Base Total as a non-nationality row', () => {
  assert.match(service, /record\.version\.masterControlVersionId[\s\S]{0,180}masterControlVersionStandardBaseTotals/);
  assert.match(service, /componentCode: 'BASE_TOTAL_STANDARD', component: 'BASE \(TOTAL\)'/);
  assert.match(service, /changedById: record\.version\.createdBy \|\| record\.version\.lastEditedBy/);
});

test('wage changes preserve actor and timestamp metadata, including removals', () => {
  assert.match(schema, /updatedBy: uuid\('updated_by'\).*users\.id/);
  assert.match(service, /updatedBy: actorId \|\| null/);
  assert.match(service, /updatedBy: actor\.id, updatedAt: new Date\(\)/);
  assert.match(service, /cba\.rank_level_schedule_saved/);
  assert.match(service, /changeAudit\?\.actorUserId/);
  assert.match(service, /changeAudit\?\.createdAt/);
});

test('comparison has change types and computes amount and percentage', () => {
  assert.match(service, /'added'/);
  assert.match(service, /'removed'/);
  assert.match(service, /'incomplete'/);
  assert.match(service, /'increase'/);
  assert.match(service, /'decrease'/);
  assert.match(service, /percent = Number\(\(\(amount \/ Math\.abs\(beforeNumber\)\) \* 100\)\.toFixed\(2\)\)/);
});

test('Admin can compare any two versions and version one is initial with no change rows', () => {
  assert.match(controller, /architecture\/version-comparison/);
  assert.match(service, /initialVersion: !fromVersion && Number\(toSnapshot\.record\.version\.versionNumber\) === 1/);
  assert.match(workspace, /Compare any two versions|Compare versions/);
  assert.match(workspace, /From version/);
  assert.match(workspace, /To version/);
  assert.match(workspace, /Initial version/);
  assert.match(workspace, /cbaVersionComparison\?\.initialVersion \?/);
});

test('UI groups by Rank and Level and provides all filters with changed-only enabled by default', () => {
  assert.match(workspace, /const \[changedValuesOnly, setChangedValuesOnly\] = useState\(true\)/);
  assert.match(workspace, /comparisonFilters\.rank/);
  assert.match(workspace, /comparisonFilters\.level/);
  assert.match(workspace, /comparisonFilters\.component/);
  assert.match(workspace, /comparisonFilters\.nationality/);
  assert.match(workspace, /wage-change-group-heading/);
  assert.match(workspace, /collapsedChangeGroups/);
  assert.match(workspace, /Changed values only/);
});

test('increase, decrease, Added, Removed and Incomplete have explicit text tags', () => {
  for (const label of ['Added', 'Removed', 'Incomplete', 'Increase', 'Decrease']) assert.ok(workspace.includes(label));
  for (const tag of ['increase', 'decrease', 'added', 'removed', 'incomplete']) assert.match(css, new RegExp(`\\.wage-diff-tag\\.${tag}`));
});

test('CSV and PDF exports use the selected comparison filters', () => {
  assert.match(controller, /version-comparison\.csv/);
  assert.match(controller, /version-comparison\.pdf/);
  assert.match(controller, /@Query\('changedValuesOnly'\)/);
  assert.match(service, /filterCbaVersionComparisonRows/);
  assert.match(service, /pdfSafeText\(value\)/);
  assert.match(service, /pages\.forEach\(\(targetPage, index\) => drawFooter/);
  assert.match(workspace, /changedValuesOnly: String\(changedValuesOnly\)/);
  assert.match(workspace, /params\.set\('nationality', comparisonFilters\.nationality\)/);
});

test('Master Control keeps BASE (TOTAL) always visible before nationality columns', () => {
  assert.match(workspace, /id: 'standard-base-total', label: 'BASE \(TOTAL\)'[\s\S]{0,80}alwaysVisible: true/);
  assert.match(workspace, /index === 3 \? 'BASE \(TOTAL\)'/);
  assert.match(workspace, /masterVisibleNationalities\[index - 4\]\?\.label/);
});

test('Description remains a shared Rank Register field and is not edited in Master Control', () => {
  assert.match(workspace, /wage-rank-level-description/);
  assert.match(workspace, /saveRankLevelDescription/);
  assert.match(workspace, /wage-master-description-readonly/);
  assert.match(workspace, /title="Managed in Rank Register"/);
  assert.match(workspace, /Edit descriptions only in Rank Register/);
});

test('version history tables and comparison filters are responsive and legible', () => {
  assert.match(css, /\.wage-cba-version-history-table/);
  assert.match(css, /\.wage-version-diff-table/);
  assert.match(css, /\.wage-version-compare-selectors/);
  assert.match(css, /\.wage-version-diff-filters/);
  assert.match(css, /@media \(max-width: 760px\)/);
});
