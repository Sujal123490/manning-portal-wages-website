const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '../apps/web/src/app/globals.css'), 'utf8');
const component = fs.readFileSync(path.join(__dirname, '../apps/web/src/components/WageArchitectureWorkspace.tsx'), 'utf8');

test('responsive CBA schedule preserves the correct first four columns', () => {
  const rankWidth = css.match(/\.wage-cba-level-schedule th:nth-child\(2\),\s*\.wage-cba-level-schedule td:nth-child\(2\)\s*\{([^}]+)\}/);
  const levelWidth = css.match(/\.wage-cba-level-schedule th:nth-child\(3\),\s*\.wage-cba-level-schedule td:nth-child\(3\)\s*\{([^}]+)\}/);
  assert.ok(rankWidth, 'Rank column rule exists');
  assert.ok(levelWidth, 'Level column rule exists');
  assert.match(rankWidth[1], /min-width:\s*210px/);
  assert.match(levelWidth[1], /min-width:\s*92px/);
  assert.doesNotMatch(css, /wage-cba-level-schedule th:first-child,\s*\.wage-cba-level-schedule td:first-child\s*\{\s*min-width:\s*148px/);
});

test('long rank labels wrap inside the Rank cell and cannot overlap Level', () => {
  const rankLabel = css.match(/\.wage-cba-level-schedule td:nth-child\(2\) strong\s*\{([^}]+)\}/);
  assert.ok(rankLabel, 'Rank label rule exists');
  assert.match(rankLabel[1], /max-width:\s*100%/);
  assert.match(rankLabel[1], /white-space:\s*normal\s*!important/);
  assert.match(rankLabel[1], /overflow-wrap:\s*anywhere/);
  assert.match(component, /if \(column\.id === 'rank'\) return <td[\s\S]*?<strong>\{level\.rankName\}<\/strong>/);
});
