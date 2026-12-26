const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const sourcePath = path.join(__dirname, '..', 'apps', 'web', 'src', 'components', 'CbaWorkspace.tsx');
const source = fs.readFileSync(sourcePath, 'utf8');

test('wage breakdown rows use a stable key independent of editable component text', () => {
  assert.match(source, /key=\{`breakdown-\$\{component\.id \|\| index\}-\$\{itemIndex\}`\}/);
  assert.doesNotMatch(source, /key=\{`\$\{item\.name\}-\$\{itemIndex\}`\}/);
});

test('wage component name input remains controlled by the existing row update handler', () => {
  assert.match(source, /aria-label=\{`Wage component name row \$\{index \+ 1\} item \$\{itemIndex \+ 1\}`\} value=\{item\.name\} onChange=\{\(event\) => updateBreakdownItem\(index, itemIndex, \{ name: event\.target\.value \}\)\}/);
});

test('wage component amount input remains controlled and updates the matching breakdown item', () => {
  assert.match(source, /aria-label=\{`Wage component amount row \$\{index \+ 1\} item \$\{itemIndex \+ 1\}`\} type="number" step="0\.01" value=\{String\(item\.amount\)\} onChange=\{\(event\) => updateBreakdownItem\(index, itemIndex, \{ amount: event\.target\.value \}\)\}/);
});

test('breakdown edits continue through the existing metadata update and dirty-state flow', () => {
  assert.match(source, /function updateBreakdownItem\(rowIndex: number, itemIndex: number, patch: Partial<WageBreakdownItem>\)/);
  assert.match(source, /updateAdminWageMetadata\(rowIndex, \{ componentBreakdown: next \}\)/);
  assert.match(source, /setComponentsDirty\(true\)/);
});
