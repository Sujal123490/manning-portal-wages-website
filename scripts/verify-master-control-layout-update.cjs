const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
const css = read('apps/web/src/app/globals.css');
const masterHeaderStart = source.indexOf('<div className="wage-panel-heading wage-master-panel-heading">');
const masterHeaderEnd = source.indexOf('</div>\n        <div className="wage-master-nationality-filter">', masterHeaderStart);
const header = source.slice(masterHeaderStart, masterHeaderEnd);
const filterStart = source.indexOf('<div className="wage-master-nationality-filter">');
const filterEnd = source.indexOf('<div className="wage-master-search-row">', filterStart);
const filter = source.slice(filterStart, filterEnd);

test('Master Control page heading omits the explanatory subtitle', () => {
  assert.match(source, /<h1>\{pageCopy\.title\}<\/h1>\{tab !== 'master' && <p>/);
});

test('Master Control panel title and primary actions share one aligned row', () => {
  assert.ok(masterHeaderStart >= 0, 'Master Control heading wrapper exists');
  assert.ok(masterHeaderEnd > masterHeaderStart, 'Master Control heading boundary exists');
  assert.doesNotMatch(header, /<p>/);
  assert.match(header, /<h2>Master Control/);
  assert.match(header, /wage-master-heading-main-row[\s\S]*wage-master-primary-actions[\s\S]*\+ Add Base Total[\s\S]*Save Master Control/);
  assert.match(header, /wage-master-utility-actions[\s\S]*Version History[\s\S]*Export CSV/);
  assert.match(css, /\.wage-master-heading-main-row\s*\{[\s\S]*?justify-content:\s*space-between/);
  assert.match(css, /\.wage-master-utility-actions\s*\{[\s\S]*?grid-template-columns:\s*repeat\(6,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /v0\.7\.9\.79 follow-up — contain Master Control heading/);
});

test('Add and Save actions align together on the right with equal control heights', () => {
  assert.match(css, /\.wage-master-primary-actions\s*\{[\s\S]*?justify-content:\s*flex-end[\s\S]*?gap:\s*10px/);
  assert.match(css, /\.wage-master-primary-actions \.wage-secondary,[\s\S]*?min-height:\s*42px/);
});

test('Nationality selector and Show all action share a compact aligned controls group', () => {
  assert.match(filter, /wage-master-nationality-copy/);
  assert.match(filter, /wage-master-nationality-controls/);
  assert.match(filter, /wage-master-show-all-nationalities/);
  assert.match(css, /\.wage-master-nationality-controls\s*\{[\s\S]*?width:\s*min\(100%,\s*520px\)[\s\S]*?justify-content:\s*flex-end/);
  assert.match(css, /\.wage-master-nationality-controls \.wage-cba-nationality-dropdown-wrap\s*\{[\s\S]*?max-width:\s*380px[\s\S]*?flex:\s*0 1 380px/);
  assert.match(css, /grid-template-columns:\s*minmax\(0,\s*1fr\)\s+max-content\s+14px/);
});

test('Responsive breakpoints stack the header and filter without horizontal overflow', () => {
  assert.match(css, /@media\s*\(max-width:\s*1100px\)[\s\S]*?\.wage-master-utility-actions\s*\{[\s\S]*?grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /@media\s*\(max-width:\s*900px\)[\s\S]*?\.wage-master-nationality-filter\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(css, /@media\s*\(max-width:\s*520px\)[\s\S]*?\.wage-master-utility-actions\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  const finalToolbarRule = [...css.matchAll(/\.wage-master-utility-actions\s*\{([^}]+)\}/gs)].at(-1)?.[1] || '';
  assert.match(finalToolbarRule, /repeat\(auto-fit,\s*minmax\(min\(100%,\s*180px\),\s*1fr\)\)/);
  assert.match(css, /@media\s*\(max-width:\s*520px\)[\s\S]*?max-width:\s*380px/);
});
