const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const service = read('apps/api/src/cba/cba.service.ts');
const controller = read('apps/api/src/cba/cba.controller.ts');
const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');

test('new architecture CBA submission validates populated Rank-Level amounts', () => {
  const submit = service.slice(service.indexOf('async submitForReview('), service.indexOf('async approve('));
  assert.match(submit, /from\(cbaLevelComponentAmounts\)/);
  assert.match(submit, /architectureLevelAmounts\.some\(\(item: any\) =>/);
  assert.match(submit, /architectureRankAmounts\.some\(\(item: any\) =>/);
  assert.match(submit, /item\.amount !== null && item\.amount !== undefined/);
  const architectureBranch = submit.slice(submit.indexOf('if (isArchitectureSchedule)'), submit.indexOf('} else {'));
  assert.match(architectureBranch, /fixedDefinitionIds/);
  assert.match(architectureBranch, /fixedDefinitionIds\.has\(String\(item\.componentDefinitionId\)\)/);
});

test('PDF generation converts WinAnsi-unsupported description characters before measuring and drawing', () => {
  assert.match(service, /function pdfSafeText\(value: unknown\): string/);
  assert.match(service, /\.replace\(\/\[≥\]\/g, '>='\)/);
  assert.match(service, /\.replace\(\/\[≤\]\/g, '<='\)/);
  assert.match(service, /const drawTextSafe = \(page: any, value: unknown[\s\S]*?let text = pdfSafeText\(value\)/);
  assert.match(service, /const text = pdfSafeText\(rawText\)/);
});

test('partner organisation, rank and nationality catalogue endpoints are assignment-scoped', () => {
  const partnerGate = service.slice(service.indexOf('async listPartners('), service.indexOf('async listRanks('));
  const rankList = service.slice(service.indexOf('async listRanks('), service.indexOf('async listWageCatalogs('));
  const catalogs = service.slice(service.indexOf('async listWageCatalogs('), service.indexOf('private nationalityCode('));
  assert.match(partnerGate, /if \(!isInternal\(actor\)\) return \[\]/);
  assert.match(rankList, /getPublishedPartnerScopes\(actor\)/);
  assert.match(rankList, /item\.amount !== null/);
  assert.doesNotMatch(rankList, /masterControlBaseTotals/);
  assert.match(rankList, /cbaLevelComponentAmounts/);
  assert.match(catalogs, /const permittedNationalityIds = new Set\(scopes\.flatMap\(\(scope\) => scope\.nationalityIds\)\)/);
  assert.match(catalogs, /nationalities: nationalities\.filter\(\(item: any\) => permittedNationalityIds\.has\(String\(item\.id\)\)\)/);
  assert.match(catalogs, /levels: levels\.filter\(\(item: any\) => visibleLevelIds\.has\(String\(item\.id\)\)\)/);
  assert.match(catalogs, /experiences: experiences\.filter\(\(item: any\) => visibleExperienceIds\.has\(String\(item\.id\)\)\)/);
  assert.match(controller, /listWageCatalogs\(@Req\(\) request: Request\)/);
  assert.match(controller, /this\.cbaService\.listWageCatalogs\(request\.user!\)/);
});

test('partner CBA detail hides empty pre-seeded Rank-Level rows', () => {
  const details = service.slice(service.indexOf('async getArchitectureVersion('), service.indexOf('async getArchitectureWageScale('));
  assert.match(details, /populatedRankLevelIds/);
  assert.doesNotMatch(details, /populatedBaseRankLevelIds/);
  assert.match(details, /isInternal\(actor\) \|\| populatedRankLevelIds\.has/);
});

test('the strict-mode nationality callbacks in the wage workspace carry explicit string types', () => {
  assert.match(workspace, /selectedNationalities\.filter\(\(id: string\) => allowedMatrixNationalities/);
  assert.match(workspace, /selectedNationalities\.filter\(\(id: string\) => reportAllowedNationalities/);
  assert.match(workspace, /selectedNationalities\.filter\(\(id: string\) => filterNationalities/);
  assert.doesNotMatch(workspace, /selectedNationalities\.(?:some|filter)\(\(id\) =>/);
});
