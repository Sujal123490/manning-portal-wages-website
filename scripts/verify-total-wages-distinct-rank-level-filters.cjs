const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Total Wages renders independent Rank and Level filters with separate selections', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(workspace, /const \[selectedRanks, setSelectedRanks\] = useState<string\[\] \| null>\(null\)/);
  assert.match(workspace, /wage-total-filter-heading">\s*<strong>Rank<\/strong>/);
  assert.match(workspace, /wage-total-filter-heading">\s*<strong>Level<\/strong>/);
  assert.match(workspace, /const \[selectedLevels, setSelectedLevels\] = useState<string\[\] \| null>\(null\)/);
  assert.match(workspace, /setSelectedRanks\(null\)/);
  assert.match(workspace, /setSelectedRanks\(\[\]\)/);
  assert.match(workspace, /setSelectedLevels\(null\)/);
  assert.match(workspace, /setSelectedLevels\(\[\]\)/);
  assert.match(workspace, /<span>\{item\.name\}<\/span><\/label>/);
  assert.match(workspace, /<span>\{item\.label\}<\/span><\/label>/);
  assert.match(workspace, /params\.set\('rankIds', selectedRanks\.join\(','\) \|\| '__none__'\)/);
  assert.match(workspace, /params\.set\('levelKeys', selectedLevels\.join\(','\) \|\| '__none__'\)/);
  assert.doesNotMatch(workspace, /item\.rank\.name\} · \$\{item\.rankLevel\.levelLabel/);
});

test('Rank-Level API returns a unique rank catalogue and a distinct level catalogue', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  const method = service.slice(service.indexOf('private async getRankLevelWageScale'), service.indexOf('async getArchitectureWageScale'));
  assert.match(method, /const selectedRankIds =/);
  assert.match(method, /const selectedLevelKeys = new Set/);
  assert.match(method, /selectedRankIds\.includes\(String\(item\.rank\.id\)\)/);
  assert.match(method, /selectedLevelKeys\.has\(getDisplayLevelKey\(item\)\)/);
  assert.match(method, /ranks: \[\.\.\.new Map\(visibleRankLevelRows\.map/);
  assert.match(method, /levels: \[\.\.\.new Map\(visibleRankLevelRows\.map/);
  assert.doesNotMatch(method, /label: `\$\{item\.rank\.name\} ·/);
});

test('Legacy Total Wages API supports separate rank IDs and level keys', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  const method = service.slice(service.indexOf('async getArchitectureWageScale'), service.indexOf('async getArchitectureWageReport'));
  assert.match(method, /const selectedRankIds =/);
  assert.match(method, /const selectedLevelKeys = new Set/);
  assert.match(method, /selectedRankIds\.includes\(String\(rate\.rankId\)\)/);
  assert.match(method, /selectedLevelKeys\.has\(rankIndependentLevelKey\(levelLabelForRate\(rate\)\)\)/);
  assert.match(method, /ranks: availableRanks\.map/);
  assert.match(method, /levels: availableLevels\.map/);
});

test('Wage scale and PDF routes accept and forward both separate filter dimensions', () => {
  const controller = read('apps/api/src/cba/cba.controller.ts');
  assert.equal((controller.match(/@Query\('rankIds'\)/g) || []).length >= 2, true);
  assert.equal((controller.match(/@Query\('levelKeys'\)/g) || []).length >= 2, true);
  assert.match(controller, /getArchitectureWageScale\(versionId, nationalityIds, levelIds, experienceIds, request\.user!, rankIds, levelKeys\)/);
  assert.match(controller, /getArchitectureWageReport\(versionId, nationalityIds, levelIds, experienceIds, request\.user!, rankIds, levelKeys\)/);
});

test('Total Wages filter layout prevents horizontal overflow and uses responsive checkbox grids', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /\.wage-total-wages-filters \{ grid-template-columns:/);
  assert.match(css, /\.wage-total-filter-options \{ display:grid !important;/);
  assert.match(css, /overflow-x:hidden !important/);
  assert.match(css, /scrollbar-width:thin/);
  assert.match(css, /@media \(max-width: 1180px\)/);
  assert.match(css, /@media \(max-width: 700px\)/);
});

test('Release package metadata is aligned at v0.7.9.79', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(file)).version, '0.7.9.79');
  }
});
