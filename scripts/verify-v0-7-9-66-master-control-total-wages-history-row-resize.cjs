const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Master Controller Total Wages uses the linked immutable Master Control snapshot', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  const method = service.slice(service.indexOf('private async getRankLevelWageScale'), service.indexOf('async getArchitectureWageScale'));
  assert.match(method, /const isMasterControllerCba = record\.master\.systemKey === 'master-controller'/);
  assert.match(method, /masterControlVersionBaseTotals\.masterControlVersionId, record\.version\.masterControlVersionId/);
  assert.match(method, /isMasterControllerCba\)\s*\|\|/);
  assert.match(method, /!isMasterControllerCba && rankLevelIds\.length/);
  assert.match(method, /const associated = isMasterControllerCba \? hasVersionSnapshot/);
  assert.match(method, /const usesMasterControlReference = isInternal\(actor\) && !isMasterControllerCba/);
});

test('Master Control version history UI compares snapshots and displays before/after values', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(workspace, /Compare from/);
  assert.match(workspace, /Compare to/);
  assert.match(workspace, /Compare versions/);
  assert.match(workspace, /masterControlComparison\.changes/);
  assert.match(workspace, /item\.before/);
  assert.match(workspace, /item\.after/);
  assert.match(workspace, /Show changed values only/);
  assert.match(workspace, /Compare previous/);
});

test('Master Control historical deletion is admin-only and protects current/effective versions', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  const controller = read('apps/api/src/cba/cba.controller.ts');
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(service, /const canDelete = !isCurrent && !linkedVersionIsStillEffective/);
  assert.match(service, /this\.assertRole\(actor, \['super_admin', 'seaspan_admin'\]\)/);
  assert.match(service, /The current Master Control version cannot be deleted/);
  assert.match(service, /isCbaVersionEffective\(linked\.version\)/);
  assert.match(service, /tx\.delete\(cbaVersions\)/);
  assert.match(service, /tx\.delete\(masterControlVersions\)/);
  assert.match(controller, /@Delete\('architecture\/master-control\/versions\/:versionId'\)[\s\S]{0,120}@Roles\('super_admin', 'seaspan_admin'\)/);
  assert.match(workspace, /Deleting an obsolete version also removes its linked historical Master Controller CBA version/);
  assert.match(workspace, /DELETE MC v\$\{version\.versionNumber\}/);
});

test('Total Wages row height resize uses a discoverable handle and constrained cell content', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const css = read('apps/web/src/app/globals.css');
  assert.match(workspace, /className="wage-excel-row-resize-handle"/);
  assert.match(workspace, /startExcelRowResize\(event, tableId, rowId\)/);
  assert.match(workspace, /getExcelRowContentStyle\('total-wages', row\.key\)/);
  assert.match(workspace, /aria-valuemin=\{34\}/);
  assert.match(workspace, /onKeyDown=\{\(event\) => \{/);
  assert.match(css, /\.wage-excel-row-resize-handle \{[\s\S]*?height: 12px !important/);
  assert.match(css, /\.wage-excel-row-content \{[\s\S]*?overflow: auto/);
  assert.match(css, /cursor: ns-resize !important/);
});

test('Total Wages Rank and Level filters have visible Select all and Deselect all actions and readable typography', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const css = read('apps/web/src/app/globals.css');
  assert.equal((workspace.match(/>Select all<\/button>/g) || []).length >= 2, true);
  assert.equal((workspace.match(/>Deselect all<\/button>/g) || []).length >= 2, true);
  assert.match(css, /\.wage-total-wages-filters \.wage-total-filter-actions \{/);
  assert.match(css, /\.wage-matrix-table\.wage-excel-configurable-table thead th \{[\s\S]*?font-size: 13px/);
  assert.match(css, /\.wage-matrix-table\.wage-excel-configurable-table tbody td \{[\s\S]*?font-size: 13px/);
});

test('release package metadata and workspace version align at v0.7.9.79', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(file)).version, '0.7.9.79', `${file} version mismatch`);
  }
  assert.match(read('apps/web/src/components/WageArchitectureWorkspace.tsx'), /portalVersion: '0\.7\.9\.79'/);
});
