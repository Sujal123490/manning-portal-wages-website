const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

test('CBA editor uses the reference metadata toolbar and same-CBA version selector', () => {
  const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(source, /wage-cba-editor-toolbar/);
  assert.match(source, /CBA<select aria-label="Select CBA version"/);
  assert.match(source, /Applicable Nationalities/);
  assert.match(source, /Effective From/);
  assert.match(source, />Edit in new version<\/button>/);
  assert.match(source, /String\(version\.cbaId\) === String\(viewDetail\.cbaId\)/);
});

test('Rank Register is a compact summary and level editor is expandable', () => {
  const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  for (const header of ['Level Names', 'Description (per Level)', 'Status', 'Actions']) assert.ok(source.includes(header));
  assert.match(source, /wage-rank-register-summary/);
  assert.match(source, /expandedRankId === rank\.id/);
  assert.match(source, /Manage Levels/);
  assert.match(source, /rankAddOpen && canManage/);
});

test('Nationality Register uses the reference numbered table and add modal', () => {
  const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(source, /wage-nationality-register-table/);
  assert.match(source, /wage-in-use yes/);
  assert.match(source, /nationalityAddOpen && canAdminister/);
  assert.match(source, /Copy Base Totals from \(optional\)/);
});

test('Sidebar shows CBA management only to internal roles and Total Wages to partners', () => {
  const source = read('apps/web/src/components/WorkspaceSidebar.tsx');
  assert.match(source, /label: 'CBA Register'/); // internal-only wage module definition
  assert.match(source, /label: 'Master Control'/); // internal-only wage module definition
  assert.match(source, /const showPartnerWageModule = partnerPreview \|\| roles\.some/);
  assert.match(source, /showAdminModules \? <div className=\{`workspace-sidebar-group/);
  assert.match(source, /showAdminModules && <>[\s\S]*?Reports &amp; Exports/);
  assert.match(source, /Partner workspace/);
  assert.match(source, /Sign out/);
});

test('Reference typography, canvas, tables, register dialogs and toolbar styling are defined', () => {
  const css = read('apps/web/src/app/globals.css');
  const layout = read('apps/web/src/app/layout.tsx');
  assert.match(layout, /next\/font\/google/);
  assert.ok(css.includes('--font: var(--font-inter)'), 'missing self-hosted Inter font variable');
  assert.ok(!css.includes('fonts.googleapis.com') && !css.includes('fonts.gstatic.com'), 'remote font stylesheet should not be required');
  for (const token of [
    '.workspace-sidebar',
    '.wage-rank-register-summary',
    '.wage-nationality-register-table',
    '.wage-register-modal',
    '.wage-cba-editor-toolbar',
    '.wage-cba-level-schedule th:nth-last-child(2)',
  ]) assert.ok(css.includes(token), `missing reference style token ${token}`);
});
