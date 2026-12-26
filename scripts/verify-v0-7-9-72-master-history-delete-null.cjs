const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

 test('Master Control snapshot delete action narrows the selected history item once', () => {
  const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(source, /const selectedMasterControlHistoryVersionId = masterControlHistorySnapshot\?\.version\?\.id;/);
  assert.match(source, /const selectedMasterControlHistoryVersion: AnyRow \| undefined = selectedMasterControlHistoryVersionId/);
  assert.match(source, /masterControlHistory\.find\(\(item: AnyRow\) => String\(item\.id\) === String\(selectedMasterControlHistoryVersionId\)\)/);
  assert.match(source, /canAdministerView && selectedMasterControlHistoryVersion\?\.canDelete/);
  assert.match(source, /const version = selectedMasterControlHistoryVersion; if \(version\?\.canDelete\) requestDeleteMasterControlVersion\(version\);/);
  assert.doesNotMatch(source, /requestDeleteMasterControlVersion\(masterControlHistory\.find\(/);
});

test('release manifests align at v0.7.9.79', () => {
  for (const relative of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(relative)).version, '0.7.9.79', `${relative} version mismatch`);
  }
});
