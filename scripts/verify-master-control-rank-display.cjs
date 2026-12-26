const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
const cba = read('apps/web/src/components/CbaWorkspace.tsx');
const css = read('apps/web/src/app/globals.css');

test('Total Wages shows the human-readable rank name without exposing rank codes or internal identifiers beneath it', () => {
  const totalWagesStart = workspace.indexOf("{tab === 'wage-scale' && <section");
  const totalWagesEnd = workspace.indexOf('{createOpen &&', totalWagesStart);
  assert.ok(totalWagesStart >= 0 && totalWagesEnd > totalWagesStart, 'Total Wages section exists');
  const totalWages = workspace.slice(totalWagesStart, totalWagesEnd);
  assert.match(totalWages, /<strong>\{row\.rankName\}<\/strong>/);
  assert.doesNotMatch(totalWages, /<small>\{row\.rankCode\}<\/small>/);
  assert.doesNotMatch(totalWages, /<small>\{row\.rankId\}<\/small>/);
});

test('CBA wage comparison and partner-visible component rows do not print rank codes beneath the rank name', () => {
  assert.doesNotMatch(cba, /<td><strong>\{row\.rankName\}<\/strong><small>\{row\.rankCode\}<\/small><\/td>/);
  assert.doesNotMatch(cba, /<small>\{component\.rankCode \|\| ranks\.find/);
  // Rank codes remain available for searching and data export; only visible secondary labels are removed.
  assert.match(cba, /const rankCode = component\.rankCode \|\| rank\?\.code \|\| ''/);
  assert.match(cba, /rank\?\.code \|\| component\.rankCode \|\| ''/);
});

test('Master Control title and utility actions wrap within their panel at compact viewports', () => {
  assert.match(css, /\.wage-master-panel-heading,\s*\.wage-master-heading-main-row,\s*\.wage-master-heading-title,\s*\.wage-master-utility-actions\s*\{[^}]*max-width:\s*100%/s);
  assert.match(css, /\.wage-master-panel-heading \.wage-master-heading-title h2\s*\{[^}]*white-space:\s*normal[^}]*overflow-wrap:\s*anywhere/s);
  const toolbarRules = [...css.matchAll(/\.wage-master-utility-actions\s*\{([^}]*)\}/gs)];
  assert.ok(toolbarRules.length > 0);
  const effectiveRule = toolbarRules.at(-1)[1];
  assert.match(effectiveRule, /auto-fit/);
  const buttonRules = [...css.matchAll(/\.wage-master-utility-actions\s*>\s*\*\s*\{([^}]*)\}/gs)];
  assert.ok(buttonRules.length > 0);
  const effectiveButtonRule = buttonRules.at(-1)[1];
  assert.match(effectiveButtonRule, /white-space:\s*normal !important/);
  assert.match(effectiveButtonRule, /overflow-wrap:\s*anywhere/);
});
