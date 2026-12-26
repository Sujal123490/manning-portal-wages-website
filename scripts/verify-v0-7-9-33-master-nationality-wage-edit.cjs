const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Master Control exposes editable nationality-specific Base Total values per Rank + Level', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const service = read('apps/api/src/cba/cba.service.ts');
  const schema = read('apps/api/src/database/schema.ts');

  // Rows are built from the normalized Rank-Level register and actual Base Total records.
  assert.match(workspace, /function buildRankLevelMasterRows\(payload: AnyRow\)/);
  assert.match(workspace, /payload\.masterControlBaseTotals/);
  assert.match(workspace, /totals\.get\(`\$\{level\.id\}\|\$\{nationality\.id\}`\) \?\? '0'/);
  assert.match(workspace, /const masterVisibleNationalities = masterNationalityFilter === null/);
  assert.match(workspace, /aria-label=\{`\$\{row\.rankName\} \$\{row\.levelLabel \|\| 'single entry'\} \$\{n\.label\} Base Total`\}/);
  assert.match(workspace, /updateRankLevelBaseTotal\(row\.id, n\.id, e\.target\.value\)/);
  assert.match(workspace, /const saveRankLevelMasterControl = async \(\) =>/);
  // Only user-edited cells are posted; all untouched cells remain unchanged.
  assert.match(workspace, /const dirtyRows = new Map<string, Record<string, string \| number \| null>>\(\)/);
  assert.match(workspace, /api<AnyRow>\('\/cba\/architecture\/base-totals', put\(\{ rows: baseRows/);
  assert.match(workspace, /Every Master Control change also creates an immutable Master Control snapshot and a matching published Master Controller CBA version/);
  assert.match(workspace, /Edit descriptions only in Rank Register/);
  assert.match(workspace, /Saving a changed nationality Base Total creates a new Draft in each linked ordinary CBA/);

  const saveMethod = service.slice(service.indexOf('async saveRankLevelBaseTotals'), service.indexOf('async deleteRankLevelBaseTotal'));
  assert.match(saveMethod, /masterControlBaseTotals/);
  assert.match(saveMethod, /baseTotal = raw === null \|\| raw === undefined \|\| String\(raw\)\.trim\(\) === ''[\s\S]{0,80}\? '0\.00' : checkedMoney/);
  assert.match(saveMethod, /captureMasterControlVersion\(tx, actor, 'Master Control Base Totals saved'\)/);
  assert.match(saveMethod, /ordinaryCbaDraftsCreated/);
  assert.match(saveMethod, /ordinaryCbaDraftsRefreshed/);
  assert.match(saveMethod, /ordinaryCbaDrafts: versioning\.ordinaryCbaDrafts/);
  assert.match(saveMethod, /publishedCbaVersionsOverwritten: false/);
  assert.doesNotMatch(saveMethod, /tx\.update\(cbaLevelComponentAmounts/);
  assert.match(schema, /export const masterControlBaseTotals = pgTable\('master_control_base_totals'/);
  assert.match(schema, /baseTotal: numeric\('base_total', \{ precision: 14, scale: 2 \}\)/);
  assert.match(schema, /rankLevelNationalityUnique: uniqueIndex\('master_control_base_totals_rank_level_nationality_unique'\)/);
});

test('new nationality Base Total cells default to zero, filters only control visibility, and imports preserve existing values', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const service = read('apps/api/src/cba/cba.service.ts');

  // Missing values in the catalogue are explicitly represented as zero.
  assert.match(workspace, /baseTotals: Object\.fromEntries\(\(payload\.nationalities \|\| \[\]\)\.map\(\(nationality: AnyRow\) => \[nationality\.id, totals\.get\(`\$\{level\.id\}\|\$\{nationality\.id\}`\) \?\? '0'\]\)\)/);
  assert.match(workspace, /const masterVisibleNationalities = masterNationalityFilter === null/);
  assert.match(workspace, /activeNationalities\.filter\(\(item: AnyRow\) => masterNationalityFilter\.includes\(item\.id\)\)/);
  assert.match(workspace, /wage-master-nationality-filter/);
  assert.match(workspace, /Select all/);
  assert.match(workspace, /const dirtyRows = new Map<string, Record<string, string \| number \| null>>\(\)/);
  // Only edited values are posted, so unchanged and filtered-out cells remain untouched.
  assert.match(workspace, /const dirtyNationalityKeys = \[\.\.\.masterDirtyNationalityKeys\]/);

  const importMethod = service.slice(service.indexOf('async importMasterControlExcel'), service.indexOf('async deleteMasterControlRate'));
  assert.match(importMethod, /masterControlBaseTotals/);
  assert.match(importMethod, /onConflictDoNothing\(\)\.returning\(\{ id: masterControlBaseTotals\.id \}\)/);
  assert.match(importMethod, /Never overwrite an existing Base Total during a workbook import/);
  assert.match(importMethod, /importedCount: insertedCount/);
});
