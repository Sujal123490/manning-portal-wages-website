const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('canonical Seaspan reference tokens are declared', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /SEASPAN reference copy-fit v0\.7\.9\.23/);
  for (const declaration of ['--navy: #092947', '--accent: #1976bd', '--canvas: #f1f6fb', '--paper: #ffffff', '--line: #dfe7ef']) {
    assert.ok(css.toLowerCase().includes(declaration.toLowerCase()), `missing design token ${declaration}`);
  }
});

test('Admin uses full-width masthead and sidebar-under-header grid', () => {
  const admin = read('apps/web/src/app/admin/page.tsx');
  const css = read('apps/web/src/app/globals.css');
  assert.match(admin, /admin-header-brand/);
  assert.match(css, /\.admin-shell > \.admin-main > \.admin-topbar\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/s);
  assert.match(css, /\.admin-shell > \.admin-sidebar\s*\{[^}]*grid-row:\s*2\s*\/\s*4/s);
});

test('Internal CBA and FPD workspaces share the same masthead/sidebar composition', () => {
  const cba = read('apps/web/src/components/CbaWorkspace.tsx');
  const fpd = read('apps/web/src/app/fpd/page.tsx');
  const css = read('apps/web/src/app/globals.css');
  assert.match(cba, /isInternal && initialVersionId && <WorkspaceSidebar active="cba"/);
  assert.match(cba, /<header className="cba-topbar">/);
  assert.match(fpd, /<WorkspaceSidebar active="fpd"/);
  assert.match(css, /\.cba-shell\.has-workspace-sidebar,\s*\.fpd-shell\.has-workspace-sidebar/);
});

test('CBA detail route keeps the shared masthead and sidebar visible', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /\.cba-shell\.is-cba-detail-route > \.workspace-sidebar\s*\{[^}]*display:\s*flex\s*!important/s);
  assert.match(css, /\.cba-shell\.is-cba-detail-route > \.cba-topbar\s*\{[^}]*display:\s*flex\s*!important/s);
});

test('responsive rules switch to horizontal navigation and keep document-level overflow clipped', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /@media \(max-width: 800px\)/);
  assert.match(css, /\.admin-nav\s*\{\s*display:\s*flex;\s*overflow-x:\s*auto/s);
  assert.match(css, /\.workspace-sidebar-nav\s*\{\s*display:\s*flex;\s*overflow-x:\s*auto/s);
});
