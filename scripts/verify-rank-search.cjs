const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const page = read('apps/web/src/components/CbaWorkspace.tsx');
const pkg = JSON.parse(read('package.json'));

test('rank search state is maintained independently from CBA register search', () => {
  assert.match(page, /const \[rankSearch, setRankSearch\] = useState\(''\)/);
  assert.match(page, /const \[search, setSearch\] = useState\(''\)/);
});

test('admin wage rows are filtered by rank display name and rank code', () => {
  assert.match(page, /const filteredComponentRows = useMemo\(\(\) => \{/);
  assert.match(page, /const rankName = component\.rankName \|\| rank\?\.name \|\| ''/);
  assert.match(page, /const rankCode = component\.rankCode \|\| rank\?\.code \|\| ''/);
  assert.match(page, /`\$\{rankName\} \$\{rankCode\}`\.toLocaleLowerCase\(\)\.includes\(term\)/);
});

test('filtering retains original row indexes so edits apply to the correct wage record', () => {
  assert.match(page, /components\.map\(\(component, index\) => \(\{ component, index \}\)\)/);
  assert.match(page, /return filteredComponentRows\.slice\(start, start \+ componentPageSize\)/);
});

test('rank search is only displayed to internal users and is accessible', () => {
  assert.match(page, /\{isInternal && components\.length > 0 && <form className="cba-wage-filter-toolbar"/);
  assert.match(page, /aria-label="Search wage rows by rank"/);
  assert.match(page, /placeholder="Search by rank \(e\.g\. Master, Chief Engineer\)/);
});

test('search resets pagination and the clear action restores all wage rows', () => {
  assert.match(page, /setRankSearch\(rankSearchDraft\); setComponentPage\(1\)/);
  assert.match(page, /setRankSearchDraft\(''\); setRankSearch\(''\); setComponentPage\(1\)/);
});

test('pagination counts and page ranges use filtered rows rather than all components', () => {
  assert.match(page, /Math\.ceil\(filteredComponentRows\.length \/ componentPageSize\)/);
  assert.match(page, /Math\.min\(currentComponentPage \* componentPageSize, filteredComponentRows\.length\)/);
  assert.match(page, /of \{filteredComponentRows\.length\} wage rows/);
});

test('empty search results provide a clear-search recovery action', () => {
  assert.match(page, /components\.length > 0 && filteredComponentRows\.length === 0/);
  assert.match(page, /No wage rows match this rank/);
  assert.match(page, /Clear rank search/);
});

test('rank search resets when a different CBA version is opened', () => {
  assert.match(page, /setComponents\(hydratedComponents\);\s*setComponentPage\(1\);\s*setRankSearch\(''\)/);
});

test('rank-search regression suite is included in npm test', () => {
  assert.match(pkg.scripts.test, /test:rank-search/);
  assert.equal(pkg.scripts['test:rank-search'], 'node --test scripts/verify-rank-search.cjs');
});
