const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const source = read('apps/api/src/cba/cba.service.ts');

test('CBA detail nationality IDs are explicitly string typed before Set.has', () => {
  assert.match(source, /const versionNationalityIds:\s*string\[\]\s*=\s*\[\.\.\.new Set<string>\(/);
  assert.match(source, /versionNationalityIds\.every\(\(id:\s*string\)\s*=>\s*partnerAllowedNationalities\.has\(id\)\)/);
  assert.match(source, /\.filter\(\(id:\s*string\):\s*boolean\s*=>\s*UUID_PATTERN\.test\(id\)\)/);
});

test('Partner PDF nationality comparison uses typed and validated UUID collections', () => {
  const pdfBlock = source.slice(source.indexOf('async getPdf('));
  assert.match(pdfBlock, /const versionNationalityIds:\s*string\[\]/);
  assert.match(pdfBlock, /const allowedNationalityIds:\s*string\[\]/);
  assert.match(pdfBlock, /const allowed = new Set<string>\(allowedNationalityIds\)/);
  assert.match(pdfBlock, /versionNationalityIds\.every\(\(id:\s*string\)\s*=>\s*allowed\.has\(id\)\)/);
});

test('release metadata is aligned at v0.7.9.79', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(file)).version, '0.7.9.79', `${file} version mismatch`);
  }
});
