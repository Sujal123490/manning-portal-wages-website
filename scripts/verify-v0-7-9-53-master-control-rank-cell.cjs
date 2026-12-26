const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'apps/web/src/app/globals.css'), 'utf8');
const source = fs.readFileSync(path.join(root, 'apps/web/src/components/WageArchitectureWorkspace.tsx'), 'utf8');

test('Master Control rank cell has a dedicated class and rank label wrapper', () => {
  assert.match(source, /<td className="wage-master-rank-cell"[^>]*><strong className="wage-master-rank-label">\{row\.rankName\}<\/strong>/);
});

test('Master Control Rank and Level values stay on one line without freezing either column', () => {
  const cell = css.match(/\.wage-master-ranklevel-wrap \.wage-master-excel-grid tbody td\.wage-master-rank-cell\s*\{([^}]+)\}/s);
  const label = css.match(/\.wage-master-ranklevel-wrap \.wage-master-excel-grid td\.wage-master-rank-cell strong\.wage-master-rank-label\s*\{([^}]+)\}/s);
  const firstTwoColumns = css.match(/\.wage-master-ranklevel-wrap \.wage-master-excel-grid th:nth-child\(-n\+2\),[\s\S]*?\{([^}]+)\}/s);
  assert.ok(cell, 'Master Control Rank cell rule exists');
  assert.ok(label, 'Master Control Rank label rule exists');
  assert.ok(firstTwoColumns, 'Rank and Level single-line rule exists');
  assert.match(cell[1], /position:\s*relative\s*!important/);
  assert.match(cell[1], /left:\s*auto\s*!important/);
  assert.match(cell[1], /box-shadow:\s*none\s*!important/);
  assert.match(firstTwoColumns[1], /white-space:\s*nowrap\s*!important/);
  assert.match(firstTwoColumns[1], /overflow-wrap:\s*normal\s*!important/);
  assert.match(label[1], /white-space:\s*nowrap\s*!important/);
  assert.match(label[1], /text-overflow:\s*ellipsis/);
});

test('Long rank labels remain vertically centred within Master Control grid rows', () => {
  const cell = css.match(/\.wage-master-excel-grid tbody td\.wage-master-rank-cell\s*\{([^}]+)\}/s);
  const label = css.match(/\.wage-master-excel-grid tbody td\.wage-master-rank-cell strong\.wage-master-rank-label\s*\{([^}]+)\}/s);
  assert.match(cell[1], /vertical-align:\s*middle\s*!important/);
  assert.match(label[1], /line-height:\s*1\.3/);
});
