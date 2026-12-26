const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const service = read('apps/api/src/cba/cba.service.ts');
const schema = read('apps/api/src/database/schema.ts');
const migration = read('apps/api/drizzle/0013_versioned_base_totals_and_single_draft.sql');
const cbaWorkspace = read('apps/web/src/components/CbaWorkspace.tsx');
const wageWorkspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');

function section(source, start, end) {
  const startAt = source.indexOf(start);
  assert.notEqual(startAt, -1, `Missing source section: ${start}`);
  const endAt = source.indexOf(end, startAt + start.length);
  assert.notEqual(endAt, -1, `Missing section terminator: ${end}`);
  return source.slice(startAt, endAt);
}

test('web wage metadata declares the period used by the export mapper', () => {
  assert.match(cbaWorkspace, /type WageMetadata = \{[^}]*period\?: string \| null/);
  assert.match(cbaWorkspace, /metadata\?\.period/);
});

test('Base Total input rejects exponent strings and precision beyond cents', () => {
  const match = service.match(/const decimalPattern = allowNegative \? (\/[^;\n]+\/) : (\/[^;\n]+\/);/);
  assert.ok(match, 'checkedMoney must validate decimal text with an explicit decimal pattern');
  const positivePattern = match[2].slice(1, match[2].lastIndexOf('/'));
  const flags = match[2].slice(match[2].lastIndexOf('/') + 1);
  const decimal = new RegExp(positivePattern, flags);
  assert.equal(decimal.test('9400.005'), false);
  assert.equal(decimal.test('1e3'), false);
  assert.equal(decimal.test('9400.00'), true);
  assert.equal(decimal.test('0'), true);
  assert.match(service, /checkedMoney\(raw, `Base Total for/);
});

test('Base Totals are stored per CBA version and migration backfills existing agreements', () => {
  assert.match(schema, /export const cbaLevelBaseTotals = pgTable\('cba_level_base_totals'/);
  assert.match(schema, /cbaVersionId: uuid\('cba_version_id'\)\.notNull\(\)\.references\(\(\) => cbaVersions\.id/);
  assert.match(service, /private async snapshotMasterControlBaseTotals\(/);
  assert.match(service, /this\.snapshotMasterControlBaseTotals\(tx, created\.id/);
  assert.match(migration, /INSERT INTO cba_level_base_totals[\s\S]*FROM cba_version_nationalities vn[\s\S]*INNER JOIN master_control_base_totals mc/);
  const architectureDetails = section(service, 'async getArchitectureVersion(', 'private async saveRankLevelArchitectureVersion(');
  const wageScale = section(service, 'private async getRankLevelWageScale(', 'async getArchitectureWageScale(');
  assert.match(architectureDetails, /from\(cbaLevelBaseTotals\)/);
  assert.match(wageScale, /from\(cbaLevelBaseTotals\)/);
  assert.doesNotMatch(architectureDetails, /from\(masterControlBaseTotals\)/);
  assert.match(wageScale, /masterControlBaseMap/);
  assert.match(wageScale, /usesMasterControlReference = isInternal\(actor\)/);
  assert.match(service, /publishedCbaVersionsOverwritten: false/);
  assert.match(service, /synchronizeOrdinaryCbaDraftsFromMasterControl/);
});

test('Master Control snapshots remain immutable and ordinary CBA versions use saved Base Total snapshots', () => {
  assert.match(wageWorkspace, /Saving a changed nationality Base Total creates a new Draft in each linked ordinary CBA/);
  assert.match(wageWorkspace, /Every Master Control change also creates an immutable Master Control snapshot and a matching published Master Controller CBA version/);
  assert.match(wageWorkspace, /Automatically published from Master Control v/);
  assert.match(wageWorkspace, /this version’s saved Base Total and calculated Supplementary Allowance/);
});

test('partner architecture feed ignores future and expired versions before selecting the latest one', () => {
  assert.match(service, /function cbaBusinessDate\(\)[\s\S]*Asia\/Kolkata/);
  assert.match(service, /function isCbaVersionEffective\([\s\S]*effectiveFrom[\s\S]*effectiveTo/);
  const architecture = section(service, 'async listWageArchitecture(', 'async saveMasterControl(');
  assert.match(architecture, /row\.version\.status !== 'published' \|\| !isCbaVersionEffective\(row\.version\)/);
  assert.match(service, /effectiveTo: cbaVersions\.effectiveTo/);
  assert.match(service, /if \(!grant \|\| record\.version\.status !== 'published' \|\| !isCbaVersionEffective\(record\.version\)\)/);
});

test('database and API enforce one open Draft per CBA', () => {
  assert.match(schema, /oneOpenDraftPerCba:[\s\S]*uniqueIndex\('cba_versions_one_open_draft_per_cba_unique'\)[\s\S]*where\(sql`\$\{table\.status\} = 'draft'`\)/);
  assert.match(migration, /ROW_NUMBER\(\) OVER \([\s\S]*PARTITION BY cba_id[\s\S]*status = 'draft'/);
  assert.match(migration, /SET status = 'archived'/);
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS cba_versions_one_open_draft_per_cba_unique[\s\S]*WHERE status = 'draft'/);
  const createVersion = section(service, 'async createVersion(', 'async submitForReview(');
  assert.match(createVersion, /FOR UPDATE/);
  assert.match(createVersion, /openDraft/);
  assert.match(createVersion, /already an open Draft/);
});

test('partner CBA detail and comparison suppress empty Rank-Level rows', () => {
  const details = section(service, 'async getArchitectureVersion(', 'private async saveRankLevelArchitectureVersion(');
  const scale = section(service, 'private async getRankLevelWageScale(', 'async getArchitectureWageScale(');
  assert.match(details, /populatedRankLevelIds/);
  assert.match(details, /const visibleDefinitions = visibleComponentIds \? definitions\.filter/);
  assert.match(details, /isInternal\(actor\) \|\| populatedRankLevelIds\.has/);
  assert.match(scale, /configuredPartnerLevelIds/);
  assert.match(scale, /\(isInternal\(actor\) && !isMasterControllerCba\) \|\| configuredPartnerLevelIds\.has/);
  assert.doesNotMatch(details, /populatedBaseRankLevelIds/);
});

test('blank nationality placeholders and default zero adjustments do not prevent deletion', () => {
  const deletion = section(service, 'async deleteWageCatalogValue(', 'private loadMuiTwoTierSample(');
  assert.match(deletion, /isNotNull\(masterControlBaseTotals\.baseTotal\)/);
  assert.match(deletion, /isNotNull\(cbaLevelBaseTotals\.baseTotal\)/);
  assert.match(deletion, /Number\(item\.adjustment\) !== 0 \|\| item\.isAvailable === false/);
  assert.match(deletion, /isNull\(masterControlBaseTotals\.baseTotal\)/);
  assert.match(deletion, /isNull\(cbaLevelBaseTotals\.baseTotal\)/);
  assert.match(deletion, /delete\(masterControlNationalityAdjustments\)/);
});

test('new release manifests, health endpoint and migration journal are aligned', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(file)).version, '0.7.9.79');
  }
  assert.match(read('apps/api/src/health.controller.ts'), /return \{ status: 'ok' \}/);
  const journal = JSON.parse(read('apps/api/drizzle/meta/_journal.json'));
  assert.ok(journal.entries.some((entry) => entry.tag === '0013_versioned_base_totals_and_single_draft'));
});
