const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const page = read('apps/web/src/components/CbaWorkspace.tsx');
const controller = read('apps/api/src/cba/cba.controller.ts');
const service = read('apps/api/src/cba/cba.service.ts');
const parser = read('apps/api/src/cba/excel-import.util.ts');
const schema = read('apps/api/src/database/schema.ts');

test('WORKBOOK-UI: CBA register exposes a dedicated full-workbook Excel import action', () => {
  assert.match(page, /Import Excel/);
  assert.match(page, /Import CBA wage workbook/);
  assert.match(page, /Complete CBA workbook \(\.xlsx\)/);
  assert.match(page, /Analyse workbook/);
  assert.match(page, /Import all as Draft versions/);
  assert.match(page, /workbookImportPreview\.cbas/);
  assert.match(page, /effectiveFrom/);
  assert.match(page, /effectiveTo/);
  assert.match(page, /currency/);
});

test('WORKBOOK-API: preview and commit endpoints require internal editor roles and have upload limits', () => {
  assert.match(controller, /@Post\('import\/preview'\)[\s\S]{0,220}@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor'\)/);
  assert.match(controller, /@Post\('import\/commit'\)[\s\S]{0,220}@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor'\)/);
  assert.match(controller, /diskBufferedFileUpload\('file', 25 \* 1024 \* 1024\)/);
  assert.match(controller, /Import metadata must be valid JSON/);
});

test('WORKBOOK-PARSER: required source sheets are parsed and blank nationality cells are skipped without dropping explicit zeroes', () => {
  for (const sheet of ['CBA_List', 'Variable_Data', 'Sea Service', 'Variable', 'CBA_Mapping', 'CBA_Components']) {
    assert.match(parser, new RegExp(`'${sheet}'`));
  }
  assert.match(parser, /raw !== null && raw !== undefined && String\(raw\)\.trim\(\) !== ''/);
  assert.match(parser, /if \(!variableMap\.has\(variableKey\)\) return/);
  assert.match(parser, /sourceMappingAvailable:/);
  assert.match(parser, /sourceComponentValuesAvailable:/);
});

test('WORKBOOK-IMPORT: upload is converted to the current catalog + wage-components data model in a transaction', () => {
  assert.match(service, /parseCbaWorkbook\(file\.buffer\)/);
  assert.match(service, /isCalendarDate\(item\.effectiveFrom\)/);
  assert.match(service, /isCalendarDate\(item\.effectiveTo\)/);
  assert.match(service, /this\.db\.transaction\(async \(tx: any\)/);
  assert.match(service, /tx\.insert\(wageComponents\)/);
  assert.match(service, /componentCode: 'TOTAL_WAGES'/);
  assert.match(service, /componentBreakdown:/);
  assert.match(service, /sourceSha256/);
  assert.match(service, /status: 'draft'/);
  assert.match(service, /wageNationalities/);
  assert.match(service, /wageLevels/);
  assert.match(service, /wageExperienceBands/);
  assert.match(schema, /export const wageComponents = pgTable\('wage_components'/);
});

test('WORKBOOK-SAFETY: existing partner access and PDF reference are retained only on the new draft version', () => {
  assert.match(service, /documentId: sourceVersion\?\.documentId \|\| null/);
  assert.match(service, /priorAccess = await tx\.select\(\)\.from\(cbaVersionAccess\)/);
  assert.match(service, /cbaVersionId: version\.id, organisationId: grant\.organisationId, canView: grant\.canView/);
  assert.match(page, /Existing published versions remain unchanged/);
});

test('WORKBOOK-DATA: bundled source workbook matches the normalized eight-CBA / 2,165-row reference dataset', () => {
  const crypto = require('node:crypto');
  const dataset = JSON.parse(read('data/seaspan-wage-scales-import.json'));
  const workbookPath = path.join(root, 'data', 'Wage Scale New Template - All CBA and Nationality.xlsx');
  const workbook = fs.readFileSync(workbookPath);
  const sha256 = crypto.createHash('sha256').update(workbook).digest('hex');
  assert.equal(sha256, dataset.sourceSha256);
  assert.equal(dataset.summary.cbaCount, 8);
  assert.equal(dataset.summary.nationalityCount, 12);
  assert.equal(dataset.summary.levelCount, 7);
  assert.equal(dataset.summary.rowCount, 2165);
  assert.deepEqual(dataset.cbaList.map((item) => item.title), [
    'SMOU CBA 2025', 'SGCBA  SMOU-OSS', 'ILWU 400 2026', 'MUI 2026',
    'IBF-AMOSUP 2026', 'IBF -JSU-IMMAJ', 'HKCBA', 'MTWTU',
  ]);
});
