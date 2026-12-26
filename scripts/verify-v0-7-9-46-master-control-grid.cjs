const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

test('Master Control table uses explicit shared column widths for dynamic nationalities', () => {
  const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(source, /wage-master-excel-grid/);
  for (const token of [
    "const masterExcelColumns: ExcelGridColumn[] = [",
    "{ id: 'rank', label: 'Rank', width: 225",
    "{ id: 'level', label: 'Level', width: 125",
    "{ id: 'description', label: 'Description', width: 365",
    'label: nationality.label, width: 190',
    "getExcelTableWidth('master-control', masterExcelColumns)",
  ]) assert.ok(source.includes(token), `missing dynamic Master Control column token: ${token}`);
});

test('Master Control grid renders a consistent spreadsheet border on every cell', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /\.wage-master-excel-grid\s*\{[\s\S]*?border-collapse:\s*collapse\s*!important/);
  assert.match(css, /\.wage-master-excel-grid th,[\s\S]*?\.wage-master-excel-grid td\s*\{[\s\S]*?border:\s*1px solid #c5d1dc !important/);
  assert.match(css, /\.wage-master-excel-grid thead th\s*\{[\s\S]*?text-align:\s*center !important/);
  assert.match(css, /\.wage-master-excel-grid td\.wage-currency-cell\s*\{[\s\S]*?text-align:\s*center !important/);
});

test('Master Control description and amount controls fit inside their own cells', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /\.wage-master-excel-grid \.wage-description-cell\s*\{[\s\S]*?width:\s*100% !important[\s\S]*?min-width:\s*0 !important/);
  assert.match(css, /\.wage-master-excel-grid \.wage-base-total-edit input\.wage-currency-input\s*\{[\s\S]*?min-width:\s*0 !important[\s\S]*?text-align:\s*center !important/);
  assert.match(css, /\.wage-master-excel-grid \.wage-base-total-edit button\s*\{[\s\S]*?flex:\s*0 0 26px/);
});
