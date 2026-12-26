const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const schema = read('apps/api/src/database/schema.ts');
const service = read('apps/api/src/cba/cba.service.ts');
const dto = read('apps/api/src/cba/cba.dto.ts');
const controller = read('apps/api/src/cba/cba.controller.ts');
const page = read('apps/web/src/components/CbaWorkspace.tsx');
const migration = read('apps/api/drizzle/0006_cba_nationality_scope.sql');
const snapshot = JSON.parse(read('apps/api/drizzle/meta/0006_snapshot.json'));
const journal = JSON.parse(read('apps/api/drizzle/meta/_journal.json'));
const toast = read('apps/web/src/lib/success-toast.ts');
const viewport = read('apps/web/src/components/SuccessToastViewport.tsx');
const css = read('apps/web/src/app/globals.css');

test('nationality scope is represented as nullable JSONB and migration metadata is complete', () => {
  assert.match(schema, /nationalityIds:\s*jsonb\('nationality_ids'\)\.\$type<string\[\]\s*\|\s*null>\(\)/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS nationality_ids jsonb/);
  assert.equal(snapshot.tables['public.cba_version_access'].columns.nationality_ids.type, 'jsonb');
  assert.ok(journal.entries.some((entry) => entry.tag === '0006_cba_nationality_scope'));
});

test('access DTO accepts per-organisation nationality scopes and validates UUID arrays', () => {
  assert.match(dto, /class PartnerNationalityScopeDto/);
  assert.match(dto, /nationalityIds\?:\s*string\[\]\s*\|\s*null/);
  assert.match(dto, /@IsArray\(\)[\s\S]*?@ArrayMaxSize\(100\)[\s\S]*?@IsUUID\('all',\s*\{\s*each:\s*true\s*\}\)/);
  assert.match(dto, /partnerScopes\?:\s*PartnerNationalityScopeDto\[\]/);
});

test('only internal editing roles can change partner nationality scope', () => {
  assert.match(controller, /@Put\('versions\/:versionId\/access'\)[\s\S]*?@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor'\)[\s\S]*?setAccess\(/);
  const method = service.slice(service.indexOf('async setAccess'), service.indexOf('async revokeAccess'));
  assert.match(method, /this\.assertRole\(actor, EDIT_ROLES\)/);
  assert.match(method, /this\.assertMasterOwner\(row\.master, actor\)/);
  assert.match(method, /scope\.nationalityIds/);
  assert.match(method, /partnerNationalityScopes/);
});

test('server validates that selected nationalities belong to this CBA version', () => {
  const method = service.slice(service.indexOf('async setAccess'), service.indexOf('async revokeAccess'));
  assert.match(method, /versionNationalityRows[\s\S]*?wageComponents\.cbaVersionId, versionId/);
  assert.match(method, /outOfVersion[\s\S]*?not present in this CBA version/);
});

test('partner admin and partner user share their organisation grant and only receive scoped Total Wages rows', () => {
  assert.match(controller, /@Get\('architecture\/versions\/:versionId\/wage-scale'\)[\s\S]*?@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver', 'partner_admin', 'partner_user'\)/);
  assert.match(service, /eq\(cbaVersionAccess\.organisationId, actor\.organisationId\)/);
  assert.match(service, /eq\(cbaVersionAccess\.canView, true\)/);
  assert.match(service, /components\.filter\(\(component: any\) => partnerAllowedNationalities\.has/);
  assert.match(service, /Partner admin and[\s\S]*?partner user roles share the same organisation-level nationality scope/);
  const legacyDetail = controller.slice(controller.indexOf("@Get(':versionId')"), controller.indexOf("@Get('versions/:versionId/cba-table.csv')"));
  assert.doesNotMatch(legacyDetail, /partner_admin|partner_user/);
});

test('new versions and Excel-imported drafts preserve existing nationality scopes', () => {
  assert.match(service, /cbaVersionId: version\.id, organisationId: grant\.organisationId, canView: grant\.canView, nationalityIds: grant\.nationalityIds \?\? null/);
  assert.match(service, /cbaVersionId: created\.id,[\s\S]*?nationalityIds: grant\.nationalityIds \?\? null/);
});

test('Admin wage view renders the Rank / Level / Experience by nationality comparison matrix', () => {
  assert.match(page, /Compare nationalities/);
  assert.match(page, /<th>RANK<\/th><th>LEVEL<\/th><th>EXPERIENCE<\/th>/);
  assert.match(page, /selectedNationalities\.map\(\(nationality\) => <th/);
  assert.match(page, /selectedNationalities\.map\(\(nationality\) => <td/);
  assert.match(page, /wageMatrixRows/);
});

test('top nationality filter controls comparison columns and resets matrix pagination', () => {
  assert.match(page, /Nationalities to include/);
  assert.match(page, /changeNationalitySelection\(nationality\.id, event\.target\.checked\)/);
  assert.match(page, /setMatrixPage\(1\)/);
  assert.match(page, /Select all/);
});

test('partner scope UI supports All nationalities or explicit subsets per Manning Partner organisation', () => {
  assert.match(page, /All nationalities/);
  assert.match(page, /partnerScopeDraft/);
  assert.match(page, /togglePartnerNationality/);
  assert.match(page, /partnerScopes:/);
  assert.match(page, /scope applies to partner_admin and partner_user roles/);
});

test('turning off All nationalities starts with all CBA nationalities selected rather than silently omitting one', () => {
  assert.match(page, /all \? null : \(Array\.isArray\(current\[key\]\) \? current\[key\] : \[\.\.\.allIds\]\)/);
  assert.doesNotMatch(page, /allIds\.slice\(0,\s*Math\.max\(1,\s*allIds\.length\s*-\s*1\)\)/);
});

test('saving every CBA nationality is normalized to the unrestricted scope', () => {
  assert.match(page, /const coversAll = selectedIdsForPartner === null \|\| \(allNationalityIds\.length > 0 && allNationalityIds\.every/);
  assert.match(page, /nationalityIds: coversAll \? null : selectedIdsForPartner/);
});

test('partial nationality grants cannot expose a source PDF containing other nationalities', () => {
  assert.match(service, /partnerHasAllVersionNationalities/);
  assert.match(service, /canViewSourceDocument: isInternal\(actor\) \|\| \(partnerHasAllVersionNationalities && partnerHasAllVersionComponents\)/);
  assert.match(service, /original CBA PDF may contain wages for other nationalities/);
});

test('partner rank search respects assigned nationality scope', () => {
  assert.match(service, /partnerNationalityScopeByVersion/);
  assert.match(service, /if \(Array\.isArray\(scope\) && !scope\.includes\(String\(item\.nationalityId/);
});
