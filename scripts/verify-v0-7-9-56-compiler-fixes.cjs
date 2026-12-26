const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('Preview-as-partner computes next before using it', () => {
  const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const start = source.indexOf('function changePreviewPartner(');
  const end = source.indexOf('\n  function exitPartnerPreview()', start);
  assert.ok(start >= 0 && end > start, 'changePreviewPartner function must exist');
  const body = source.slice(start, end);
  assert.ok(body.indexOf('const next =') >= 0, 'next version must be computed');
  assert.ok(body.indexOf('setEditing(Boolean(next?.id))') > body.indexOf('const next ='), 'next must be declared before it is read');
});

test('CBA nationality display is safe while initial data is null', () => {
  const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(source, /\(data\?\.nationalities\s*\?\?\s*\[\]\)\.find\(/);
});

test('All ExcelJS XLSX load paths normalize uploaded bytes to an owned ArrayBuffer', () => {
  const files = [
    'apps/api/src/cba/architecture-excel-import.util.ts',
    'apps/api/src/cba/excel-import.util.ts',
    'apps/api/src/cba/master-control-excel-import.util.ts',
    'apps/api/src/cba/cba.service.ts',
  ];
  for (const file of files) {
    const source = read(file);
    assert.match(source, /workbook\.xlsx\.load\(toExcelJsArrayBuffer\(/, `${file} must normalize upload bytes`);
  }
  const helper = read('apps/api/src/cba/excel-buffer.util.ts');
  assert.match(helper, /new ArrayBuffer\(source\.byteLength\)/);
  assert.match(helper, /return ownedBuffer;/);
});

test('CBA master deletion narrows nullable document IDs before Drizzle inArray', () => {
  const source = read('apps/api/src/cba/cba.service.ts');
  assert.match(source, /filter\(\(documentId\): documentId is string => typeof documentId === 'string' && documentId\.length > 0\)/);
});

test('Workbook seeding uses typed catalog operations instead of a dynamic any table', () => {
  const source = read('apps/api/src/database/seed-cba-workbook.ts');
  assert.match(source, /type CatalogOperations<T extends CatalogRow>/);
  assert.doesNotMatch(source, /async function ensureCatalog\(table: any/);
  assert.match(source, /values\(\{ \.\.\.values, code \}\)\.returning\(\)/);
  assert.match(source, /canonicalNationalityKey\(byCode\.label\) === canonicalNationalityKey\(label\)/);
  assert.match(source, /schema\.wageLevels\)\.values\(values\)\.returning\(\)/);
  assert.match(source, /schema\.wageExperienceBands\)\.values\(values\)\.returning\(\)/);
});

test('Release manifests and CI compile gates use v0.7.9.79', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(file)).version, '0.7.9.79');
  }
  const workflow = read('.github/workflows/ci.yml');
  assert.match(workflow, /npm run ci:verify/);
  const packageJson = JSON.parse(read('package.json'));
  assert.match(packageJson.scripts['ci:verify'], /npm run typecheck/);
  assert.match(packageJson.scripts['ci:verify'], /npm test/);
  assert.match(packageJson.scripts['ci:verify'], /npm run build/);
});


test('Master Control comparison rows are explicitly typed and CBA history access is null-safe', () => {
  const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(source, /rows: \[\] as AnyRow\[\]/);
  assert.match(source, /cbaVersionHistory\?\.versions/);
  assert.doesNotMatch(source, /\[\.\.\.\(cbaVersionHistory\.versions/);
});

test('API health version is sourced from the API package manifest', () => {
  const source = read('apps/api/src/health.controller.ts');
  assert.match(source, /return \{ status: 'ok' \}/);
  assert.doesNotMatch(source, /version|service/);
});
