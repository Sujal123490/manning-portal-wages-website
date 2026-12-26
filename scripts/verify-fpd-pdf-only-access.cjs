const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const service = read('apps/api/src/fpd/fpd.service.ts');
const controller = read('apps/api/src/fpd/fpd.controller.ts');
const adminPage = read('apps/web/src/app/admin/page.tsx');
const viewerPage = read('apps/web/src/app/fpd/page.tsx');
const viewerComponent = read('apps/web/src/components/SeaspanPdfViewerClient.tsx');
const envExample = read('.env.example');
const packageJson = JSON.parse(read('package.json'));

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

test('FPD uploads accept PDF files only and store validated bytes durably with metadata', () => {
  assert.match(controller, /import\s*\{[\s\S]*?\bBody\b[\s\S]*?\}\s*from '@nestjs\/common'/);
  assert.match(controller, /diskBufferedFileUpload\('file', configuredFpdUploadLimitBytes\)/);
  assert.match(service, /file\.mimetype !== 'application\/pdf'/);
  assert.match(service, /subarray\(0, 5\)\.toString\('ascii'\) !== '%PDF-'/);
  assert.match(service, /PDFDocument\.load\(file\.buffer\)/);
  assert.match(service, /pageCount = assertSafePdfWatermarkCapacity\(pdf\)/);
  assert.match(service, /await storeDocumentBlob\(tx, document\.id, buffer\)/);
  assert.doesNotMatch(stripComments(service), /writeFile\(/, 'new uploads must not rely on instance-local filesystem storage');
});

test('FPD upload creates Draft versions without server-side extraction or indexing', () => {
  assert.match(service, /status:\s*'draft'/);
  assert.match(service, /workflow:\s*'pdf_only_no_text_extraction'/);
  assert.match(service, /indexedPageCount:\s*0/); // Legacy DB column retained but never populated by extraction.
  assert.doesNotMatch(stripComments(service), /extractAndIndex|extractWithOcr|pdftotext|pdftoppm|tesseract|documentChunks|spawn\(/i);
  assert.doesNotMatch(stripComments(controller), /reindex|search\(/i);
  assert.doesNotMatch(stripComments(viewerPage), /\/fpd\/manuals\/search|reindex|extract/i);
});

test('FPD publish requires a valid stored PDF and at least one active partner grant', () => {
  assert.match(service, /row\.version\.status !== 'draft'/);
  assert.match(service, /row\.version\.pageCount < 1/);
  assert.match(service, /await this\.readStoredPdfBytes\(row\.document\)/);
  assert.match(service, /await readFile\(await this\.findStoredPdfPath\(document\.storageKey\)\)/, 'legacy persistent-file fallback remains supported');
  assert.match(service, /readDocumentBlob\(this\.db, document\.id\)/, 'durable database bytes are preferred');
  assert.match(service, /eq\(fpdManualAccess\.canView, true\)/);
  assert.match(service, /Assign at least one Manning Partner before publishing this manual/);
});

test('FPD Admin APIs expose scoped grant and revoke endpoints with role checks', () => {
  assert.match(controller, /@Post\('versions\/:versionId\/access\/:organisationId'\)[\s\S]{0,180}@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor'\)/);
  assert.match(controller, /@Delete\('versions\/:versionId\/access\/:organisationId'\)[\s\S]{0,180}@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor'\)/);
  assert.match(service, /async grantAccess\(/);
  assert.match(service, /async revokeAccess\(/);
  assert.match(service, /fpd\.manual_access_granted/);
  assert.match(service, /fpd\.manual_access_revoked/);
  assert.match(service, /eq\(fpdManualAccess\.organisationId, actor\.organisationId\)/);
});

test('FPD Admin screen contains PDF-only upload, per-organisation grant/revoke and publish controls', () => {
  assert.match(adminPage, /FPD Manual/);
  assert.match(adminPage, /accept="application\/pdf,\.pdf"/);
  assert.match(adminPage, /\/fpd\/manuals\/versions\/\$\{version\.id\}\/access\/\$\{partner\.id\}/);
  assert.match(adminPage, /Revoke access/);
  assert.match(adminPage, /Grant access/);
  assert.match(adminPage, /No text extraction or OCR was performed/);
  assert.match(adminPage, /fpdWorkflow\(version, 'publish'\)/);
});

test('Partner FPD viewer lists assigned published PDFs and uses the existing watermarked PDF viewer', () => {
  assert.match(viewerPage, /\/fpd\/manuals/);
  assert.match(viewerPage, /manual\.status !== 'published'/);
  assert.match(viewerPage, /<SeaspanPdfViewer/);
  assert.match(viewerPage, /\/fpd\/manuals\/versions\/\$\{viewer\.versionId\}\/document/);
  assert.match(service, /const row = await this\.assertVersionAccess\(versionId, actor\)/);
  assert.match(service, /SESSION \$\{actor\.sessionId\.slice\(0, 8\)\}/);
  assert.match(service, /SEASPAN CONFIDENTIAL/);
  assert.match(viewerComponent, /pdfjsLib|pdf\.js|GlobalWorkerOptions/);
});

test('FPD PDF-only configuration does not require OCR or Poppler environment variables', () => {
  assert.match(envExample, /DOCUMENT_STORAGE_DIR=/);
  assert.match(envExample, /FPD_MAX_PDF_MB=50/);
  assert.doesNotMatch(envExample, /FPD_MAX_PAGES|PDFINFO_PATH|PDFTOTEXT_PATH|PDFTOPPM_PATH|TESSERACT_PATH|TESSERACT_LANG/);
  assert.equal(packageJson.version, '0.7.9.79');
});
