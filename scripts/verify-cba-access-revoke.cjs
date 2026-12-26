const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const service = read('apps/api/src/cba/cba.service.ts');
const controller = read('apps/api/src/cba/cba.controller.ts');
const page = read('apps/web/src/components/CbaWorkspace.tsx');
const css = read('apps/web/src/app/globals.css');

test('Admin has a dedicated DELETE route to revoke one partner assignment', () => {
  assert.match(controller, /@Delete\('versions\/:versionId\/access\/:organisationId'\)[\s\S]*?@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor'\)[\s\S]*?revokeAccess\(/);
  assert.match(controller, /this\.cbaService\.revokeAccess\(versionId, organisationId, request\.user!\)/);
});

test('revocation is organisation-scoped, role-checked, and preserves the grant record as inactive', () => {
  const method = service.slice(service.indexOf('async revokeAccess'), service.indexOf('async uploadPdf'));
  assert.match(method, /this\.assertRole\(actor, EDIT_ROLES\)/);
  assert.match(method, /this\.assertMasterOwner\(row\.master, actor\)/);
  assert.match(method, /eq\(cbaVersionAccess\.cbaVersionId, versionId\)/);
  assert.match(method, /eq\(cbaVersionAccess\.organisationId, organisationId\)/);
  assert.match(method, /set\(\{ canView: false \}\)/);
  assert.match(method, /cba\.partner_access_revoked/);
  assert.match(method, /immediatePartnerVisibilityWithdrawal: row\.version\.status === 'published'/);
});

test('grant replacement reactivates a previous row instead of violating the version/organisation unique index', () => {
  const method = service.slice(service.indexOf('async setAccess'), service.indexOf('async revokeAccess'));
  assert.match(method, /existingByOrganisation/);
  assert.match(method, /if \(grant\.canView && !selectedSet\.has\(organisationId\)\)/);
  assert.match(method, /set\(\{ canView: true, grantedBy: actor\.id, nationalityIds, componentIds: scope\.componentIds \}\)/);
  assert.match(method, /set\(\{ canView: false \}\)/);
  assert.match(method, /revokedOrganisationIds/);
});

test('all CBA visibility/list/detail paths ignore revoked grants', () => {
  const listMethod = service.slice(service.indexOf('async list('), service.indexOf('async getPartnerVisibilityStatus'));
  const detailMethod = service.slice(service.indexOf('async getVersion'), service.indexOf('async updateVersion'));
  assert.match(listMethod, /eq\(cbaVersionAccess\.canView, true\)/);
  assert.match(detailMethod, /eq\(cbaVersionAccess\.canView, true\)/);
  assert.match(service, /eq\(cbaVersionAccess\.canView, true\)[\s\S]*?row\.version\.status !== 'published'/);
});

test('Admin CBA editor renders current assignments with an explicit revoke button and confirmation', () => {
  assert.match(page, /Currently assigned partners/);
  assert.match(page, /Revoke access/);
  assert.match(page, /method: 'DELETE'/);
  assert.match(page, /window\.confirm\(`Revoke/);
  assert.match(page, /partner assignments/);
});

test('revoke controls have a distinct destructive style and remain disabled outside editable workflow states', () => {
  assert.match(page, /disabled=\{!canEdit \|\| busy \|\| !\['draft','approved','published'\]\.includes\(selected\.status\)\}/);
  assert.match(css, /\.cba-revoke-access[\s\S]*?border:\s*1px\s+solid\s+var\(--bad-line\)/);
  assert.match(css, /\.cba-revoke-access:hover:not\(:disabled\)/);
});
