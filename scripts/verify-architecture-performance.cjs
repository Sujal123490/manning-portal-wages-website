const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const service = read('apps/api/src/cba/cba.service.ts');
const controller = read('apps/api/src/cba/cba.controller.ts');
const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
const main = read('apps/api/src/main.ts');

function sliceBetween(source, start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `Missing section start: ${start}`);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `Missing section end: ${end}`);
  return source.slice(from, to);
}

test('architecture API is split into catalogue, versions and internal Master Control grid endpoints', () => {
  assert.match(controller, /@Get\('architecture\/catalogue'\)/);
  assert.match(controller, /@Get\('architecture\/versions'\)/);
  assert.match(controller, /@Get\('architecture\/master-control\/grid'\)/);
  const gridRoute = sliceBetween(controller, "@Get('architecture/master-control/grid')", "@Get('architecture')");
  assert.match(gridRoute, /@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver'\)/);
});

test('catalogue response does not assemble Master Control values or the full CBA version listing', () => {
  const catalogue = sliceBetween(service, 'async getWageArchitectureCatalogue(', 'private async loadWageArchitectureVersionListing(');
  assert.doesNotMatch(catalogue, /loadWageArchitectureVersionListing/);
  assert.doesNotMatch(catalogue, /masterControlBaseTotals|masterControlStandardBaseTotals|masterControlVersions/);
  assert.match(catalogue, /leftJoin\(cbaVersionAccess/);
  assert.match(catalogue, /latestEffectiveByCba/);
  assert.match(catalogue, /linkedNationalityIds/);
});

test('Master Control grid filters nationality totals at the database query', () => {
  const grid = sliceBetween(service, 'async getMasterControlGrid(', 'async listWageArchitecture(');
  assert.match(grid, /this\.assertRole\(actor, INTERNAL_ROLES\)/);
  assert.match(grid, /inArray\(masterControlBaseTotals\.nationalityId, requestedIds\)/);
  assert.match(controller, /@Query\('nationalityIds'\)/);
});

test('workspace loads only the compact catalogue initially and only calls the full architecture endpoint for backup export', () => {
  const initialLoad = sliceBetween(workspace, "const current = await api<AnyRow>('/auth/me')", 'useEffect(() => {\n    if (!selectedVersionId');
  assert.match(initialLoad, /\/cba\/architecture\/catalogue/);
  assert.doesNotMatch(initialLoad, /\/cba\/architecture['"`]/);
  const fullArchitectureCalls = [...workspace.matchAll(/api<AnyRow>\('\/cba\/architecture'\)/g)];
  assert.equal(fullArchitectureCalls.length, 1);
  assert.match(workspace, /const downloadWorkspaceBackup = async/);
  assert.doesNotMatch(workspace, /refresh\(/);
});

test('version cards and Master Control grid are loaded lazily when their tabs are open', () => {
  const versionLoader = sliceBetween(workspace, '// Load version cards only when a version-driven tab is entered.', 'const mutate = async');
  assert.match(versionLoader, /\['cbas', 'wage-scale', 'reports'\]\.includes\(tab\)/);
  assert.match(versionLoader, /\/cba\/architecture\/versions/);
  assert.match(versionLoader, /tab !== 'master'/);
  assert.match(versionLoader, /\/cba\/architecture\/master-control\/grid/);
  assert.match(versionLoader, /requestedMasterNationalityIds/);
});

test('Master Control save patches returned rows rather than reloading the workspace', () => {
  const save = sliceBetween(workspace, 'const saveRankLevelMasterControl = async () => {', 'const addRankLevel = async');
  assert.match(save, /result\.updatedRows/);
  assert.match(save, /result\.updatedStandardRows/);
  assert.match(save, /setRankLevelMasterRows/);
  assert.doesNotMatch(save, /refreshCatalogue|refreshVersions|refreshMasterControlGrid|\/cba\/architecture['"`]/);
  assert.match(save, /setVersionsLoaded\(false\)/);
});

test('CBA version history comparison uses a fixed batched query set, not queries inside the version loop', () => {
  const batch = sliceBetween(service, 'private async loadCbaVersionComparisonSnapshots(', 'async listCbaVersionHistory(');
  assert.match(batch, /Promise\.all\(/);
  assert.match(batch, /inArray\(cbaComponentDefinitions\.cbaVersionId, versionIds\)/);
  assert.match(batch, /inArray\(cbaLevelComponentAmounts\.cbaVersionId, versionIds\)/);
  assert.match(batch, /inArray\(cbaLevelBaseTotals\.cbaVersionId, versionIds\)/);
  const versionLoop = batch.slice(batch.indexOf('for (const version of versions)'));
  assert.doesNotMatch(versionLoop, /await this\.db\./);
  const history = sliceBetween(service, 'async listCbaVersionHistory(', 'async getCbaVersionComparison(');
  assert.match(history, /loadCbaVersionComparisonSnapshots\(versions as any\[\], master\)/);
  assert.doesNotMatch(history, /loadCbaVersionComparisonSnapshot\(/);
});

test('architecture GETs use browser revalidation and authenticated private ETag responses', () => {
  assert.match(workspace, /method === 'GET' \|\| method === 'HEAD' \? 'no-cache' : 'no-store'/);
  assert.match(main, /expressInstance\.set\('etag', 'weak'\)/);
  assert.match(main, /Cache-Control', 'private, no-cache, must-revalidate'/);
  assert.match(main, /response\.vary\('Cookie'\)/);
  assert.match(main, /'If-None-Match', 'If-Modified-Since'/);
});
