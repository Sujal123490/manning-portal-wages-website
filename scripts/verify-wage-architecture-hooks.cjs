const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const sourcePath = path.join(__dirname, '..', 'apps/web/src/components/WageArchitectureWorkspace.tsx');
const source = fs.readFileSync(sourcePath, 'utf8');

test('WageArchitectureWorkspace executes all hooks before its loading return', () => {
  const loadingReturn = source.indexOf("if (loading) return <div className=\"wage-loading\"");
  assert.notEqual(loadingReturn, -1, 'loading guard must exist');

  const hookCalls = [...source.matchAll(/\buse(?:Effect|State|Memo|Callback|Ref|LayoutEffect|Reducer|Context|Id|Transition|DeferredValue|SyncExternalStore)\s*\(/g)];
  assert.ok(hookCalls.length > 0, 'expected React hooks in the workspace');

  const hooksAfterLoadingReturn = hookCalls.filter((match) => match.index > loadingReturn);
  assert.equal(
    hooksAfterLoadingReturn.length,
    0,
    `all hooks must appear before the loading return; found ${hooksAfterLoadingReturn.length} hook(s) after it`,
  );
});
