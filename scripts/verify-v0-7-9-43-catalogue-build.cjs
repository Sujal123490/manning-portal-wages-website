const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const service = read('apps/api/src/cba/cba.service.ts');
const wageWorkspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');

function section(source, start, end) {
  const startAt = source.indexOf(start);
  assert.notEqual(startAt, -1, `Missing source section: ${start}`);
  const endAt = source.indexOf(end, startAt + start.length);
  assert.notEqual(endAt, -1, `Missing section terminator: ${end}`);
  return source.slice(startAt, endAt);
}

test('Wage Architecture partner options use the explicit WorkspaceTopbar partner type', () => {
  assert.match(wageWorkspace, /type PartnerOption = \{ id\?: string; organisationId\?: string; name: string \}/);
  assert.match(wageWorkspace, /useState<PartnerOption\[]>\(\[\]\)/);
  assert.match(wageWorkspace, /function normalisePartnerOptions\(rows: AnyRow\[\]\): PartnerOption\[\]/);
  assert.match(wageWorkspace, /setPartners\(normalisePartnerOptions\(partnerList\)\)/);
  assert.match(wageWorkspace, /setPartners\(normalisePartnerOptions\(partnerRows\)\)/);
  assert.doesNotMatch(wageWorkspace, /setPartners\(partnerRows\)/);
});

test('partner catalogue values are derived from effective published CBA rows, not global registers', () => {
  const scopes = section(service, 'private async getPublishedPartnerScopes(', 'async listPartners(');
  const catalogs = section(service, 'async listWageCatalogs(', 'private nationalityCode(');

  assert.match(scopes, /componentIds: cbaVersionAccess\.componentIds/);
  assert.match(scopes, /if \(!isCbaVersionEffective\(grant\)\) continue/);
  assert.match(scopes, /componentIds: Array\.isArray\(grant\.componentIds\)/);
  assert.match(catalogs, /const scopes = await this\.getPublishedPartnerScopes\(actor\)/);
  assert.match(catalogs, /if \(!scopes\.length\) return \{ nationalities: \[\], levels: \[\], experiences: \[\] \}/);
  assert.match(catalogs, /from\(wageComponents\)\.where\(inArray\(wageComponents\.cbaVersionId, versionIds\)\)/);
  assert.match(catalogs, /allowedNationalities\.has\(String\(row\.nationalityId\)\)/);
  assert.match(catalogs, /scope\.componentIds && !scope\.componentIds\.includes\(String\(definition\.id\)\)/);
  assert.match(catalogs, /unavailableRateNationalities/);
  assert.match(catalogs, /levels: levels\.filter\(\(item: any\) => visibleLevelIds\.has\(String\(item\.id\)\)\)/);
  assert.match(catalogs, /experiences: experiences\.filter\(\(item: any\) => visibleExperienceIds\.has\(String\(item\.id\)\)\)/);
  assert.doesNotMatch(catalogs, /return \{\s*nationalities: nationalities\.filter\([^\n]+\),\s*levels,\s*experiences,/);
});

test('an approved future-dated version can be published but returns a scheduled visibility state', () => {
  const publish = section(service, 'async publish(', 'private async removeStoredDocuments(');
  assert.match(publish, /row\.version\.status !== 'approved'/);
  assert.match(publish, /future effective date does not prevent publication/);
  assert.match(publish, /partnerVisibility: scheduled \? 'scheduled' : expired \? 'expired' : 'active'/);
  assert.match(publish, /partnerVisibilityStartsOn:/);
  assert.doesNotMatch(publish, /if \(!isCbaVersionEffective\(row\.version\)\)\s*throw/);

  assert.match(service, /return Boolean\(from && from <= onDate && \(!to \|\| to >= onDate\)\)/);
  // A version effective on 2027-11-01 is therefore not visible on 2026-12-15,
  // becomes visible on the effective date itself, and expires after effectiveTo.
  const isEffective = (version, onDate) => {
    const from = String(version.effectiveFrom || '').slice(0, 10);
    const to = version.effectiveTo ? String(version.effectiveTo).slice(0, 10) : null;
    return Boolean(from && from <= onDate && (!to || to >= onDate));
  };
  assert.equal(isEffective({ effectiveFrom: '2027-11-01', effectiveTo: null }, '2026-12-15'), false);
  assert.equal(isEffective({ effectiveFrom: '2027-11-01', effectiveTo: null }, '2027-11-01'), true);
  assert.equal(isEffective({ effectiveFrom: '2026-11-01', effectiveTo: '2026-12-14' }, '2026-12-15'), false);
});

test('the publish 409 is explicitly a workflow-state conflict, not a future-date rejection', () => {
  const publish = section(service, 'async publish(', 'private async removeStoredDocuments(');
  assert.match(publish, /Only an Approved version can be published; a future effective date does not prevent publication/);
  assert.match(publish, /if \(row\.version\.status !== 'approved'\)/);
});
