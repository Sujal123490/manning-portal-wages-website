const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

test('Master Control defaults missing Base Total controls to zero and keeps edit/reset styling', () => {
  const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(source, /const hasBaseTotal = true/);
  assert.match(source, /className=\{`wage-base-total-edit \$\{hasBaseTotal \? 'has-value' : 'is-empty'\}`\}/);
  assert.match(source, /placeholder="0"/);
  assert.match(source, /Reset \$\{n\.label\} Base Total to zero/);
});

test('Populated input and clear button form a centred control group', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /\.wage-master-excel-grid \.wage-base-total-edit\.has-value\s*\{[\s\S]*?width:\s*min\(100%,\s*164px\)[\s\S]*?margin-inline:\s*auto/);
  assert.match(css, /\.wage-master-excel-grid \.wage-base-total-edit\.has-value input\.wage-currency-input\s*\{[\s\S]*?flex:\s*0 1 132px[\s\S]*?max-width:\s*calc\(100% - 32px\)/);
  assert.match(css, /\.wage-master-excel-grid \.wage-base-total-edit button\s*\{[\s\S]*?align-self:\s*center/);
});

test('Incomplete controls stay centred and use the same vertical cell alignment', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /\.wage-master-excel-grid \.wage-base-total-edit\.is-empty\s*\{[\s\S]*?width:\s*min\(100%,\s*176px\)[\s\S]*?margin-inline:\s*auto/);
  assert.match(css, /\.wage-master-excel-grid \.wage-base-total-edit\s*\{[\s\S]*?align-items:\s*center[\s\S]*?justify-content:\s*center[\s\S]*?min-height:\s*52px/);
  assert.match(css, /\.wage-master-excel-grid th,[\s\S]*?\.wage-master-excel-grid td\s*\{[\s\S]*?vertical-align:\s*middle !important/);
});

test('Release manifests and the health endpoint identify v0.7.9.79', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(file)).version, '0.7.9.79');
  }
  assert.match(read('apps/api/src/health.controller.ts'), /return \{ status: 'ok' \}/);
});
