const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('reference design tokens and table/form primitives are present', () => {
  const css = read('apps/web/src/app/globals.css');
  for (const token of ['--navy: #102b46', '--accent: #2876b8', '--canvas: #f4f7fa', '--r-lg: 12px', '--shadow-sm:', '--focus:']) assert.ok(css.includes(token), `missing ${token}`);
  for (const selector of ['.admin-table th', '.admin-table tbody tr:hover', '.cba-table th', '.fpd-table th', '.pager', '.pager-info', '.pager-controls']) assert.ok(css.includes(selector), `missing ${selector}`);
  assert.match(css, /overflow-x:\s*hidden/);
  assert.match(css, /\.table-wrap[^\{]*\{[^}]*overflow-x:\s*auto/s);
});

test('shared pagination offers required page sizes, labels, keyboard-safe controls and page navigation', () => {
  const component = read('apps/web/src/components/ClientPagination.tsx');
  for (const text of ['[10, 25, 50]', 'Showing', 'Previous', 'Next', 'aria-current=', 'Rows per page']) assert.ok(component.includes(text), `missing ${text}`);
  assert.match(component, /onPageSizeChange\(Number\(event\.target\.value\)\);\s*onPageChange\(1\)/);
});

test('admin list screens paginate already-loaded arrays', () => {
  const page = read('apps/web/src/app/admin/page.tsx');
  for (const token of ['paginatedOrganisations.map', 'paginatedUsers.map', 'paginatedInvitations.map', 'paginatedAccessReviewUsers.map', 'AuditList items={paginatedAuditLogs}', 'setUsersPage(1)', 'setOrganisationPage(1)', 'ClientPagination']) assert.ok(page.includes(token), `missing ${token}`);
  assert.ok(!page.includes('api(`/admin/users?page='), 'pagination should remain client-side');
  assert.ok(!page.includes('api(`/admin/organisations?page='), 'pagination should remain client-side');
});

test('CBA register paginates locally and resets when text/status filters change', () => {
  const page = read('apps/web/src/components/CbaWorkspace.tsx');
  assert.ok(page.includes('paginatedRows.map'));
  assert.ok(page.includes('pageSizeOptions={[10, 25, 50]}'));
  assert.match(page, /setSearch\(event\.target\.value\);\s*setRegisterPage\(1\)/);
  assert.match(page, /setStatusFilter\(event\.target\.value\);\s*setRegisterPage\(1\)/);
});

test('FPD PDF versions paginate client-side and the removed text-index search has no UI', () => {
  const page = read('apps/web/src/app/fpd/page.tsx');
  assert.ok(page.includes('paginatedManuals.map'));
  assert.ok(page.includes('ClientPagination className=\"fpd-manual-pagination\"'));
  assert.ok(!page.includes('loadMoreResults'));
  assert.ok(!page.includes('Load more results'));
  assert.ok(!page.includes('setResultOffset'));
  assert.ok(!page.includes('/fpd/manuals/search'));
});

test('all requested responsive checkpoints are supported without document-level horizontal scrolling', () => {
  const css = read('apps/web/src/app/globals.css');
  for (const width of [1100, 1050, 900, 800, 760, 480, 390]) assert.ok(css.includes(`max-width:${width}px`) || css.includes(`max-width: ${width}px`), `missing responsive checkpoint ${width}`);
  assert.match(css, /\.admin-nav\s*\{[^}]*overflow-x:\s*auto/s);
  assert.match(css, /\.cba-table-wrap[^\{]*\{[^}]*overflow-x:\s*auto/s);
  assert.match(css, /\.fpd-table-wrap[^\{]*\{[^}]*overflow-x:\s*auto/s);
});
