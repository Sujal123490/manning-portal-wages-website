const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

test('All PDF export paths sanitise dynamic text before using WinAnsi Helvetica', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.ok(service.includes(".replace(/[^\\x20-\\x7E]/g, '?')"), 'pdfSafeText must replace unsupported non-ASCII glyphs before drawing');
  const architectureCbaStart = service.indexOf('async getArchitectureCbaTablePdf(');
  const architectureCbaEnd = service.indexOf('\n  async createMaster(', architectureCbaStart);
  const architectureCbaPdf = service.slice(architectureCbaStart, architectureCbaEnd);
  assert.match(architectureCbaPdf, /let text = pdfSafeText\(value\)/);
  assert.match(architectureCbaPdf, /page\.drawText\(pdfSafeText\('Confidential/);

  const legacyStart = service.indexOf('async getLegacyCbaTablePdf(');
  const legacyEnd = service.indexOf('\n  async getWageReport(', legacyStart);
  const legacyPdf = service.slice(legacyStart, legacyEnd);
  assert.match(legacyPdf, /let text = pdfSafeText\(value\)/);
  assert.match(legacyPdf, /page\.drawText\(pdfSafeText\('Confidential/);

  const wageReportStart = service.indexOf('async getWageReport(');
  const wageReportEnd = service.indexOf('\n  async archive(', wageReportStart);
  const wageReport = service.slice(wageReportStart, wageReportEnd);
  assert.match(wageReport, /const text = pdfSafeText\(rawText\)/);
  assert.match(wageReport, /page\.drawText\(pdfSafeText\(`\$\{record\.master\.title\}/);
});

test('Reports nationality selection filters visible CBA versions', () => {
  const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(source, /const reportVersions = reportNationalityId\s*\?\s*versions\.filter\(\(version: AnyRow\) => \(version\.nationalityIds \|\| \[\]\)\.includes\(reportNationalityId\)\)\s*:\s*versions/);
  const reportsStart = source.indexOf("{tab === 'reports' && internal");
  const reportsEnd = source.indexOf("{tab === 'backup'", reportsStart);
  const reportsPanel = source.slice(reportsStart, reportsEnd);
  assert.match(reportsPanel, /reportVersions\.map\(/);
  assert.match(reportsPanel, /!reportVersions\.length/);
  assert.match(reportsPanel, /Clear filter/);
});

test('Report export cannot silently fall back to another nationality when a filter is selected', () => {
  const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const start = source.indexOf('const downloadReportFile = async');
  const end = source.indexOf('\n  const downloadWorkspaceBackup', start);
  const download = source.slice(start, end);
  assert.match(download, /if \(reportNationalityId && !assignedNationalityIds\.includes\(reportNationalityId\)\)/);
  assert.match(download, /const nationalityId = reportNationalityId \|\| assignedNationalityIds\[0\]/);
  assert.doesNotMatch(download, /reportNationalityId && \(version\.nationalityIds \|\| \[\]\)\.includes\(reportNationalityId\) \? reportNationalityId :/);
  assert.match(download, /nationalityIds=\$\{encodeURIComponent\(nationalityId\)\}/);
});

test('Current release manifests and health endpoint agree on v0.7.9.79', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(file)).version, '0.7.9.79');
  }
  assert.match(read('apps/api/src/health.controller.ts'), /return \{ status: 'ok' \}/);
});
