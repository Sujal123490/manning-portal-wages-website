const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('View as Manning Partner preview is present and read-only', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const topbar = read('apps/web/src/components/WorkspaceTopbar.tsx');
  assert.match(topbar, /View as:/);
  assert.match(topbar, /onPreviewPartnerChange/);
  assert.match(ui, /Partner preview:/);
  assert.match(ui, /Read-only preview/);
  assert.match(ui, /versionsForCurrentView/);
});

test('CBA register supports full component CSV and PDF exports', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  const controller = read('apps/api/src/cba/cba.controller.ts');
  const legacyUi = read('apps/web/src/components/CbaWorkspace.tsx');
  assert.match(service, /async getLegacyCbaTableCsv/);
  assert.match(service, /async getLegacyCbaTablePdf/);
  assert.match(service, /metadata\?\.componentBreakdown/);
  assert.match(service, /CBA BASE TOTAL/);
  assert.match(controller, /versions\/:versionId\/cba-table\.csv/);
  assert.match(controller, /versions\/:versionId\/cba-table\.pdf/);
  assert.match(legacyUi, /Download full CBA PDF/);
  assert.match(legacyUi, /componentNames\.map/);
  assert.match(legacyUi, /Variable Component/);
});

test('legacy full-table exports are restricted to internal roles', () => {
  const controller = read('apps/api/src/cba/cba.controller.ts');
  const service = read('apps/api/src/cba/cba.service.ts');
  const csv = controller.slice(controller.indexOf("@Get('versions/:versionId/cba-table.csv')"), controller.indexOf("@Get('versions/:versionId/wage-report.pdf')"));
  assert.match(csv, /@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver'\)/);
  assert.match(service, /private async getLegacyCbaTableData[\s\S]*?this\.assertRole\(actor, INTERNAL_ROLES\)/);
  assert.match(service, /this\.assertMasterOwner\(record\.master, actor\)/);
});

test('new CBA can clone components or values and set a Flag', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(ui, /cloneFromVersionId/);
  assert.match(ui, /copyMode/);
  assert.match(ui, /Component names only \(values default to 0\.00\)/);
  assert.match(ui, /Component names and Rank \+ Level values/);
  assert.match(ui, /Flag/);
  assert.match(service, /copyMode\?: 'components' \| 'values'/);
});

test('new components support a starting amount for each Rank-Level row', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(ui, /componentStartingValueDraft/);
  assert.match(ui, /Starting value for every Rank-Level row/);
  assert.match(ui, /amounts: \{ \.\.\.\(level\.amounts \|\| \{\}\), \[code\]: startValue \}/);
});

test('new nationality can copy Base Totals from an existing nationality', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(ui, /Copy Base Totals from \(optional\)/);
  assert.match(ui, /copyBaseTotalsFromNationalityId/);
  assert.match(service, /copyBaseTotalsFromNationalityId/);
});

test('Rank Register exposes level rename and rank reorder controls', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const controller = read('apps/api/src/cba/cba.controller.ts');
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(ui, /Level name/);
  assert.match(ui, /saveRankLevelLabel/);
  assert.match(ui, /Move \$\{rank\.name\} up/);
  assert.match(ui, /Move \$\{rank\.name\} down/);
  assert.match(ui, /reorderRank\(rank\.id/);
  assert.match(controller, /@Put\('ranks\/reorder'\)/);
  assert.match(service, /async reorderRanks/);
});

test('release package version is aligned', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(file)).version, '0.7.9.79');
  }
  assert.match(read('apps/api/src/health.controller.ts'), /return \{ status: 'ok' \}/);
});

test('CBA component CSV/PDF endpoints accept selected nationalities and validate them through version access', () => {
  const controller = read('apps/api/src/cba/cba.controller.ts');
  const service = read('apps/api/src/cba/cba.service.ts');
  const csvRoute = controller.slice(controller.indexOf("@Get('architecture/versions/:versionId/cba-table.csv')"), controller.indexOf("@Get('architecture/versions/:versionId/cba-table.pdf')"));
  const pdfRoute = controller.slice(controller.indexOf("@Get('architecture/versions/:versionId/cba-table.pdf')"), controller.indexOf("@Post('ranks')"));
  assert.match(csvRoute, /@Query\('nationalityIds'\)/);
  assert.match(csvRoute, /getArchitectureCbaTableCsv\(versionId, nationalityId, nationalityIds/);
  assert.match(pdfRoute, /@Query\('nationalityIds'\)/);
  assert.match(pdfRoute, /getArchitectureCbaTablePdf\(versionId, nationalityId, nationalityIds/);
  assert.match(service, /getArchitectureVersion\(versionId, actor\)/);
  assert.match(service, /requestedIds\.some\(\(id\) => !selectedNationalities\.some/);
});

test('Partner Total Wages exposes only the wage-table PDF, not full CBA component exports', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.doesNotMatch(ui, /downloadPermittedCbaTable/);
  assert.match(ui, /Download Wage Table PDF/);
  assert.match(ui, /internal && !previewPartnerOrgId[\s\S]*?Download CBA CSV/);
  assert.match(ui, /internal && !previewPartnerOrgId[\s\S]*?Download CBA PDF/);
  assert.doesNotMatch(ui, /Download permitted CBA CSV|Download permitted CBA PDF/);
});

test('Admin CBA schedule exports use the selected CBA nationality and preserve the separate total-only Wage Scale report', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(ui, /const downloadCbaTable = async/);
  assert.match(ui, /new URLSearchParams\(\{ nationalityId: cbaDisplayNationalityId \}\)/);
  assert.match(ui, /Export CBA CSV/);
  assert.match(ui, /Print full CBA PDF/);
  assert.match(ui, /Download Wage Table PDF/);
});
