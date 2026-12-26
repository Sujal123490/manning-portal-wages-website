const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('Master Control uses the Rank + Level register and shared free-text Description, with no Experience dimension', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const service = read('apps/api/src/cba/cba.service.ts');
  const schema = read('apps/api/src/database/schema.ts');
  const masterSection = ui.slice(ui.indexOf("{tab === 'master'"), ui.indexOf("{tab === 'ranks'"));
  assert.match(masterSection, /Rank-Level/);
  assert.match(masterSection, /Description/);
  assert.match(masterSection, /Base Total/);
  assert.doesNotMatch(masterSection, /<th>Experience<\/th>|Experience \/ Description<input/);
  assert.match(ui, /function buildRankLevelMasterRows/);
  assert.match(service, /async saveRankLevelBaseTotals/);
  assert.match(schema, /export const rankLevels = pgTable\('rank_levels'/);
  assert.match(schema, /description: text\('description'\)/);
});

test('Master Control Excel preview and commit APIs use uploaded XLSX files', () => {
  const controller = read('apps/api/src/cba/cba.controller.ts');
  const service = read('apps/api/src/cba/cba.service.ts');
  const parser = read('apps/api/src/cba/master-control-excel-import.util.ts');
  assert.match(controller, /architecture\/master-control\/import\/preview/);
  assert.match(controller, /architecture\/master-control\/import\/commit/);
  assert.match(service, /parseMasterControlWorkbook/);
  assert.match(parser, /onboard payment/);
  assert.match(parser, /label === 'onboard payment'/);
  assert.match(parser, /label === 'base wage' \|\| label\.startsWith\('base wage '\)/);
});

test('MUI workbook import uses Onboard Payment as the nationality-specific Base Total', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  const schema = read('apps/api/src/database/schema.ts');
  const importer = service.slice(service.indexOf('async importMasterControlExcel'), service.indexOf('async deleteMasterControlRate'));
  assert.match(service, /async importMasterControlExcel/);
  assert.match(importer, /row\.baseWage/);
  assert.match(importer, /masterControlBaseTotals/);
  assert.match(schema, /baseTotal: numeric\('base_total'/);
  assert.ok(fs.statSync(path.join(root, 'apps/web/public/mui-ibf-master-control-import.xlsx')).size > 1000);
  assert.ok(fs.statSync(path.join(root, 'apps/web/public/master-control-import-template.xlsx')).size > 1000);
  assert.ok(fs.existsSync(path.join(root, 'apps/api/drizzle/0009_master_control_nationality_availability.sql')));
});

test('Master Control and Wage Scale nationality filters are dropdowns', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(ui, /wage-master-nationality-filter[\s\S]*?<details className="wage-cba-nationality-dropdown"/);
  assert.match(ui, /wage-filter-nationality-dropdown-wrap[\s\S]*?<details className="wage-cba-nationality-dropdown"/);
  assert.match(ui, /wage-dropdown-caret/);
});

test('Wage Scale table and PDF report show totals only', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const service = read('apps/api/src/cba/cba.service.ts');
  const table = ui.slice(ui.indexOf("{tab === 'wage-scale'"), ui.indexOf('{masterImportOpen'));
  assert.match(table, /className="wage-total"/);
  assert.doesNotMatch(table, /View CBA breakdown|componentBreakdown\.map/);
  const pdf = service.slice(service.indexOf('async getArchitectureWageReport'), service.indexOf('async createMaster'));
  assert.doesNotMatch(pdf, /for \(const part of \(value\.componentBreakdown/);
  assert.match(pdf, /Number\(value\.totalWages/);
});
