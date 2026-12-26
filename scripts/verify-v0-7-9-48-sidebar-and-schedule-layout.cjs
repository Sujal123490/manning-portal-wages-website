const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

test('Expanded CBA Wage Scales parent is not double-highlighted with its active child', () => {
  const sidebar = read('apps/web/src/components/WorkspaceSidebar.tsx');
  const css = read('apps/web/src/app/globals.css');
  assert.match(sidebar, /className="workspace-sidebar-link workspace-sidebar-group-link" aria-expanded=/);
  assert.doesNotMatch(sidebar, /className=\{\(isWageModule \|\| active === 'cba'/);
  assert.match(css, /\.workspace-sidebar-group\.expanded > \.workspace-sidebar-group-link\s*\{[\s\S]*?box-shadow:\s*none/);
  assert.match(css, /\.workspace-sidebar-sublink\.active\s*\{[\s\S]*?box-shadow:\s*inset 3px 0/);
});

test('Sidebar navigation scrolls independently while footer stays visible', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /\.workspace-sidebar\-nav\s*\{[\s\S]*?flex:\s*1 1 auto[\s\S]*?min-height:\s*0[\s\S]*?overflow-y:\s*auto/);
  assert.match(css, /\.workspace-sidebar-bottom\s*\{[\s\S]*?flex:\s*0 0 auto[\s\S]*?margin-top:\s*auto/);
});

test('CBA wage schedule wraps long Rank labels inside the Rank cell without crossing into Level', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /\.wage-cba-level-schedule th:nth-child\(2\),[\s\S]*?\.wage-cba-level-schedule td:nth-child\(2\)\s*\{[\s\S]*?width:\s*230px[\s\S]*?min-width:\s*210px[\s\S]*?white-space:\s*normal !important[\s\S]*?overflow:\s*hidden/);
  assert.match(css, /\.wage-cba-level-schedule td:nth-child\(2\) strong\s*\{[\s\S]*?display:\s*block[\s\S]*?width:\s*100%[\s\S]*?white-space:\s*normal !important[\s\S]*?overflow-wrap:\s*anywhere/);
  assert.doesNotMatch(css, /\.wage-cba-level-schedule td:nth-child\(2\) strong\s*\{[^}]*white-space:\s*nowrap !important/);
});

test('CBA wage schedule aligns cells and numeric inputs centrally with Excel-style grid borders', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /\.wage-cba-level-schedule th,[\s\S]*?\.wage-cba-level-schedule td\s*\{[\s\S]*?border:\s*1px solid #[0-9a-f]{6} !important[\s\S]*?vertical-align:\s*middle !important[\s\S]*?text-align:\s*center/);
  assert.match(css, /\.wage-cba-level-schedule td\.wage-currency-cell input[\s\S]*?margin:\s*0 auto[\s\S]*?text-align:\s*center !important/);
});

test('Supplementary Allowance and Base Total are explicitly styled instead of relying on fragile column offsets', () => {
  const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const css = read('apps/web/src/app/globals.css');
  assert.match(source, /wage-supplementary-heading/);
  assert.match(source, /wage-supplementary-cell/);
  assert.match(source, /wage-base-total-heading/);
  assert.match(source, /wage-base-total-cell/);
  assert.match(css, /\.wage-cba-level-schedule th\.wage-supplementary-heading/);
  assert.match(css, /\.wage-cba-level-schedule th\.wage-base-total-heading/);
});

test('Release manifests and health endpoint identify v0.7.9.79', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(file)).version, '0.7.9.79');
  }
  assert.match(read('apps/api/src/health.controller.ts'), /return \{ status: 'ok' \}/);
});
