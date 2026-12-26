const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'apps/web/src/app/globals.css'), 'utf8');
const cbaPage = fs.readFileSync(path.join(root, 'apps/web/src/components/CbaWorkspace.tsx'), 'utf8');
const fpdPage = fs.readFileSync(path.join(root, 'apps/web/src/app/fpd/page.tsx'), 'utf8');
const adminPage = fs.readFileSync(path.join(root, 'apps/web/src/app/admin/page.tsx'), 'utf8');

test('UI stylesheet keeps balanced CSS blocks', () => {
  assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length);
});

test('reference UI tokens, readable tables, consistent forms and responsive breakpoints are present', () => {
  for (const selector of [
    '--navy: #102b46', '--accent: #2876b8', '--canvas: #f4f7fa', '--r-lg: 12px',
    '.admin-shell { min-height: 100vh; display: grid; grid-template-columns: 256px',
    '.admin-table td, .cba-table td, .fpd-table td { padding: 14px 16px',
    '.form-input:focus { border-color:', '@media (max-width: 760px)', '@media (max-width: 480px)',
    '@media (prefers-reduced-motion: reduce)',
  ]) assert.ok(css.includes(selector), `Missing expected UI rule: ${selector}`);
});

test('Existing authentication, CBA, FPD and Admin screen workflows remain present', () => {
  assert.match(cbaPage, /Import Excel|Import workbook|Workbook/i);
  assert.match(fpdPage, /Search|manual/i);
  assert.match(adminPage, /organisations|Organisations/);
});

test('Session watermark remains non-interactive and dense repeat styling is retained', () => {
  assert.match(css, /\.session-watermark\s*\{[^}]*pointer-events:\s*none/s);
  assert.match(css, /\.session-watermark-pattern\s*\{[^}]*display:\s*grid/s);
  assert.match(css, /\.spdf-page-watermark\s*\{[^}]*pointer-events:\s*none/s);
});

test('CBA register renders client-side pagination for filtered results with 10/25/50 page sizes', () => {
  assert.match(cbaPage, /const \[registerPage, setRegisterPage\] = useState\(1\)/);
  assert.match(cbaPage, /const \[registerPageSize, setRegisterPageSize\] = useState\(10\)/);
  assert.match(cbaPage, /filteredRows\.slice\(start, start \+ registerPageSize\)/);
  assert.match(cbaPage, /paginatedRows\.map\(\(row\)/);
  assert.match(cbaPage, /pageSizeOptions=\{\[10, 25, 50\]\}/);
  assert.match(cbaPage, /setSearch\(event\.target\.value\); setRegisterPage\(1\)/);
  assert.match(cbaPage, /setStatusFilter\(event\.target\.value\); setRegisterPage\(1\)/);
});

 test('CBA component table retains responsive bordered wrapper, row pagination and fixed columns', () => {
  assert.match(css, /\.cba-components-table\s*\{[^}]*table-layout:\s*fixed/s);
  assert.match(css, /\.cba-components-table-wrap[^\{]*\{[^}]*overflow-x:\s*auto/s);
  assert.match(cbaPage, /paginatedComponents\.map\(\(\{ component, index \}\)/);
  assert.match(cbaPage, /cba-component-pagination/);
});
