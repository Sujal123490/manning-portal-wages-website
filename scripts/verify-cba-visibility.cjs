const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const service = read('apps/api/src/cba/cba.service.ts');
const controller = read('apps/api/src/cba/cba.controller.ts');
const page = read('apps/web/src/components/CbaWorkspace.tsx');

 test('new CBA versions inherit the previous version partner visibility grants', () => {
  assert.match(service, /const latestExisting = \[\.\.\.existing\]\.sort\(\(a: any, b: any\) => b\.versionNumber - a\.versionNumber\)\[0\]/);
  assert.match(service, /const grantSourceVersionId = input\.cloneFromVersionId \|\| latestExisting\?\.id/);
  assert.match(service, /from\(cbaVersionAccess\)\s*\.where\(eq\(cbaVersionAccess\.cbaVersionId, grantSourceVersionId\)\)/);
  assert.match(service, /cbaVersionId: created\.id,[\s\S]*?organisationId: grant\.organisationId,[\s\S]*?canView: grant\.canView/);
  assert.match(service, /copiedPartnerGrantCount/);
});

test('partner visibility diagnostic is internal-only after Partners move to Total Wages', () => {
  assert.match(controller, /@Get\('visibility-status'\)[\s\S]*?@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver'\)[\s\S]*?getPartnerVisibilityStatus\(request\.user!\)/);
  const route = controller.slice(controller.indexOf("@Get('visibility-status')"), controller.indexOf("@Get('partners')"));
  assert.doesNotMatch(route, /partner_admin|partner_user/);
  assert.match(service, /async getPartnerVisibilityStatus\(actor: AuthenticatedUser\)/);
  assert.match(service, /eq\(cbaVersionAccess\.organisationId, organisation\.id\)/);
  assert.match(service, /const visible = activeGrants\.filter\(\(grant: any\) => grant\.status === 'published' && isCbaVersionEffective\(grant\)\)/);
});

test('diagnostic only reports versions already assigned to the authenticated partner organisation', () => {
  const method = service.slice(service.indexOf('async getPartnerVisibilityStatus'), service.indexOf('async listPartners'));
  assert.match(method, /\.from\(cbaVersionAccess\)/);
  assert.match(method, /\.innerJoin\(cbaVersions/);
  assert.match(method, /\.innerJoin\(cbaMaster/);
  assert.match(method, /\.where\(eq\(cbaVersionAccess\.organisationId, organisation\.id\)\)/);
  assert.doesNotMatch(method, /select\(\{\s*version:\s*cbaVersions,[\s\S]*?\.from\(cbaVersions\)/);
});

test('Partner Total Wages page explains when no applicable CBA is assigned', () => {
  const wageWorkspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(wageWorkspace, /tab === 'wage-scale'/);
  assert.match(wageWorkspace, /No published CBA has been assigned to your Manning Partner organisation yet/);
  assert.match(wageWorkspace, /Ask Seaspan to assign and publish the applicable CBA/);
});

test('partner visibility still requires an explicit grant and published status', () => {
  assert.match(service, /latestEffectivePublishedByCba/);
  assert.match(service, /versionRows = \[\.\.\.latestEffectivePublishedByCba\.values\(\)\]\.filter/);
  assert.match(service, /if \(!grant \|\| record\.version\.status !== 'published' \|\| !isCbaVersionEffective\(record\.version\)\)/);
});
