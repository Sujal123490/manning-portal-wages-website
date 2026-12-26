const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const INTERNAL = /@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver'\)/;
const PARTNER_AND_INTERNAL = /@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver', 'partner_admin', 'partner_user'\)/;

function routeBlock(source, decorator, nextDecorator) {
  const start = source.indexOf(decorator);
  assert.notEqual(start, -1, `missing route ${decorator}`);
  const end = nextDecorator ? source.indexOf(nextDecorator, start + decorator.length) : source.length;
  return source.slice(start, end < 0 ? source.length : end);
}

test('Partner sidebar exposes Total Wages but not the CBA Register group', () => {
  const source = read('apps/web/src/components/WorkspaceSidebar.tsx');
  assert.match(source, /showAdminModules \? <div className=\{`workspace-sidebar-group/);
  assert.match(source, /: showPartnerWageModule \? <Link href='\/wage-scale\?tab=wage-scale'.*Total Wages/);
  assert.match(source, /const showAdminModules = isSeaspanAdmin && !partnerPreview/);
  assert.match(source, /const showPartnerWageModule = partnerPreview \|\| roles\.some\(\(role\) => \['partner_admin', 'partner_user'\]\.includes\(role\)\)/);
  assert.match(source, /: showPartnerWageModule \? <Link href='\/wage-scale\?tab=wage-scale'/);
});

test('Partner role is restricted to the Total Wages tab and cannot render the CBA Register', () => {
  const source = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(source, /const allowedTabs: Tab\[\] = isInternalUser \? \[.*'cbas'.*\] : \['wage-scale'\]/);
  assert.match(source, /if \(!isInternalUser && requestedTab !== 'wage-scale'\) router\.replace\('\/wage-scale\?tab=wage-scale'/);
  assert.match(source, /internal && !previewPartnerOrgId && <nav className="wage-tabs"/);
  assert.match(source, /tab === 'cbas' && internal && !previewPartnerOrgId && <section/);
  assert.match(source, /if \(\(!internal \|\| previewPartnerOrgId\) && nextTab !== 'wage-scale'\) return/);
});

test('Direct legacy CBA Register page redirects Manning Partners before loading register data', () => {
  const source = read('apps/web/src/components/CbaWorkspace.tsx');
  assert.match(source, /if \(!hasInternalAccess\)[\s\S]*?setRedirecting\(true\)[\s\S]*?router\.replace\('\/wage-scale\?tab=wage-scale'\)[\s\S]*?return/);
  assert.match(source, /if \(loading \|\| redirecting \|\|/);
});

test('CBA Register listing and component details are restricted to internal roles', () => {
  const source = read('apps/api/src/cba/cba.controller.ts');
  for (const [decorator, next] of [
    ["@Get()", "@Get('visibility-status')"],
    ["@Get('visibility-status')", "@Get('partners')"],
    ["@Get('partners')", "@Get('ranks')"],
    ["@Get('ranks')", "@Get('wage-catalogs')"],
    ["@Get('wage-catalogs')", "@Post('wage-catalogs/:kind')"],
    ["@Get('architecture')", "@Post('architecture/import/preview')"],
    ["@Get('architecture/versions/:versionId')", "@Put('architecture/versions/:versionId')"],
    ["@Get(':versionId')", "@Get('versions/:versionId/cba-table.csv')"],
  ]) assert.match(routeBlock(source, decorator, next), INTERNAL, `${decorator} should be internal-only`);
});

test('Partners retain only scoped version listing, total wage rows and wage-table PDF', () => {
  const source = read('apps/api/src/cba/cba.controller.ts');
  for (const [decorator, next] of [
    ["@Get('architecture/catalogue')", "@Get('architecture/versions')"],
    ["@Get('architecture/versions')", "@Get('architecture/master-control/grid')"],
    ["@Get('architecture/versions/:versionId/wage-scale')", "@Get('architecture/versions/:versionId/wage-report.pdf')"],
    ["@Get('architecture/versions/:versionId/wage-report.pdf')", "@Put('ranks/reorder')"],
  ]) assert.match(routeBlock(source, decorator, next), PARTNER_AND_INTERNAL, `${decorator} must remain available to partners`);
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(service, /latestEffectivePublishedByCba/);
  assert.match(service, /grantByVersion\.has\(String\(row\.version\.id\)\)/);
  assert.match(service, /\}\)\.filter\(\(version: any\) => internal \|\| version\.allowedNationalityIds\.length > 0\)/);
  assert.match(service, /allowedNationalityIds: allowedIds/);
});

test('Partner CBA export endpoints remain internal-only while wage report is permitted', () => {
  const source = read('apps/api/src/cba/cba.controller.ts');
  for (const decorator of ["@Get('architecture/versions/:versionId/cba-table.csv')", "@Get('architecture/versions/:versionId/cba-table.pdf')"]) {
    const start = source.indexOf(decorator);
    const roleStart = source.indexOf('@Roles(', start);
    const roleEnd = source.indexOf('\n', roleStart);
    assert.match(source.slice(roleStart, roleEnd), INTERNAL);
  }
  const wageReport = routeBlock(source, "@Get('architecture/versions/:versionId/wage-report.pdf')", "@Put('ranks/reorder')");
  assert.match(wageReport, PARTNER_AND_INTERNAL);
});
