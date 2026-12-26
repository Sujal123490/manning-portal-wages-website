const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const controller = read('apps/api/src/fpd/fpd.controller.ts');
const service = read('apps/api/src/fpd/fpd.service.ts');
const adminPage = read('apps/web/src/app/admin/page.tsx');
const schema = read('apps/api/src/database/schema.ts');

test('should expose a session-guarded Admin-only DELETE route for a single FPD version', () => {
  assert.match(controller, /@UseGuards\(SessionGuard, RolesGuard\)/);
  assert.match(controller, /@Delete\('versions\/:versionId'\)\s+@Roles\('super_admin',\s*'seaspan_admin'\)/);
  assert.match(controller, /this\.fpdService\.deleteVersion\(versionId, request\.user!\)/);
});

test('should enforce the Admin allowlist again in the service before database access', () => {
  assert.match(service, /const ADMIN_ROLES = \['super_admin', 'seaspan_admin'\]/);
  assert.match(service, /async deleteVersion\(versionId: string, actor: AuthenticatedUser\)/);
  assert.match(service, /this\.assertRole\(actor, ADMIN_ROLES, 'Only Admin users can delete FPD PDFs\.'/);
});

test('should delete the version and remove its empty manual and unshared document', () => {
  assert.match(service, /tx\.delete\(fpdManualVersions\)/);
  assert.match(service, /const manualDeleted = manualVersions\.length === 1/);
  assert.match(service, /tx\.delete\(fpdManuals\)/);
  assert.match(service, /tx\.delete\(documents\)/);
  assert.match(service, /fpd\.manual_pdf_deleted/);
});

test('should retain documents that are shared or referenced by CBA versions', () => {
  assert.match(service, /otherFpdReferences\.length === 0 && cbaReferences\.length === 0/);
  assert.match(schema, /documentId: uuid\('document_id'\)\.notNull\(\)\.references\(\(\) => documents\.id\)/);
});

test('should render an explicit Delete PDF action with destructive confirmation in Admin FPD table', () => {
  assert.match(adminPage, /async function deleteFpdPdf\(version: FpdVersion\)/);
  assert.match(adminPage, /window\.confirm\(confirmation\)/);
  assert.match(adminPage, /method: 'DELETE'/);
  assert.match(adminPage, />Delete PDF<\/button>/);
  assert.match(adminPage, /setFpdViewer\(null\)/);
  assert.match(adminPage, /await refreshFpdAdmin\(\)/);
});
