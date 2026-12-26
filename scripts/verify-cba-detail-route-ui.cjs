const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('CBA register and dedicated version detail route are separate Next.js paths', () => {
  const registerPage = read('apps/web/src/app/cba/page.tsx');
  const detailPage = read('apps/web/src/app/cba/[versionId]/page.tsx');
  const workspace = read('apps/web/src/components/CbaWorkspace.tsx');
  assert.match(registerPage, /<CbaWorkspace\s*\/>/);
  assert.match(detailPage, /useParams/);
  assert.match(detailPage, /initialVersionId=\{params\.versionId\}/);
  assert.match(workspace, /router\.push\(`\/cba\/\$\{id\}`\)/);
  assert.match(workspace, /openVersion\(initialVersionId, true\)/);
});

test('Manage opens a new path instead of expanding the detail under the register row', () => {
  const workspace = read('apps/web/src/components/CbaWorkspace.tsx');
  assert.match(workspace, /function navigateToVersion\(id: string\)/);
  assert.match(workspace, /onClick=\{\(\) => navigateToVersion\(row\.id\)\}/);
  assert.match(workspace, /href=\"\/cba\" onClick=\{confirmDiscardForNavigation\}/);
  assert.match(workspace, /initialVersionId \? ' is-cba-detail-route' : ''/);
});

test('CBA detail header and metadata match the supplied wage-scale reference', () => {
  const workspace = read('apps/web/src/components/CbaWorkspace.tsx');
  for (const text of ['Wage report PDF', 'Print wage table', 'View CBA Details', 'CBA TYPE', 'NATIONALITY', 'EFFECTIVE PERIOD', 'TOTAL RANKS', 'WAGE COMPONENTS', 'Wage Components', 'CBA Information', 'Documents']) {
    assert.ok(workspace.includes(text), `missing reference detail item: ${text}`);
  }
});

test('wage table includes rank search, level/experience filters and page controls', () => {
  const workspace = read('apps/web/src/components/CbaWorkspace.tsx');
  const css = read('apps/web/src/app/globals.css');
  assert.match(workspace, /cba-wage-filter-toolbar/);
  assert.match(workspace, /Search by rank/);
  assert.match(workspace, /All levels/);
  assert.match(workspace, /All experience/);
  assert.match(workspace, /cba-component-pagination/);
  assert.match(css, /\.cba-wage-filter-toolbar\s*\{/);
  assert.match(css, /\.cba-shell\.is-cba-detail-route \.cba-components-table/);
});

test('detail route uses the reference sidebar shell while the CBA register remains full-width', () => {
  const css = read('apps/web/src/app/globals.css');
  const workspace = read('apps/web/src/components/CbaWorkspace.tsx');
  assert.match(workspace, /isInternal && initialVersionId && <WorkspaceSidebar active="cba"/);
  assert.match(workspace, /<header className=\"cba-topbar\">/);
  assert.match(css, /\.cba-shell\.is-cba-detail-route\s*\{[^}]*display:\s*grid\s*!important/s);
  assert.match(css, /\.cba-shell\.is-cba-detail-route > \.workspace-sidebar\s*\{[^}]*display:\s*flex\s*!important/s);
  assert.match(css, /\.cba-shell\.is-cba-detail-route > \.cba-topbar\s*\{[^}]*display:\s*flex\s*!important/s);
  assert.match(css, /\.cba-shell\.is-cba-detail-route \.cba-detail-summary-grid\s*\{[^}]*repeat\(5/s);
  assert.match(css, /\.cba-shell\.is-cba-detail-route \.cba-editor-work-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,1fr\)/s);
});

test('existing workflows remain wired after the route/UI split', () => {
  const workspace = read('apps/web/src/components/CbaWorkspace.tsx');
  const admin = read('apps/web/src/app/admin/page.tsx');
  for (const feature of ['Import CBA wage workbook', 'Revoke access', 'Unlock existing version', 'Approve with Admin override', 'Save wage components', '/cba/import/preview', '/cba/import/commit', '/components']) {
    assert.ok(workspace.includes(feature), `missing preserved workflow: ${feature}`);
  }
  assert.match(workspace, /cba-detail-more-actions/);
  assert.match(workspace, /cba-editor-more-tabs/);
  assert.ok(admin.includes('Good {new Date().getHours()'), 'admin greeting should use the reference-style greeting');
  assert.match(admin, /Recent activity/);
  assert.match(admin, /Quick actions/);
  assert.match(admin, /My organisations/);
});
