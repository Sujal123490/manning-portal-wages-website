const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('new unsaved CBA components have stable list keys and cannot submit missing IDs as component grants', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(ui, /\(viewDetail\.components \|\| \[\]\)\.map\(\(component: AnyRow, componentIndex: number\) => \{\s*const isBaseTotal = component\.code === 'BASE_TOTAL'[\s\S]{0,180}const componentId = component\.id \? String\(component\.id\) : ''/);
  assert.match(ui, /const componentKey = componentId \|\| String\(component\.code \|\| `\$\{component\.name \|\| 'component'\}-\$\{componentIndex\}`\)/);
  assert.match(ui, /key=\{componentKey\}/);
  assert.match(ui, /!persisted && <small className="wage-component-pending-save">Save first<\/small>/);
  assert.match(ui, /checked=\{isBaseTotal \|\| scope\.componentsAll \|\| \(persisted && scope\.componentIds\.includes\(componentId\)\)\}/);
  assert.match(ui, /if \(!persisted \|\| isBaseTotal\) return;[\s\S]{0,40}setPartnerScopes/);
});

test('partner and nationality list rows have defensive fallback keys', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(ui, /const partnerRowKey = orgId \|\| `partner-\$\{partner\.email \|\| partner\.name \|\| partnerIndex\}`/);
  assert.match(ui, /<tr key=\{partnerRowKey\} style=\{getExcelRowStyle\('partner-access', partnerRowKey\)\}>/);
  assert.match(ui, /key=\{String\(n\.id \|\| n\.code \|\| `\$\{n\.label\}-\$\{nationalityIndex\}`\)\}/);
});

test('Wage Scale explains missing Master Control rows and offers Admin a route to Master Control', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(ui, /No saved ranks for this CBA/);
  assert.match(ui, /No saved levels for this CBA/);
  assert.match(ui, /wage-total-filter-heading">\s*<strong>Rank<\/strong>/);
  assert.match(ui, /wage-total-filter-heading">\s*<strong>Level<\/strong>/);
  assert.match(ui, /Compare only the final Total Wage for each saved Rank \+ Level row/);
  assert.match(ui, /className="wage-description-value"><div className="wage-excel-row-content"[^>]*>\{row\.description/);
  assert.doesNotMatch(ui.slice(ui.indexOf("{tab === 'wage-scale'"), ui.indexOf('{createOpen')), /Experience options appear/);
  assert.match(ui, /No Master Control wage rows have been imported yet/);
  assert.match(ui, /Open Master Control/);
});

test('Next development indicator badge is disabled', () => {
  const config = read('apps/web/next.config.ts');
  assert.match(config, /devIndicators:\s*false/);
});

test('release versions are aligned', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(file)).version, '0.7.9.79');
  }
  assert.match(read('apps/api/src/health.controller.ts'), /return \{ status: 'ok' \}/);
});
