const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const workspace = fs.readFileSync(path.join(root, 'apps/web/src/components/WageArchitectureWorkspace.tsx'), 'utf8');
const sidebar = fs.readFileSync(path.join(root, 'apps/web/src/components/WorkspaceSidebar.tsx'), 'utf8');
const service = fs.readFileSync(path.join(root, 'apps/api/src/cba/cba.service.ts'), 'utf8');
const css = fs.readFileSync(path.join(root, 'apps/web/src/app/globals.css'), 'utf8');

test('Master Control and Total Wages expose Excel column visibility and adjustable widths', () => {
  assert.match(workspace, /renderExcelColumnManager\('master-control', masterExcelColumns\)/);
  assert.match(workspace, /renderExcelColumnManager\('total-wages', columns\)/);
  assert.match(workspace, /wage-excel-resize-handle/);
  assert.doesNotMatch(workspace, /localStorage|sessionStorage/);
  assert.match(workspace, /setExcelColumnWidth/);
  assert.match(css, /wage-excel-configurable-table/);
});

test('Wage modules follow the requested navigation sequence', () => {
  const expected = [
    "{ id: 'master', label: 'Master Control' }",
    "{ id: 'cbas', label: 'CBA Register' }",
    "{ id: 'nationalities', label: 'Nationality Register' }",
    "{ id: 'ranks', label: 'Rank Register' }",
    "{ id: 'wage-scale', label: 'Total Wages' }",
  ];
  let previous = -1;
  for (const item of expected) {
    const index = workspace.indexOf(item);
    assert.ok(index > previous, `Expected navigation item in order: ${item}`);
    previous = index;
  }
  const sidebarOrder = ["key: 'master'", "key: 'cbas'", "key: 'nationalities'", "key: 'ranks'", "key: 'wage-scale'"];
  previous = -1;
  for (const item of sidebarOrder) {
    const index = sidebar.indexOf(item);
    assert.ok(index > previous, `Expected sidebar item in order: ${item}`);
    previous = index;
  }
});

test('Total Wages cell values are matched by nationality ID, not array position', () => {
  assert.match(workspace, /row\.values\s*\|\|\s*\[\]\)\.find\(\(item: AnyRow\) => String\(item\.nationalityId\) === String\(nationality\.id\)\)/);
  assert.match(service, /const nationalityById = new Map<string, any>/);
  assert.match(service, /const visibleNationalities = selectedIds\.flatMap/);
  assert.match(service, /const values = visibleNationalities\.map/);
});
