const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
const css = read('apps/web/src/app/globals.css');
const api = read('apps/api/src/cba/cba.service.ts');

test('Master Control nationality popover stays aligned inside the viewport', () => {
  const rules = css.slice(css.lastIndexOf('v0.7.9.63 — keep the Master Control nationality menu'));
  assert.match(rules, /left:\s*auto\s*!important/);
  assert.match(rules, /right:\s*0\s*!important/);
  assert.match(rules, /max-width:\s*calc\(100vw - 32px\)/);
  assert.match(rules, /grid-template-columns:\s*minmax\(0, 1fr\) auto auto/);
  assert.match(rules, /@media \(max-width: 440px\)/);
});

test('Master Control empty nationality and standard totals default to zero', () => {
  assert.match(ui, /standardBaseTotal: standardTotals\.get\(String\(level\.id\)\) \?\? '0'/);
  assert.match(ui, /totals\.get\(`\$\{level\.id\}\|\$\{nationality\.id\}`\) \?\? '0'/);
  assert.match(ui, /const masterVisibleNationalities = masterNationalityFilter === null/);
  assert.match(ui, /A changed nationality Base Total creates a Draft for every ordinary CBA linked to that nationality/);
  assert.match(ui, /placeholder="0" value=\{row\.standardBaseTotal \?\? '0'\}/);
  assert.match(ui, /Number\(row\.baseTotals\?\.\[n\.id\] \?\? 0\) !== 0/);
  assert.match(ui, /Number\(row\.standardBaseTotal \?\? 0\) !== 0/);
});

test('Master Control saves only dirty nationality and standard cells', () => {
  const save = ui.slice(ui.indexOf('const saveRankLevelMasterControl = async () => {'), ui.indexOf('const addRankLevel = async'));
  assert.match(save, /masterDirtyNationalityKeys/);
  assert.match(save, /masterDirtyStandardKeys/);
  assert.match(save, /if \(!dirtyNationalityKeys\.length && !dirtyStandardKeys\.length\)/);
  assert.match(save, /values\[nationalityId\] = raw === '' \|\| raw === null \|\| raw === undefined \? '0' : raw/);
  assert.match(save, /setRankLevelMasterRows/);
  assert.doesNotMatch(save, /refreshCatalogue|refreshMasterControlGrid|\/cba\/architecture['"`]/);
});

test('Master Control save action shows pending status and locks edited inputs', () => {
  assert.match(ui, /busy \? 'Saving…' : 'Save Master Control'/);
  assert.match(ui, /disabled=\{!canManage \|\| busy\}/);
});

test('API persists missing and cleared totals as zero', () => {
  const method = api.slice(api.indexOf('async saveRankLevelBaseTotals('), api.indexOf('async deleteRankLevelBaseTotal('));
  assert.match(method, /\? '0\.00' : checkedMoney\(raw/);
  assert.match(method, /\? '0\.00' : checkedMoney\(item\.baseTotal/);
});

test('API uses batched upserts rather than per-cell read/update queries', () => {
  const method = api.slice(api.indexOf('async saveRankLevelBaseTotals('), api.indexOf('async deleteRankLevelBaseTotal('));
  assert.match(method, /for \(let offset = 0; offset < valuesToSave\.length; offset \+= 500\)/);
  assert.match(method, /onConflictDoUpdate\(/);
  assert.match(method, /masterControlBaseTotals\.rankLevelId, masterControlBaseTotals\.nationalityId/);
  assert.match(method, /for \(let offset = 0; offset < standardValuesToSave\.length; offset \+= 500\)/);
  assert.match(method, /masterControlStandardBaseTotals\.rankLevelId/);
  assert.doesNotMatch(method, /for \(const item of valuesToSave\)\s*\{\s*const \[existing\]/);
});
