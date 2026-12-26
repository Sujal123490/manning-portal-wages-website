const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const main = read('apps/api/src/main.ts');
const dto = read('apps/api/src/cba/cba.dto.ts');
const service = read('apps/api/src/cba/cba.service.ts');
const page = read('apps/web/src/components/CbaWorkspace.tsx');
const controller = read('apps/api/src/cba/cba.controller.ts');
const packageJson = JSON.parse(read('package.json'));

test('Nest default body parser is disabled before installing bounded Express parsers', () => {
  assert.match(main, /NestFactory\.create\(AppModule,\s*\{\s*cors:\s*false,\s*bodyParser:\s*false\s*\}\)/);
  assert.match(main, /const defaultJsonParser = json\(\{ limit: '100kb' \}\)/);
  assert.match(main, /const defaultUrlEncodedParser = urlencoded\(\{ extended: true, limit: '100kb' \}\)/);
});

test('only the wage component replacement PUT route receives the 10 MB JSON limit', () => {
  assert.match(main, /const wageComponentsJsonParser = json\(\{ limit: '10mb' \}\)/);
  assert.match(main, /request\.method === 'PUT'/);
  assert.ok(main.includes('^\\/api\\/cba\\/versions\\/[^/]+\\/components\\/?$'));
  assert.match(main, /isWageComponentSave \? wageComponentsJsonParser : defaultJsonParser/);
});

test('wage replacement endpoint remains role-protected and retains the 3,000-row cap', () => {
  assert.match(controller, /@Put\('versions\/:versionId\/components'\)[\s\S]*?@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor'\)/);
  assert.match(dto, /@IsArray\(\)\s*@ArrayMaxSize\(3000\)[\s\S]*?components!: WageComponentDto\[\]/);
  assert.match(service, /componentBreakdown\.length > 24/);
});

test('frontend preserves unsaved edits and explains HTTP 413 clearly', () => {
  assert.match(page, /response\.status === 413/);
  assert.match(page, /Your unsaved changes are still in this editor/);
  assert.match(page, /JSON\.stringify\(\{ components: components\.map/);
});

test('large wage-save regression test is included in npm test', () => {
  assert.match(packageJson.scripts.test, /test:large-wage-save/);
  assert.equal(packageJson.scripts['test:large-wage-save'], 'node --test scripts/verify-large-wage-save.cjs');
});
