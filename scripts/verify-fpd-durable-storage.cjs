const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const schema = read('apps/api/src/database/schema.ts');
const service = read('apps/api/src/fpd/fpd.service.ts');
const storage = read('apps/api/src/fpd/document-blob-storage.ts');
const controller = read('apps/api/src/fpd/fpd.controller.ts');
const viewer = read('apps/web/src/components/SeaspanPdfViewerClient.tsx');
const migration = read('apps/api/drizzle/0018_durable_document_blobs.sql');
const journal = JSON.parse(read('apps/api/drizzle/meta/_journal.json'));

test('should define durable PostgreSQL PDF bytes with document cascade deletion', () => {
  assert.match(schema, /export const documentBlobs = pgTable\('document_blobs'/);
  assert.match(schema, /content: bytea\('content'\)\.notNull\(\)/);
  assert.match(schema, /references\(\(\) => documents\.id, \{ onDelete: 'cascade' \}\)/);
  assert.match(migration, /CREATE TABLE document_blobs/i);
  assert.match(migration, /content bytea NOT NULL/i);
  assert.match(migration, /REFERENCES documents\(id\) ON DELETE CASCADE/i);
});

test('should register durable document migration after the current migration sequence', () => {
  const entry = journal.entries.find((item) => item.tag === '0018_durable_document_blobs');
  assert.ok(entry, 'migration journal entry is required');
  assert.equal(entry.idx, 18);
  assert.equal(journal.entries.at(-1).tag, '0018_durable_document_blobs');
});

test('should store PDF bytes inside the same transaction as FPD document metadata', () => {
  assert.match(service, /await this\.db\.transaction\(async \(tx: any\) =>/);
  assert.equal((service.match(/await storeDocumentBlob\(tx, document\.id, buffer\)/g) || []).length, 2);
  assert.match(service, /type: 'fpd_manual'/);
  assert.match(storage, /transaction\.insert\(documentBlobs\)\.values/);
});

test('should read durable PDF bytes before attempting legacy local-file fallback', () => {
  const start = service.indexOf('private async readStoredPdfBytes');
  const end = service.indexOf('private validateUpload', start);
  const method = service.slice(start, end);
  assert.ok(method.indexOf('readDocumentBlob') < method.indexOf('findStoredPdfPath'));
  assert.match(method, /predates durable document storage/);
});

test('should verify persisted byte length and SHA-256 before watermarking or serving', () => {
  assert.match(service, /bytes\.length !== document\.fileSizeBytes/);
  assert.match(service, /actualHash !== document\.sha256/);
  assert.match(service, /stored FPD PDF failed its integrity check/);
});

test('should permit an Admin uploader to view their own document without widening editor access', () => {
  assert.match(service, /const ADMIN_ROLES = \['super_admin', 'seaspan_admin'\]/);
  assert.match(service, /actor\.roles\.some\(\(role\) => ADMIN_ROLES\.includes\(role\)\)/);
  assert.match(service, /record\.document\.uploadedBy === actor\.id/);
  assert.match(service, /isAdmin && row\.document\.uploadedBy === actor\.id/);
});

test('should preserve partner grant and published-version authorization', () => {
  assert.match(service, /eq\(fpdManualAccess\.organisationId, actor\.organisationId\)/);
  assert.match(service, /eq\(fpdManualAccess\.canView, true\)/);
  assert.match(service, /record\.version\.status !== 'published'/);
});

test('should preserve authenticated React-PDF loading, text search, and watermarking', () => {
  assert.match(viewer, /fetch\(`\$\{API\}\$\{documentUrl\}`/);
  assert.match(viewer, /credentials: 'include'/);
  assert.match(viewer, /<Document/);
  assert.match(viewer, /<Page/);
  assert.match(viewer, /extractPdfTextIndex/);
  assert.match(viewer, /WatermarkOverlay/);
  assert.doesNotMatch(viewer, /<iframe/i);
});

test('should keep the PDF endpoint private, inline, no-store and protected by the existing session/role guards', () => {
  assert.match(controller, /@UseGuards\(SessionGuard, RolesGuard\)/);
  assert.match(controller, /@Get\('versions\/:versionId\/document'\)/);
  assert.match(controller, /@Roles\(\.\.\.ALL_PORTAL_ROLES\)/);
  assert.match(controller, /Content-Disposition.*inline/);
  assert.match(controller, /private, no-store/);
  assert.match(controller, /new StreamableFile\(document\.buffer\)/);
});
