const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('Master Control preview and import use the guarded initial-load ledger query', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(service, /private async findPriorInitialLoad\(organisationId: string\)/);
  assert.match(service, /async previewRankLevelInitialLoad[\s\S]*?const alreadyLoaded = await this\.findPriorInitialLoad\(actor\.organisationId\)/);
  assert.match(service, /async importRankLevelInitialLoad[\s\S]*?const priorLoad = await this\.findPriorInitialLoad\(actor\.organisationId\)/);
  assert.match(service, /code === '42P01'/);
  assert.match(service, /ServiceUnavailableException/);
  assert.match(service, /npm run db:migrate/);
  assert.match(service, /new Logger\(CbaService\.name\)/);
});

test('repair migration recreates the one-time load ledger idempotently', () => {
  const migration = read('apps/api/drizzle/0014_repair_initial_load_ledger.sql');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS wage_initial_load_runs/);
  assert.match(migration, /REFERENCES organisations\(id\)/);
  assert.match(migration, /REFERENCES users\(id\)/);
  assert.match(migration, /wage_initial_load_runs_organisation_unique/);
  const journal = JSON.parse(read('apps/api/drizzle/meta/_journal.json'));
  const repairEntry = journal.entries.find((entry) => entry.tag === '0014_repair_initial_load_ledger');
  assert.equal(repairEntry?.idx, 14);
  assert.equal(journal.entries.at(-1).idx, 17);
  assert.equal(journal.entries.at(-1).tag, '0017_cba_version_history_and_standard_base_total');
});

test('bundled dataset and preview UI route exist', () => {
  const data = JSON.parse(read('data/singapore-flag-initial-load.json'));
  assert.ok(Array.isArray(data.nationalities) && data.nationalities.length > 0);
  assert.ok(Array.isArray(data.rankLevels) && data.rankLevels.length > 0);
  assert.ok(Array.isArray(data.cbas) && data.cbas.length > 0);
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(ui, /\/cba\/architecture\/initial-load\/preview/);
});

test('database diagnostic checks ledger and does not print connection URL', () => {
  const script = read('scripts/diagnose-initial-load.cjs');
  assert.match(script, /to_regclass\('wage_initial_load_runs'\)/);
  assert.match(script, /SELECT id, organisation_id FROM wage_initial_load_runs LIMIT 0/);
  assert.match(script, /npm run db:migrate/);
  assert.doesNotMatch(script, /console\.(log|error)\([^\n]*process\.env\.DATABASE_URL/);
  assert.doesNotMatch(script, /console\.(log|error)\([^\n]*connectionString/);
});
