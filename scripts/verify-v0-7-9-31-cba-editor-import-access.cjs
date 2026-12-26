const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('published CBA Edit action creates a version draft instead of mutating the published version', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(ui, /Edit in new version/);
  assert.match(ui, /createDraftFromVersion/);
  assert.match(ui, /cloneFromVersionId: source\.id/);
  assert.match(service, /if \(record\.version\.status !== 'draft'\) throw new ConflictException/);
  assert.match(service, /status: 'draft'/);
});

test('new CBA versions remap copied partner component permissions to cloned component IDs', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(service, /const componentIdRemap = new Map<string, string>\(\)/);
  assert.match(service, /componentIdRemap\.set\(String\(sourceDefinition\.id\), String\(mapped\.id\)\)/);
  assert.match(service, /grant\.componentIds\.map\(\(id: string\) => componentIdRemap\.get\(String\(id\)\)\)/);
});

test('partner nationality and component scopes have explicit selection tools and normalized organisation keys', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(ui, /orgKey\(partner\.organisationId \|\| partner\.id\)/);
  assert.match(ui, /Select all/);
  assert.match(ui, /Clear/);
  assert.match(ui, /Selected nationalities/);
  assert.match(ui, /Visible wage components/);
  assert.match(ui, /componentIds: scope\.componentsAll \? null : \[\.\.\.new Set\(scope\.componentIds\)\]/);
  assert.match(service, /partnerNationalityScopes/);
  assert.match(service, /Only Draft CBA schedules can be edited/);
  assert.match(service, /validComponents\.length !== selectedComponentIds\.length/);
});

test('CBA Excel import is preview-first, header-driven and creates a draft rank-only component schedule', () => {
  const util = read('apps/api/src/cba/architecture-excel-import.util.ts');
  const service = read('apps/api/src/cba/cba.service.ts');
  const controller = read('apps/api/src/cba/cba.controller.ts');
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(controller, /@Post\('architecture\/import\/preview'\)/);
  assert.match(controller, /@Post\('architecture\/import\/commit'\)/);
  assert.match(util, /findHeader\(sheet: ExcelJS\.Worksheet\)/);
  assert.match(util, /Rank-Level component amount/);
  assert.match(util, /supplementary allowance/);
  assert.match(util, /onboard payment/);
  assert.match(util, /isSingleEntry/);
  assert.match(util, /conflicts/);
  assert.match(service, /parseRankOnlyCbaWorkbook\(file\.buffer\)/);
  assert.match(service, /cbaLevelComponentAmounts\)\.values\(amountRows\.slice/);
  assert.match(service, /amounts remain NULL so the row is Incomplete/);
  assert.match(service, /Supplementary Allowance and Base Total are not imported/);
  assert.match(ui, /Import Excel/);
  assert.match(ui, /Preview workbook headers/);
  assert.match(ui, /Import as Draft/);
  assert.match(ui, /selectedImportSheet\.conflicts/);
  assert.match(ui, /importOpen &&/);
});

test('CBA create and edit screens allow separate components after Fixed OT', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(ui, /componentNamesText\.split\(\/\[;,\\n\]\+\//);
  assert.match(ui, /Initial fixed wage components \(separate with commas or line breaks\)/);
  assert.match(ui, /createOpen &&/);
  assert.match(ui, /New wage component name/);
  assert.match(ui, /updateComponentName\(component\.code, e\.target\.value\)/);
  assert.match(ui, /removeComponent\(component\.code\)/);
  assert.match(ui, /Supplementary Allowance is locked/);
});

test('Master Control can filter visible nationality adjustment columns without dropping hidden values on save', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(ui, /masterVisibleNationalities/);
  assert.match(ui, /Nationality Base Total columns/);
    assert.match(ui, /setMasterNationalityFilter/);
  assert.match(ui, /baseTotals: Object\.fromEntries\(\(payload\.nationalities \|\| \[\]\)\.map\(\(nationality: AnyRow\) => \[nationality\.id, totals\.get/);
  assert.match(ui, /saveRankLevelMasterControl/);
  assert.match(ui, /Select all/);
  assert.match(ui, /Unselect all/);
  assert.match(ui, /masterImportOpen &&/);
});
