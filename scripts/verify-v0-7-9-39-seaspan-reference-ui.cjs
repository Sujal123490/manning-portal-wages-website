const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

test('global Seaspan masthead uses the shared logo, account controls and Admin partner preview', () => {
  const topbar = read('apps/web/src/components/WorkspaceTopbar.tsx');
  assert.match(topbar, /SeaspanLogo/);
  assert.match(topbar, /Seafarer Wage \/ CBA Portal/);
  assert.match(topbar, /View as:/);
  assert.match(topbar, /Exit Partner Preview/);
  assert.match(topbar, /Admin workspace/);
});

test('workspace sidebar follows the reference hierarchy and navigates all wage modules', () => {
  const sidebar = read('apps/web/src/components/WorkspaceSidebar.tsx');
  for (const text of ['Overview', 'CBA Wage Scales', 'Master Control', 'CBA Register', 'Wage Scale', 'Rank Register', 'Nationality Register', 'Users &amp; Access', 'Reports &amp; Exports', 'FPD Manual']) assert.ok(sidebar.includes(text), `missing navigation label: ${text}`);
  assert.match(sidebar, /\/wage-scale\?tab=cbas/);
  assert.match(sidebar, /onModuleNavigate/);
});

test('Admin and Partner CBA tabs render the correct module set and use the shared page design', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(workspace, /<WorkspaceTopbar/);
  assert.match(workspace, /<WorkspaceSidebar/);
  assert.match(workspace, /<h1>\{pageCopy\.title\}<\/h1>/);
  assert.match(workspace, /!internal \|\| previewPartnerOrgId/);
  assert.match(workspace, /navigateTab\(item\.id\)/);
  assert.match(workspace, /setTab\(initialTab\)/);
});

test('All portal entry points share the Seaspan mark instead of placeholder S text', () => {
  const files = [
    'apps/web/src/app/page.tsx', 'apps/web/src/app/dashboard/page.tsx',
    'apps/web/src/app/forgot-password/page.tsx', 'apps/web/src/app/reset-password/page.tsx',
    'apps/web/src/app/accept-invitation/page.tsx', 'apps/web/src/app/admin/page.tsx',
    'apps/web/src/app/fpd/page.tsx', 'apps/web/src/components/CbaWorkspace.tsx',
  ];
  for (const file of files) assert.match(read(file), /SeaspanLogo/ , `${file} does not use the supplied Seaspan wordmark`);
  const logo = read('apps/web/src/components/SeaspanLogo.tsx');
  assert.match(logo, /src="\/seaspan-logo\.webp"/);
  assert.ok(fs.existsSync(path.join(root, 'apps/web/public/seaspan-logo.webp')));
  assert.ok(fs.existsSync(path.join(root, 'apps/web/src/app/icon.svg')));
});

test('Reference-aligned layout includes fixed navy masthead/sidebar and readable wage tables', () => {
  const css = read('apps/web/src/app/globals.css');
  for (const token of ['.seaspan-workspace-topbar', '.workspace-shell', '.workspace-sidebar', '.wage-cba-level-schedule', '.wage-table thead th', '.wage-currency-input', 'font-variant-numeric: tabular-nums']) assert.ok(css.includes(token), `missing style token: ${token}`);
});

test('Package versions are aligned for v0.7.9.79', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(file)).version, '0.7.9.79');
  }
});
