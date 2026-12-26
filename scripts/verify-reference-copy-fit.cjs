const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('Inter variable font is self-hosted by Next Font and applied as the application font', () => {
  const css = read('apps/web/src/app/globals.css');
  const layout = read('apps/web/src/app/layout.tsx');
  assert.match(layout, /import\s+\{\s*Inter\s*\}\s+from\s+['"]next\/font\/google['"]/);
  assert.match(layout, /variable:\s*['"]--font-inter['"]/);
  assert.match(css, /--font:\s*var\(--font-inter\)/);
  assert.match(css, /font-family:\s*var\(--font-inter\), Arial, Helvetica, sans-serif\s*!important/);
  assert.doesNotMatch(css, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
  assert.match(css, /font-synthesis:\s*none/);
});

test('Admin overview typography, metric layout and content canvas match the reference sizing', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /\.admin-shell\s*\{[^}]*grid-template-columns:\s*236px/s);
  assert.match(css, /\.admin-intro-row h1[^}]*font-size:\s*29px[^}]*font-weight:\s*700/s);
  assert.match(css, /\.metric-value[^}]*font-size:\s*32px[^}]*font-weight:\s*700/s);
  assert.match(css, /\.admin-overview-grid\s*\{[^}]*1\.3fr/s);
  assert.match(css, /\.admin-table td strong[^}]*display:\s*block/s);
});

test('CBA detail masthead, compact workspace shell and wage table use the reference proportions', () => {
  const css = read('apps/web/src/app/globals.css');
  const cba = read('apps/web/src/components/CbaWorkspace.tsx');
  assert.match(css, /\.cba-shell\.is-cba-detail-route\s*\{[^}]*223px[^}]*60px/s);
  assert.match(css, /\.cba-shell\.is-cba-detail-route \.cba-brand strong\s*\{[^}]*display:\s*none/s);
  assert.match(css, /\.cba-shell\.is-cba-detail-route \.cba-brand small\s*\{[^}]*font-size:\s*14px/s);
  assert.match(css, /\.cba-shell\.is-cba-detail-route \.cba-components-table td\s*\{[^}]*font-size:\s*12\.5px/s);
  assert.match(cba, /workspace-topbar-notification/);
});

test('internal workspace sidebar uses the compact reference navigation while Admin keeps its full console navigation', () => {
  const sidebar = read('apps/web/src/components/WorkspaceSidebar.tsx');
  const admin = read('apps/web/src/app/admin/page.tsx');
  assert.match(sidebar, />Overview<\/Link>/);
  assert.match(sidebar, />CBA Wage Scales<\/span>/);
  assert.match(sidebar, />FPD Manual<\/Link>/);
  assert.doesNotMatch(sidebar, /label: 'Access Review'/);
  assert.match(admin, /Access review/);
  assert.match(admin, /Email delivery/);
  assert.match(admin, /Audit log/);
});

test('FPD internal masthead follows the same identity, notification and sidebar dimensions', () => {
  const fpd = read('apps/web/src/app/fpd/page.tsx');
  const css = read('apps/web/src/app/globals.css');
  assert.match(fpd, /workspace-topbar-notification/);
  assert.match(css, /\.fpd-shell\.has-workspace-sidebar\s*\{[^}]*223px[^}]*60px/s);
  assert.match(css, /\.fpd-shell\.has-workspace-sidebar \.fpd-brand small\s*\{[^}]*font-size:\s*14px/s);
});
