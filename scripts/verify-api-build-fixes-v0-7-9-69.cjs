const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Master Control grid does not shadow the imported masterControlVersions table', () => {
  const source = read('apps/api/src/cba/cba.service.ts');
  const start = source.indexOf('async getMasterControlGrid(');
  const end = source.indexOf('\n  async listWageArchitecture(', start);
  assert.ok(start >= 0 && end > start, 'getMasterControlGrid method must exist');
  const body = source.slice(start, end);
  assert.match(body, /const \[rankLevelRows, baseTotals, standardBaseTotals, latestMasterControlVersions\]/);
  assert.match(body, /\.from\(masterControlVersions\)/);
  assert.match(body, /currentMasterControlVersion: latestMasterControlVersions\[0\]/);
  assert.doesNotMatch(body, /const \[[^\]]*\bmasterControlVersions\b[^\]]*\]/);
});

test('disk upload concurrency uses supported Nest 429 exception API', () => {
  const source = read('apps/api/src/common/disk-upload.util.ts');
  assert.match(source, /HttpException, HttpStatus/);
  assert.match(source, /new HttpException\([^\n]*HttpStatus\.TOO_MANY_REQUESTS\)/);
  assert.doesNotMatch(source, /TooManyRequestsException/);
});

test('Multer upload limits are supplied as a typed options object', () => {
  const source = read('apps/api/src/common/disk-upload.util.ts');
  assert.match(source, /const resolvedFileSize = Math\.max\(1, Math\.floor\(/);
  assert.match(source, /limits:\s*\{/);
  assert.match(source, /fileSize:\s*resolvedFileSize/);
  assert.doesNotMatch(source, /limits:\s*\([^)]*\)\s*=>/);
  assert.match(source, /FileInterceptor\(fieldName, multerOptions\)/);
});

test('partner nationality grant IDs are explicit UUID strings for Drizzle inArray filters', () => {
  const source = read('apps/api/src/cba/cba.service.ts');
  assert.match(source, /const partnerAllowedNationalityIds:\s*string\[\] \| null/);
  assert.match(source, /new Set<string>\(\(partnerGrant\.nationalityIds as unknown\[\]\)/);
  assert.match(source, /const partnerAllowedNationalities:\s*Set<string> \| null/);
  assert.match(source, /const allowedBaseNationalityIds:\s*string\[\] \| null = partnerAllowedNationalityIds/);
  assert.match(source, /inArray\(cbaLevelBaseTotals\.nationalityId, allowedBaseNationalityIds\)/);
  assert.match(source, /inArray\(masterControlVersionBaseTotals\.nationalityId, allowedBaseNationalityIds\)/);
  assert.doesNotMatch(source, /const allowedBaseNationalityIds = partnerAllowedNationalities \? \[\.\.\.partnerAllowedNationalities\]/);
});

test('release metadata is aligned at v0.7.9.79', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(file)).version, '0.7.9.79', `${file} version mismatch`);
  }
});
