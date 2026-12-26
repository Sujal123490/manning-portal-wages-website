const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Wage Architecture workspace uses a real desktop grid instead of stacking the full-height sidebar above content', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /\.workspace-shell\s*\{[^}]*display:\s*grid/s);
  assert.match(css, /grid-template-columns:\s*236px\s+minmax\(0,\s*1fr\)/);
  assert.match(css, /\.workspace-shell\s*>\s*\.workspace-sidebar\s*\{[^}]*grid-column:\s*1/s);
  assert.match(css, /\.workspace-shell\s*>\s*\.workspace-main\s*\{[^}]*grid-column:\s*2/s);
  assert.match(css, /@media\s*\(max-width:\s*760px\)[\s\S]*?\.workspace-shell\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
});

test('CBA Register nationalities are shown in a readable overlay dropdown rather than a long inline checkbox row', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const css = read('apps/web/src/app/globals.css');
  assert.match(ui, /<details className="wage-cba-nationality-dropdown">/);
  assert.match(ui, /<summary aria-label="Filter CBAs by nationality">/);
  assert.match(ui, /wage-cba-nationality-menu/);
  assert.match(ui, /wage-cba-nationality-options/);
  assert.match(ui, /setSelectedNationalities\(\[\]\)/);
  assert.doesNotMatch(ui, /wage-filter-multi wage-cba-nationality-filter/);
  assert.match(css, /\.wage-cba-nationality-menu\s*\{[^}]*position:\s*absolute/s);
  assert.match(css, /\.wage-cba-nationality-options label\s*\{[^}]*font-size:\s*13px/s);
  assert.match(css, /\.wage-cba-register-filters\s*\{[^}]*grid-template-columns:[^}]+/s);
});

test('CBA Register status filter remains in the responsive toolbar and cannot force the page wider', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const css = read('apps/web/src/app/globals.css');
  assert.match(ui, /wage-cba-register-filters[\s\S]*?wage-cba-status-filter/);
  assert.match(css, /\.wage-cba-status-filter select\s*\{[^}]*width:\s*100%/s);
  assert.match(css, /@media\s*\(max-width:\s*760px\)[\s\S]*?\.wage-cba-register-filters\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
});
