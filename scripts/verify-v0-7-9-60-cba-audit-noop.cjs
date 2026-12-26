const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const service = read('apps/api/src/cba/cba.service.ts');
const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
const rootPackage = JSON.parse(read('package.json'));
const apiPackage = JSON.parse(read('apps/api/package.json'));
const webPackage = JSON.parse(read('apps/web/package.json'));

test('unchanged incomplete cells are treated as unchanged, not audit events', () => {
  assert.match(service, /const bothIncomplete = before === null && after === null/);
  assert.match(service, /const sameSavedValue = bothRowsExist && \(bothIncomplete \|\| sameNumericValue\)/);
  assert.match(service, /if \(sameSavedValue\) \{\s*changeType = 'unchanged'/);
  assert.match(service, /const changed = changeType !== 'unchanged'/);
});

test('numeric values compare at currency precision', () => {
  assert.match(service, /beforeNumberForEquality\.toFixed\(2\) === afterNumberForEquality\.toFixed\(2\)/);
  assert.match(service, /Number\.isFinite\(beforeNumberForEquality\)/);
  assert.match(service, /Number\.isFinite\(afterNumberForEquality\)/);
});

test('changed-only filtering excludes unchanged incomplete cells', () => {
  assert.match(workspace, /\(!changedValuesOnly \|\| item\.changed\)/);
  assert.match(service, /filters\.changedValuesOnly === false \|\| item\.changed/);
});

test('Admin can explicitly close the version history panel and return to the wage schedule', () => {
  assert.match(workspace, /const \[cbaVersionHistoryOpen, setCbaVersionHistoryOpen\] = useState\(false\)/);
  assert.match(workspace, /setCbaVersionHistoryOpen\(true\)/);
  assert.match(workspace, /cbaVersionHistoryOpen && <section id="cba-version-history"/);
  assert.match(workspace, /aria-label="Close version history"/);
  assert.match(workspace, /setCbaVersionHistoryOpen\(false\)[\s\S]{0,180}setCbaEditorTab\('schedule'\)/);
});

test('release manifests are aligned', () => {
  for (const pkg of [rootPackage, apiPackage, webPackage]) assert.equal(pkg.version, '0.7.9.79');
});
