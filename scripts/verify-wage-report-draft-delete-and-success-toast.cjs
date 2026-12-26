const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const service = read('apps/api/src/cba/cba.service.ts');
const controller = read('apps/api/src/cba/cba.controller.ts');
const page = read('apps/web/src/components/CbaWorkspace.tsx');
const toast = read('apps/web/src/lib/success-toast.ts');
const viewport = read('apps/web/src/components/SuccessToastViewport.tsx');
const layout = read('apps/web/src/app/layout.tsx');
const css = read('apps/web/src/app/globals.css');

test('Admin can permanently delete the full CBA master and all versions through a protected endpoint', () => {
  assert.match(controller, /@Delete\('masters\/:cbaId'\)[\s\S]*?@Roles\('super_admin', 'seaspan_admin'\)/);
  assert.match(service, /async deleteMaster/);
  assert.match(page, /Delete complete CBA/);
  assert.match(page, /Type the exact CBA title to confirm/);
});

test('Draft version UI presents both Save draft and Delete draft version actions', () => {
  assert.match(page, /Draft actions/);
  assert.match(page, />Save draft</);
  assert.match(page, />Delete draft version</);
  assert.match(page, /async function saveDraftNow/);
  assert.match(page, /async function deleteDraftNow/);
});

test('Admin can download a generated wage-table PDF independently of the uploaded source PDF', () => {
  assert.match(controller, /@Get\('versions\/:versionId\/wage-report\.pdf'\)/);
  assert.match(controller, /this\.cbaService\.getWageReport/);
  assert.match(service, /async getWageReport/);
  assert.match(service, /PDFDocument\.create\(\)/);
  assert.match(service, /SEASPAN  \|  WAGE SCALE REPORT/);
  assert.match(service, /RANK', 'LEVEL', 'EXPERIENCE', \...group\.map/);
  assert.match(page, /Download wage PDF|Wage report PDF/);
});

test('generated wage report can include filtered nationality columns and contains all matching row combinations', () => {
  assert.match(page, /nationalityIds: selectedNationalityIds\.join\(','\)/);
  assert.match(service, /requested\.some\(\(id\) => !available\.has\(id\)\)/);
  assert.match(service, /const rows = \[\.\.\.matrix\.values\(\)\]/);
  assert.match(service, /for \(let index = 0; index < nationalityColumns\.length; index \+= 6\)/);
});

test('report download and print controls are internal-only and become enabled when wage rows exist', () => {
  assert.match(page, /isInternal && <>[\s\S]*?downloadWageReport\(false\)[\s\S]*?downloadWageReport\(true\)/);
  assert.match(page, /disabled=\{busy \|\| components\.length === 0\}/);
  assert.match(page, /window\.open\(url, '_blank'\)/);
});

test('successful API mutations dispatch green toast messages for key CBA activities', () => {
  assert.match(page, /announceApiSuccess\(path, init\?\.method \|\| 'GET'\)/);
  assert.match(toast, /Access settings saved successfully/);
  assert.match(toast, /Access revoked successfully/);
  assert.match(toast, /Wage components saved successfully/);
  assert.match(toast, /Complete CBA deleted/);
  assert.match(toast, /Draft version deleted/);
  assert.match(toast, /Wage report generated/);
});

test('success toast is mounted globally and uses a green success surface', () => {
  assert.match(layout, /<SuccessToastViewport \/>/);
  assert.match(viewport, /seaspan:success/);
  assert.match(viewport, /role="status"/);
  assert.match(css, /\.success-toast[\s\S]*?background:\s*#eaf8f0/);
  assert.match(css, /\.success-toast-icon[\s\S]*?background:\s*#198754/);
});
