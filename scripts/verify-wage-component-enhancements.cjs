const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const page = read('apps/web/src/components/CbaWorkspace.tsx');
const service = read('apps/api/src/cba/cba.service.ts');
const controller = read('apps/api/src/cba/cba.controller.ts');
const css = read('apps/web/src/app/globals.css');

test('wage components use a paged slice rather than rendering every row', () => {
  assert.match(page, /const \[componentPage, setComponentPage\] = useState\(1\)/);
  assert.match(page, /const \[componentPageSize, setComponentPageSize\] = useState\(10\)/);
  assert.match(page, /filteredComponentRows\.slice\(start, start \+ componentPageSize\)/);
  assert.match(page, /paginatedComponents\.map\(\(\{ component, index \}\)/);
});

test('wage table offers page-size selection and row-range summary', () => {
  assert.match(page, /Rows per page/);
  assert.match(page, /<option value=\{10\}>10<\/option><option value=\{25\}>25<\/option><option value=\{50\}>50<\/option>/);
  assert.match(page, /Showing \{\(currentComponentPage - 1\) \* componentPageSize \+ 1\}/);
  assert.match(page, /Previous/);
  assert.match(page, />Next</);
});

test('wage table columns have fixed proportions and compact row spacing', () => {
  assert.match(page, /<colgroup>/);
  assert.match(css, /\.cba-components-table\s*\{[^}]*table-layout:\s*fixed/s);
  assert.match(css, /\.cba-components-table\.is-editable \.wage-col-actions/);
  assert.match(css, /\.cba-components-table td\s*\{[^}]*padding:\s*13px 14px/s);
});

test('existing version reopen endpoint is limited to Super Admin and Seaspan Admin', () => {
  assert.match(controller, /@Post\('versions\/:versionId\/reopen-for-editing'\)\s*@Roles\('super_admin', 'seaspan_admin'\)/);
  assert.match(service, /async reopenVersionForEditing[\s\S]*?this\.assertRole\(actor, \['super_admin', 'seaspan_admin'\]\)/);
});

test('reopen requires a reason of at least 20 characters', () => {
  assert.match(service, /reason\.length < 20/);
  assert.match(page, /reopenReason\.trim\(\)\.length < 20/);
});

test('reopening edits the same version and returns it to Draft', () => {
  const method = service.slice(service.indexOf('async reopenVersionForEditing'), service.indexOf('async replaceComponents'));
  assert.match(method, /status: 'draft'/);
  assert.match(method, /sameVersionRetained: true/);
  assert.match(method, /partnerAssignmentsRetained: true/);
  assert.match(method, /cba\.version_reopened_for_editing/);
});

test('reopening clears workflow approval and publication markers', () => {
  const method = service.slice(service.indexOf('async reopenVersionForEditing'), service.indexOf('async replaceComponents'));
  for (const field of ['submittedAt', 'submittedBy', 'approvedBy', 'approvedAt', 'publishedAt']) {
    assert.match(method, new RegExp(`${field}: null`));
  }
});

test('actual component replacement remains Draft-only after the reopen flow', () => {
  const method = service.slice(service.indexOf('async replaceComponents'), service.indexOf('async previewComponentsImport'));
  assert.match(method, /if \(row\.version\.status !== 'draft'\)/);
  assert.match(method, /Wage components can only be changed while the version is in draft/);
});

test('published-only partner visibility is preserved', () => {
  assert.match(service, /latestPublishedByCba/);
  assert.match(service, /latestPublishedByCba\.values\(\)\]\.filter\(\(row: any\) => permitted\.has/);
});
