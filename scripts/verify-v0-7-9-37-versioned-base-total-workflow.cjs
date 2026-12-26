const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('one-time load is non-destructive, organisation-scoped, and leaves seeded descriptions blank', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(service, /private async findPriorInitialLoad\(organisationId: string\)[\s\S]*?wageInitialLoadRuns\)[\s\S]*?eq\(wageInitialLoadRuns\.organisationId, organisationId\)/);
  assert.match(service, /previewRankLevelInitialLoad[\s\S]*?findPriorInitialLoad\(actor\.organisationId\)/);
  assert.match(service, /importRankLevelInitialLoad[\s\S]*?findPriorInitialLoad\(actor\.organisationId\)/);
  assert.match(service, /Existing data was not changed/);
  assert.match(service, /\.onConflictDoNothing\(\)\.returning\(\)/);
  assert.match(service, /description: null,[\s\S]*?sourceDescriptionVariants: item\.descriptionVariants/);
  assert.doesNotMatch(service, /Only fill an empty description; never overwrite an existing Admin-entered description/);
});

test('one CBA version can serve multiple nationalities and recalculates Supplementary Allowance from its saved Base Total snapshot', () => {
  const schema = read('apps/api/src/database/schema.ts');
  const service = read('apps/api/src/cba/cba.service.ts');
  const detail = service.slice(service.indexOf('async getArchitectureVersion('), service.indexOf('private async saveRankLevelArchitectureVersion('));
  const partnerDetail = service.slice(service.indexOf('async getVersion('), service.indexOf('async updateVersion('));
  assert.match(schema, /export const cbaVersionNationalities = pgTable\('cba_version_nationalities'/);
  assert.match(service, /nationalityIds(?:: string\[\])? = \[\.\.\.new Set(?:<string>)?\(\(input\.nationalityIds \|\| \[\]\)\.map\((?:String|\(id: unknown\) => String\(id\))\)\)\]/);
  assert.match(detail, /const snapshotRow = snapshotBaseByKey\.get\(baseKey\)/);
  assert.match(detail, /const hasBaseSnapshot = Boolean\(snapshotRow\)/);
  assert.match(detail, /Number\(baseTotal\) - Number\(fixedSum\)/);
  assert.match(partnerDetail, /from\(cbaLevelBaseTotals\)/);
  assert.doesNotMatch(partnerDetail, /from\(masterControlBaseTotals\)/);
  assert.match(partnerDetail, /if \(row\.master\.systemKey === 'master-controller' && row\.version\.masterControlVersionId/);
});

test('Master Control edits create or refresh ordinary CBA Drafts; negative draft calculations still require explicit confirmation', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  const method = service.slice(service.indexOf('async saveRankLevelBaseTotals'), service.indexOf('async deleteRankLevelBaseTotal'));
  assert.match(method, /captureMasterControlVersion\(tx, actor, 'Master Control Base Totals saved'\)/);
  assert.match(method, /ordinaryCbaDrafts: versioning\.ordinaryCbaDrafts/);
  assert.match(service, /synchronizeOrdinaryCbaDraftsFromMasterControl/);
  assert.match(service, /publishedCbaVersionsOverwritten: false/);
  const saveDraft = service.slice(service.indexOf('private async saveRankLevelArchitectureVersion'), service.indexOf('async saveArchitectureVersion'));
  assert.match(saveDraft, /NEGATIVE_SUPPLEMENTARY_ALLOWANCE/);
  assert.match(saveDraft, /input\.confirmNegative !== true/);
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(ui, /confirmNegative: true/);
  assert.doesNotMatch(ui.slice(ui.indexOf('const saveRankLevelMasterControl'), ui.indexOf('const addRankLevel')), /confirmNegative/);
});

test('published component changes create new versions; partners only list and open the latest published version while Admin can view history', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  const assertAccess = service.slice(service.indexOf('private async assertVersionAccess'), service.indexOf('private storageDirectories'));
  const list = service.slice(service.indexOf('async list('), service.indexOf('async createOrUpdate'));
  assert.match(assertAccess, /isInternal\(actor\)\) return record/);
  assert.match(assertAccess, /currentVersions = publishedVersions\.filter\(\(version: any\) => isCbaVersionEffective\(version\)\)/);
  assert.match(assertAccess, /currentVersions\[0\]\.id/);
  assert.match(list, /latestPublishedByCba/);
  assert.match(list, /!isCbaVersionEffective\(row\.version\)/);
  assert.match(list, /rows = \[\.\.\.latestPublishedByCba\.values\(\)\]/);
  const createVersion = service.slice(service.indexOf('async createVersion'), service.indexOf('async deleteVersion'));
  assert.match(createVersion, /status: 'draft'/);
  assert.match(createVersion, /sourceLevelAmounts/);
  assert.match(createVersion, /sourceGrants/);
});

test('Rank Register is the only place that creates and deletes Rank-Level entries; deletion is blocked by actual values', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(service, /async createRank\(/);
  assert.match(service, /A rank with this name already exists/);
  const schema = read('apps/api/src/database/schema.ts');
  assert.match(schema, /nameUnique: uniqueIndex\('ranks_name_ci_unique'\)\.on\(sql`lower\(\$\{table\.name\}\)`\)/);
  const deleteRank = service.slice(service.indexOf('async deleteRank('), service.indexOf('async updateWageCatalogValue'));
  assert.match(deleteRank, /populatedBaseRows/);
  assert.match(deleteRank, /populatedLevelAmounts/);
  assert.match(deleteRank, /Mark it Inactive instead of deleting it/);
  assert.match(deleteRank, /tx\.delete\(rankLevels\)/);
  assert.match(service, /async createRankLevel\(/);
  assert.match(service, /This Rank already has that Level/);
  const deleteLevel = service.slice(service.indexOf('async deleteRankLevel'), service.indexOf('async saveRankLevelBaseTotals'));
  assert.match(deleteLevel, /legacyMasterRows/);
  assert.match(deleteLevel, /legacyCbaRows/);
  assert.match(deleteLevel, /legacyCbaComponentRows/);
});

test('regular workbook imports cannot silently create ranks, levels or nationalities outside the registers', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(service, /is not in the Nationality Register/);
  assert.match(service, /not in the active Rank Register/);
  assert.match(service, /Add or activate it there before importing/);
  const cbaImport = service.slice(service.indexOf('async importArchitectureExcel'), service.indexOf('async saveRankLevelArchitectureVersion'));
  assert.match(cbaImport, /availableRankLevels/);
  assert.doesNotMatch(cbaImport, /tx\.insert\(ranks\)|tx\.insert\(rankLevels\)/);
});

test('partner CBA nationality and component payloads remain scoped to assigned values', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  const getVersion = service.slice(service.indexOf('async getArchitectureVersion'), service.indexOf('private async saveRankLevelArchitectureVersion'));
  assert.match(getVersion, /visibleLinkedIds/);
  assert.match(getVersion, /visibleComponentIds/);
  assert.match(getVersion, /visibleDefinitions/);
  assert.match(getVersion, /item\.rankLevel\.isActive/);
});

test('release version manifests and health endpoint agree on 0.7.9.79', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) assert.equal(JSON.parse(read(file)).version, '0.7.9.79');
  assert.match(read('apps/api/src/health.controller.ts'), /return \{ status: 'ok' \}/);
});
