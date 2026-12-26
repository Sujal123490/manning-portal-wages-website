const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');

test('Master Control save response map has explicit string and AnyRow generic types', () => {
  assert.match(workspace, /const standardByLevel = new Map<string, AnyRow>\(\)/);
  assert.match(workspace, /for \(const item of \(result\.updatedStandardRows \|\| \[\]\) as AnyRow\[\]\)/);
  assert.match(workspace, /standardByLevel\.set\(String\(item\.rankLevelId\), item\)/);
  assert.match(workspace, /standardByLevel\.get\(String\(row\.id\)\)/);
  assert.match(workspace, /standard\.baseTotal \?\? '0\.00'/);
});

test('release manifests and backup exports identify v0.7.9.79', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(file)).version, '0.7.9.79', `${file} version mismatch`);
  }
  assert.match(workspace, /portalVersion: '0\.7\.9\.79'/);
});
