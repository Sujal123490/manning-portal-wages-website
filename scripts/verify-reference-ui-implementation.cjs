const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('reference workspace sidebar is shared by internal CBA and FPD workspaces', () => {
  const sidebar = read('apps/web/src/components/WorkspaceSidebar.tsx');
  const cba = read('apps/web/src/components/CbaWorkspace.tsx');
  const fpd = read('apps/web/src/app/fpd/page.tsx');
  assert.match(sidebar, /CBA Wage Scales/);
  assert.match(sidebar, /FPD Manual/);
  assert.match(sidebar, /CBA Wage Scales/);
  assert.match(read('apps/web/src/app/admin/page.tsx'), /Access review/);
  assert.match(cba, /WorkspaceSidebar active="cba"/);
  assert.match(fpd, /WorkspaceSidebar active="fpd"/);
  assert.match(fpd, /canViewUnpublished/);
});

test('admin overview includes the reference CBA version metric and My organisations table', () => {
  const admin = read('apps/web/src/app/admin/page.tsx');
  const css = read('apps/web/src/app/globals.css');
  assert.match(admin, /Metric label="CBA versions"/);
  assert.match(admin, /My organisations/);
  assert.match(admin, /overview-org-table/);
  assert.match(admin, /admin-status-filter/);
  assert.match(css, /\.admin-metric-grid\s*\{\s*grid-template-columns:\s*repeat\(4/);
});

test('CBA and FPD internal shells use the same sidebar/main grid and collapse for mobile', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /\.cba-shell\.has-workspace-sidebar/);
  assert.match(css, /\.fpd-shell\.has-workspace-sidebar/);
  assert.match(css, /@media \(max-width: 900px\)/);
  assert.match(css, /\.workspace-sidebar-nav\s*\{\s*display:\s*flex/);
});

test('reference UI keeps the supplied navy, pale canvas, rounded panels and compact table scale', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /--navy:\s*#092846/);
  assert.match(css, /--canvas:\s*#f3f7fb/);
  assert.match(css, /--r-lg:\s*11px/);
  assert.match(css, /\.admin-table td, \.cba-table td, \.fpd-table td\s*\{[^}]*font-size:\s*11\.5px/s);
  assert.match(css, /\.pager-button\s*\{/);
});

test('existing operational features remain wired in the source', () => {
  const cba = read('apps/web/src/components/CbaWorkspace.tsx');
  const admin = read('apps/web/src/app/admin/page.tsx');
  assert.match(cba, /Import CBA wage workbook/);
  assert.match(cba, /Revoke access/);
  assert.match(cba, /Unlock existing version/);
  assert.match(cba, /Search by rank \(e\.g\. Master, Chief Engineer\)/);
  assert.match(admin, /Users & invitations/);
  assert.match(admin, /Audit log/);
});


test('CBA version opens as a focused reference-style detail workspace', () => {
  const cba = read('apps/web/src/components/CbaWorkspace.tsx');
  const css = read('apps/web/src/app/globals.css');
  assert.match(cba, /has-selected-version/);
  assert.match(cba, /cba-detail-summary-grid/);
  assert.match(cba, /cba-editor-tabs/);
  assert.match(cba, /Wage Component Library/);
  assert.match(cba, /Back to register/);
  assert.match(css, /\.cba-editor-work-grid\s*\{\s*display:\s*grid/s);
  assert.match(css, /\.cba-shell\.has-selected-version \.cba-register-panel/s);
});
