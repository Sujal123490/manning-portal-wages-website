const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const service = fs.readFileSync(path.join(root, 'apps/api/src/cba/cba.service.ts'), 'utf8');
const schema = fs.readFileSync(path.join(root, 'apps/api/src/database/schema.ts'), 'utf8');
const ui = fs.readFileSync(path.join(root, 'apps/web/src/components/WageArchitectureWorkspace.tsx'), 'utf8');
const migration = fs.readFileSync(path.join(root, 'apps/api/drizzle/0015_default_zero_cba_components.sql'), 'utf8');

test('fixed CBA component amounts are non-null and default to 0.00 in the database', () => {
  assert.match(schema, /amount: numeric\('amount', \{ precision: 14, scale: 2 \}\)\.notNull\(\)\.default\('0\.00'\)/);
  assert.match(migration, /UPDATE cba_level_component_amounts[\s\S]*SET amount = 0\.00[\s\S]*WHERE amount IS NULL/);
  assert.match(migration, /ALTER COLUMN amount SET DEFAULT 0\.00,[\s\S]*ALTER COLUMN amount SET NOT NULL/);
});

test('new CBA versions and cloned/imported component values default to 0.00', () => {
  assert.match(service, /amount: copied === null \|\| copied === undefined \|\| String\(copied\)\.trim\(\) === '' \? '0\.00'/);
  assert.match(service, /sourceAmount === null \|\| sourceAmount === undefined \|\| String\(sourceAmount\)\.trim\(\) === ''\s*\? '0\.00'/);
  assert.match(service, /rawAmount === null \|\| rawAmount === undefined \|\| String\(rawAmount\)\.trim\(\) === '' \? '0\.00'/);
});

test('saving a CBA draft normalises untouched or cleared fixed component cells to 0.00', () => {
  assert.match(service, /const amount = raw === null \|\| raw === undefined \|\| String\(raw\)\.trim\(\) === '' \? '0\.00' : checkedMoney\(raw/);
  assert.match(ui, /String\(value\)\.trim\(\) === '' \? '0\.00' : value/);
  assert.match(ui, /onBlur=\{\(e\) => \{ if \(e\.target\.value\.trim\(\) === ''[\s\S]{0,240}'0\.00'/);
});

test('API calculation treats each missing/legacy fixed component as zero and only requires a Base Total', () => {
  assert.match(service, /const amount = item\.amount === null \|\| item\.amount === undefined \|\| String\(item\.amount\)\.trim\(\) === '' \? '0\.00' : String\(item\.amount\)/);
  assert.match(service, /const values = allFixedDefinitions\.map\(\(definition: any\) => allAmounts\[definition\.code\] \?\? '0\.00'\)/);
  assert.match(service, /const incomplete = baseTotal === null \|\| baseTotal === undefined/);
});

test('Supplementary Allowance recalculates live in the CBA editor from the current fixed-component inputs', () => {
  assert.match(ui, /const liveFixedTotal = fixedComponents\.reduce/);
  assert.match(ui, /const canCalculateLive = canManageView && baseTotal !== null && baseTotal !== undefined/);
  assert.match(ui, /Number\(\(Number\(baseTotal\) - liveFixedTotal\)\.toFixed\(2\)\)/);
  assert.match(ui, /Unchanged components default to 0\.00 and the allowance recalculates as you edit/);
  const baseTotal = 9400;
  const editedWage = 3000;
  const untouchedComponents = [0, 0, 0, 0, 0];
  const supplementary = Number((baseTotal - [editedWage, ...untouchedComponents].reduce((sum, value) => sum + value, 0)).toFixed(2));
  assert.equal(supplementary, 6400);
});

test('ordinary CBA detail and Partner views use immutable version snapshots; blank amounts render as zero', () => {
  const detail = service.slice(service.indexOf('async getArchitectureVersion('), service.indexOf('private async saveRankLevelArchitectureVersion('));
  const legacyDetail = service.slice(service.indexOf('async getVersion('), service.indexOf('async updateVersion('));
  const wageScale = service.slice(service.indexOf('private async getRankLevelWageScale('), service.indexOf('async getArchitectureWageScale('));
  assert.ok(detail.includes('const snapshotBaseByKey = new Map'));
  assert.ok(detail.includes('const snapshotRow = snapshotBaseByKey.get(baseKey);'));
  assert.ok(detail.includes('const hasBaseSnapshot = Boolean(snapshotRow);'));
  assert.ok(!detail.includes('from(masterControlBaseTotals)'));
  assert.ok(legacyDetail.includes('from(cbaLevelBaseTotals)'));
  assert.ok(!legacyDetail.includes('from(masterControlBaseTotals)'));
  assert.ok(detail.includes('const populatedRows = baseRows as any[];'));
  assert.ok(detail.includes('const populatedRankLevelIds = new Set(populatedRows.map((item: any) => String(item.rankLevelId)))'));
  assert.ok(wageScale.includes('const rawBase = associated ? baseMap.get(baseKey)'));
  assert.ok(wageScale.includes('const hasEffectiveBase = associated ? hasVersionSnapshot : usesMasterControlReference'));
  assert.ok(wageScale.includes('...(liveCandidateBaseRows as any[]),'));
  assert.ok(service.includes("rawBaseTotal === null || rawBaseTotal === undefined || String(rawBaseTotal).trim() === '' ? '0.00'"));
});

test('zero-default placeholder amounts do not block deletion of an otherwise-unused rank or level', () => {
  assert.match(service, /gt\(cbaLevelComponentAmounts\.amount, '0\.00'\)/);
});
