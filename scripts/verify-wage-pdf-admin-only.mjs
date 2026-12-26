import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const webRequire = createRequire(new URL('../apps/web/package.json', import.meta.url));
const { createElement } = webRequire('react');
const { renderToStaticMarkup } = webRequire('react-dom/server');
import AdminOnlyWagePdfAction from '../apps/web/src/components/AdminOnlyWagePdfAction.ts';
import { hasWagePdfAdminRole } from '../apps/web/src/lib/wage-pdf-permissions.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const render = (roles) => renderToStaticMarkup(createElement(
  AdminOnlyWagePdfAction,
  { roles },
  createElement('button', { 'data-testid': 'download-wage-pdf' }, 'Download Wage PDF'),
));

for (const role of ['super_admin', 'seaspan_admin']) {
  test(`frontend renders the Wage PDF button for Admin role ${role}`, () => {
    assert.equal(hasWagePdfAdminRole([role]), true);
    assert.match(render([role]), /data-testid="download-wage-pdf"/);
    assert.match(render([role]), /Download Wage PDF/);
  });
}

for (const [accountType, role] of [
  ['real Manning Partner administrator', 'partner_admin'],
  ['real Manning Partner user', 'partner_user'],
  ['demo Manning Partner administrator', 'partner_admin'],
  ['demo Manning Partner user', 'partner_user'],
  ['Wage Scale Editor', 'wage_scale_editor'],
  ['Wage Scale Approver', 'wage_scale_approver'],
  ['unknown role', 'not_a_portal_role'],
]) {
  test(`frontend omits the Wage PDF button from the DOM for ${accountType}`, () => {
    assert.equal(hasWagePdfAdminRole([role]), false);
    assert.equal(render([role]), '');
  });
}

test('frontend denies by default when roles are absent or empty', () => {
  assert.equal(render(undefined), '');
  assert.equal(render(null), '');
  assert.equal(render([]), '');
});

test('CBA workspace wraps wage-report, print-wage and full-CBA PDF actions and guards their handlers', () => {
  const source = read('apps/web/src/components/CbaWorkspace.tsx');
  assert.match(source, /async function downloadWageReport\(printAfterDownload = false\)\s*\{\s*if \(!isWagePdfAdmin \|\| !selected\) return;/);
  assert.match(source, /async function downloadFullCbaPdf\(\)\s*\{\s*if \(!selected \|\| !isWagePdfAdmin\) return;/);
  assert.match(source, /<AdminOnlyWagePdfAction roles=\{roles\}>[\s\S]*?Wage report PDF[\s\S]*?Print wage table[\s\S]*?<\/AdminOnlyWagePdfAction>/);
  assert.match(source, /<AdminOnlyWagePdfAction roles=\{roles\}>[\s\S]*?Download wage PDF[\s\S]*?Print wages[\s\S]*?Download full CBA PDF[\s\S]*?<\/AdminOnlyWagePdfAction>/);
});

test('Wage Architecture workspace wraps every PDF export and guards every PDF handler', () => {
  const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(source, /if \(format === 'pdf' && !canAdminister\) return;/);
  assert.match(source, /if \(\(format === 'pdf' && !canAdminister\)[\s\S]*?return;/);
  assert.match(source, /if \(!canAdminister \|\| !selectedVersionId\) return;/);
  assert.match(source, /<AdminOnlyWagePdfAction roles=\{me\?\.roles\}>[\s\S]*?Download Wage Table PDF[\s\S]*?<\/AdminOnlyWagePdfAction>/);
  assert.match(source, /<AdminOnlyWagePdfAction roles=\{me\?\.roles\}>[\s\S]*?Export PDF[\s\S]*?<\/AdminOnlyWagePdfAction>/);
  assert.match(source, /<AdminOnlyWagePdfAction roles=\{me\?\.roles\}>[\s\S]*?Full CBA PDF[\s\S]*?<\/AdminOnlyWagePdfAction>/);
  assert.match(source, /<AdminOnlyWagePdfAction roles=\{me\?\.roles\}>[\s\S]*?Total Wage PDF[\s\S]*?<\/AdminOnlyWagePdfAction>/);
  assert.match(source, /<AdminOnlyWagePdfAction roles=\{me\?\.roles\}>[\s\S]*?Print full CBA PDF[\s\S]*?<\/AdminOnlyWagePdfAction>/);
  assert.match(source, /const downloadReportFile = async[\s\S]*?if \(format === 'pdf' && !canAdminister\) return;/);
  assert.match(source, /const downloadCbaVersionComparison = async[\s\S]*?format === 'pdf' && !canAdminister/);
  assert.match(source, /const downloadCbaTable = async[\s\S]*?format === 'pdf' && !canAdminister/);
});

test('non-PDF CSV exports and partner wage viewing remain separate from PDF permission checks', () => {
  const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(source, /if \(format === 'pdf' && !canAdminister\) return;/);
  assert.match(source, /downloadReportFile\(version, 'csv', 'cba'\)/);
  assert.match(source, /getArchitectureWageScale|wage-scale/);
});
