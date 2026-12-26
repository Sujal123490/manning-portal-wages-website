const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const workspace = fs.readFileSync(path.join(root, 'apps/web/src/components/WageArchitectureWorkspace.tsx'), 'utf8');
const css = fs.readFileSync(path.join(root, 'apps/web/src/app/globals.css'), 'utf8');
const service = fs.readFileSync(path.join(root, 'apps/api/src/cba/cba.service.ts'), 'utf8');

test('Master Control search filters Rank, Level and Description case-insensitively', () => {
  assert.match(workspace, /renderSearchControl\('Search Master Control', masterSearch, setMasterSearch, filteredMasterRows\.length/);
  assert.match(workspace, /\$\{row\.rankName \|\| ''\} \$\{row\.levelLabel \|\| ''\} \$\{row\.description \|\| ''\}.*toLocaleLowerCase\(\)\.includes\(masterSearch\.trim\(\)\.toLocaleLowerCase\(\)\)/);
});

test('CBA Register search composes with status and nationality filters', () => {
  assert.match(workspace, /renderSearchControl\('Search CBA Register', cbaSearch, setCbaSearch, filteredCbaRegisterVersions\.length/);
  assert.match(workspace, /cbaRegisterNationalityFilter === null \|\| cbaRegisterNationalityFilter\.some/);
  assert.match(workspace, /cbaStatusFilter === 'all' \|\| version\.status === cbaStatusFilter/);
  assert.match(workspace, /version\.title.*version\.agreementReference.*version\.flag.*nationalityNames.*version\.status/);
});

test('Master Control and CBA Register nationality menus support Select all and Unselect all', () => {
  assert.match(workspace, /setMasterNationalityFilter\(null\).*Select all/);
  assert.match(workspace, /setMasterNationalityFilter\(\[\]\).*Unselect all/);
  assert.match(workspace, /setCbaRegisterNationalityFilter\(null\).*Select all/);
  assert.match(workspace, /setCbaRegisterNationalityFilter\(\[\]\).*Unselect all/);
  assert.match(workspace, /Select at least one nationality to view nationality Base Totals/);
  assert.match(workspace, /Select at least one nationality to view CBA records/);
  assert.match(workspace, /Select at least one nationality to view Base Totals/);
});

test('Total Wages search filters Rank, Level and Description and updates visible row count', () => {
  assert.match(workspace, /renderSearchControl\('Search Total Wages', wageSearch, setWageSearch, filteredMatrixRows\.length/);
  assert.match(workspace, /filteredMatrixRows\.map\(\(row: AnyRow\)/);
  assert.match(workspace, /<strong>\{filteredMatrixRows\.length\}<\/strong> saved Master Control rows/);
});

test('CBA schedule has adjustable Excel columns, a dedicated Base Total width and row resizing', () => {
  assert.match(workspace, /const cbaScheduleColumns: ExcelGridColumn\[\]/);
  assert.match(workspace, /id: 'base-total', label: 'Base Total', width: 190, minWidth: 175, alwaysVisible: true/);
  assert.match(workspace, /renderExcelColumnManager\('cba-schedule', cbaScheduleColumns\)/);
  assert.match(workspace, /renderExcelResizeHandle\('cba-schedule', column\)/);
  assert.match(workspace, /renderExcelRowResizeHandle\('cba-schedule', level\.id\)/);
});

test('Master Control, CBA Register and Total Wages expose Reset layout and row-resize handles', () => {
  assert.match(workspace, /Reset layout/);
  for (const id of ['master-control', 'cba-register', 'total-wages']) {
    assert.ok(workspace.includes(`renderExcelColumnManager('${id}'`), `${id} manager is present`);
    assert.ok(workspace.includes(`renderExcelRowResizeHandle('${id}'`), `${id} row resize is present`);
  }
  assert.match(workspace, /onDoubleClick=\{\(event\) => autoFitExcelColumn/);
  assert.match(css, /\.wage-excel-row-resize-handle[\s\S]*cursor: row-resize/);
});

test('Published CBA access can be revoked without deleting the published version', () => {
  assert.match(workspace, /Revoke partner access/);
  assert.match(workspace, /api\(`\/cba\/versions\/\$\{version\.id\}\/access`, put\(\{ partnerScopes: \[\] \}\)\)/);
  assert.match(service, /const rawScopes = Array\.isArray\(input\.partnerScopes\)[\s\S]*input\.partnerScopes/);
  assert.match(service, /revokedOrganisationIds/);
});

test('Editing a published CBA creates a new version under the same CBA master', () => {
  assert.match(workspace, /Edit in new version/);
  assert.match(workspace, /api<AnyRow>\(`\/cba\/masters\/\$\{source\.cbaId\}\/versions`, json\(/);
  assert.match(workspace, /cloneFromVersionId: source\.id/);
  assert.match(workspace, /A new editable version was created under the same CBA/);
});

test('CBA Register and schedule have full Excel cell borders and fixed layout styling', () => {
  assert.match(workspace, /wage-cba-register-excel-table/);
  assert.match(workspace, /wage-cba-level-schedule wage-excel-configurable-table/);
  assert.match(css, /\.wage-excel-configurable-table th,[\s\S]*border: 1px solid #cfd9e2/);
  assert.match(css, /\.wage-cba-register-excel-table \{ min-width: 980px; \}/);
});
