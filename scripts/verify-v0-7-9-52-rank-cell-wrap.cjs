const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'apps/web/src/app/globals.css'), 'utf8');
const source = fs.readFileSync(path.join(root, 'apps/web/src/components/WageArchitectureWorkspace.tsx'), 'utf8');

test('Long rank labels wrap within their own fixed-width cell', () => {
  assert.match(css, /\.wage-cba-level-schedule td:nth-child\(2\)\s*\{[^}]*width:\s*230px[^}]*white-space:\s*normal !important[^}]*overflow:\s*hidden/s);
  assert.match(css, /\.wage-cba-level-schedule td:nth-child\(2\) strong\s*\{[^}]*display:\s*block[^}]*width:\s*100%[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(source, /if \(column\.id === 'rank'\) return <td[\s\S]*?<strong>\{level\.rankName\}<\/strong>/);
});

test('Rank cell wrapping remains enabled and no nowrap override follows it', () => {
  const rankRules = [...css.matchAll(/\.wage-cba-level-schedule td:nth-child\(2\) strong\s*\{([^}]*)\}/gs)].map((m) => m[1]);
  assert.ok(rankRules.length > 0);
  const finalRule = rankRules.at(-1);
  assert.match(finalRule, /white-space:\s*normal !important/);
  assert.match(finalRule, /overflow-wrap:\s*anywhere/);
  assert.doesNotMatch(finalRule, /white-space:\s*nowrap/);
});

test('Rank labels remain visually centred and vertically contained', () => {
  assert.match(css, /\.wage-cba-level-schedule td:nth-child\(2\) strong\s*\{[^}]*line-height:\s*1\.3[^}]*text-align:\s*center/s);
  assert.match(css, /\.wage-cba-level-schedule th,[\s\S]*?\.wage-cba-level-schedule td\s*\{[^}]*vertical-align:\s*middle !important/s);
});
