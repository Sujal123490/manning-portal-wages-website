const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

test('Manning Partners are routed to Total Wages only; CBA Register remains internal-only', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const sidebar = read('apps/web/src/components/WorkspaceSidebar.tsx');
  assert.match(workspace, /const allowedTabs: Tab\[\] = isInternalUser \? \[.*'cbas'.*\] : \['wage-scale'\]/);
  assert.match(workspace, /!isInternalUser && requestedTab !== 'wage-scale'.*router\.replace\('\/wage-scale\?tab=wage-scale'/);
  assert.match(workspace, /\{tab === 'cbas' && internal && !previewPartnerOrgId && <section className="wage-panel">/);
  assert.match(workspace, /internal && !previewPartnerOrgId && <nav className="wage-tabs"/);
  assert.match(sidebar, /const showPartnerWageModule = partnerPreview \|\| roles\.some/);
  assert.match(sidebar, /showAdminModules \? <div className=\{`workspace-sidebar-group/);
  assert.match(workspace, /activeNationalities\.filter\(\(item: AnyRow\) => \(selectedVersion\?\.allowedNationalityIds \|\| selectedVersion\?\.nationalityIds \|\| \[\]\)\.includes\(item\.id\)\)/);
});

test('Partner nationality/component data is scoped to the selected CBA and version', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(workspace, /components: \(detail\.components \|\| \[\]\)\.filter/);
  assert.match(workspace, /nationalities: \(detail\.nationalities \|\| \[\]\)\.filter/);
  assert.match(workspace, /const cbaCoverageNationalities:[\s\S]*?\(viewDetail\?\.nationalities \|\| \[\]\)/);
  assert.match(workspace, /const previewNationalityIds =/);
});

test('CBA editor provides Details, Components, Partner Access and Version History sections', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  for (const token of ['CBA Details', 'Components', 'Partner Access', 'Version History', 'wage-editor-tabs', 'cba-version-history']) {
    assert.ok(workspace.includes(token), `missing CBA editor section/control: ${token}`);
  }
});

test('Component create supports blank/default values and insertion order with computed allowance protection', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(workspace, /componentStartingValueDraft/);
  assert.match(workspace, /const startValue = initialText === '' \? '0\.00' : Number\(initialText\)\.toFixed\(2\)/);
  assert.match(workspace, /componentInsertAfterCode/);
  assert.match(workspace, /Supplementary Allowance is a locked system component/);
  assert.match(workspace, /const saveCbaDraft = async/);
});

test('New CBA can copy component definitions or definitions and values from another CBA', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(workspace, /cloneFromVersionId/);
  assert.match(workspace, /copyMode/);
  assert.match(workspace, /\/cba\/architecture\/cbas/);
  assert.match(service, /async createArchitectureCba\([\s\S]*?cloneFromVersionId\?/);
  assert.match(service, /if \(input\.cloneFromVersionId\)/);
});

test('Master Control has working nationality selection, Base Total edit/add/delete, Excel import and CSV export', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  for (const token of ['setMasterNationalityFilter', 'updateRankLevelBaseTotal', 'addBaseTotalToDraft', 'previewMasterControlWorkbook', 'commitMasterControlWorkbook', 'exportMasterControlCsv', 'saveRankLevelMasterControl']) {
    assert.ok(workspace.includes(token), `missing Master Control workflow: ${token}`);
  }
});

test('Rank Register exposes rank and level CRUD, status, descriptions and ordering', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  for (const token of ['addRank', 'updateRank', 'removeRank', 'reorderRank', 'addRankLevel', 'saveRankLevelLabel', 'saveRankLevelDescription', 'reorderRankLevel', 'setRankLevelActive', 'removeRankLevel']) {
    assert.ok(workspace.includes(token), `missing Rank Register workflow: ${token}`);
  }
});

test('Nationality Register creates, edits, deactivates, deletes and copies Base Totals', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(workspace, /nationalityBaseCopySource/);
  assert.match(workspace, /copyBaseTotalsFromNationalityId/);
  assert.match(workspace, /changeStatus\('nationality'/);
  assert.match(service, /sourceTotals = await tx\.select\(\)\.from\(masterControlBaseTotals\)/);
  assert.match(service, /async createWageCatalogValue\([\s\S]*?code\?/);
});

test('Partner exports expose only the permitted Total Wages PDF; full CBA exports are internal-only', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const controller = read('apps/api/src/cba/cba.controller.ts');
  assert.match(workspace, /Download Wage Table PDF/);
  assert.match(workspace, /internal && !previewPartnerOrgId[\s\S]*?Download CBA CSV/);
  assert.match(workspace, /internal && !previewPartnerOrgId[\s\S]*?Download CBA PDF/);
  assert.match(workspace, /wage-report\.pdf/);
  const csvRoute = controller.slice(controller.indexOf("@Get('architecture/versions/:versionId/cba-table.csv')"), controller.indexOf("@Get('architecture/versions/:versionId/cba-table.pdf')"));
  const pdfRoute = controller.slice(controller.indexOf("@Get('architecture/versions/:versionId/cba-table.pdf')"), controller.indexOf("@Get(':versionId')"));
  const wageReportRoute = controller.slice(controller.indexOf("@Get('architecture/versions/:versionId/wage-report.pdf')"), controller.indexOf("@Put('ranks/reorder')"));
  assert.match(csvRoute, /@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver'\)/);
  assert.match(pdfRoute, /@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver'\)/);
  assert.match(wageReportRoute, /@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver', 'partner_admin', 'partner_user'\)/);
});

test('View as Partner, report/export, backup, navigation, and logo controls are wired', () => {
  const topbar = read('apps/web/src/components/WorkspaceTopbar.tsx');
  const sidebar = read('apps/web/src/components/WorkspaceSidebar.tsx');
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  for (const token of ['onPreviewPartnerChange', 'onExitPreview', 'Admin (Full Access)', 'Partner Preview']) assert.ok(topbar.includes(token));
  for (const token of ['Reports &amp; Exports', 'Backup', 'CBA Register', 'Master Control', 'Rank Register', 'Nationality Register']) assert.ok(sidebar.includes(token));
  assert.match(workspace, /downloadReportFile/);
  assert.match(workspace, /downloadWorkspaceBackup/);
  assert.match(topbar, /SeaspanLogo/);
});

test('Nationality create DTO code is persisted through service validation', () => {
  const dto = read('apps/api/src/cba/cba.dto.ts');
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(dto, /class WageCatalogValueDto[\s\S]*?code\?/);
  assert.match(service, /input: \{ label: string; code\?: string;/);
  assert.match(service, /values\.code = String\(input\.code \|\| this\.nationalityCode/);
  assert.match(service, /Nationality code must contain 2–12 letters or numbers/);
});

test('Package manifests and health endpoint identify v0.7.9.79', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(file)).version, '0.7.9.79');
  }
  assert.match(read('apps/api/src/health.controller.ts'), /return \{ status: 'ok' \}/);
});
