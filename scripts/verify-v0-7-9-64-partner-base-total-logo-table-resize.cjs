const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('partner Base Total is returned independently from optional component grants and filtered by permitted nationalities', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  const getVersion = service.slice(service.indexOf('async getVersion('), service.indexOf('async updateVersion('));
  assert.match(getVersion, /allowedBaseNationalityIds/);
  assert.match(getVersion, /inArray\(cbaLevelBaseTotals\.nationalityId, allowedBaseNationalityIds\)/);
  assert.match(getVersion, /baseTotals,/);
  assert.match(getVersion, /isDefaultZero: Boolean\(item\.isDefaultZero\)/);
  assert.match(getVersion, /default-zero:/);
  assert.match(getVersion, /masterControlVersionBaseTotals\.masterControlVersionId/);
});

test('ordinary CBA Base Total uses its saved version snapshot while Master Controller snapshots remain immutable', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  const detail = service.slice(service.indexOf('async getArchitectureVersion('), service.indexOf('private async saveRankLevelArchitectureVersion('));
  const legacyDetail = service.slice(service.indexOf('async getVersion('), service.indexOf('async updateVersion('));
  const wageScale = service.slice(service.indexOf('private async getRankLevelWageScale('), service.indexOf('async getArchitectureWageScale('));
  assert.ok(detail.includes('const populatedRows = baseRows as any[];'));
  assert.ok(detail.includes('const snapshotBaseByKey = new Map'));
  assert.ok(detail.includes('const hasBaseSnapshot = Boolean(snapshotRow);'));
  assert.ok(!detail.includes('from(masterControlBaseTotals)'));
  assert.ok(legacyDetail.includes('from(cbaLevelBaseTotals)'));
  assert.ok(!legacyDetail.includes('from(masterControlBaseTotals)'));
  assert.ok(wageScale.includes('...(liveCandidateBaseRows as any[]),'));
  assert.ok(wageScale.includes('const hasLiveMasterControlValue = masterControlBaseMap.has(baseKey);'));
  assert.ok(wageScale.includes('const rawBase = associated ? baseMap.get(baseKey)'));
  assert.ok(wageScale.includes("baseSource: associated && hasVersionSnapshot ? 'cba-version'"));
  assert.ok(wageScale.includes('const base = hasEffectiveBase && (rawBase === null || rawBase === undefined) ? 0 : rawBase;'));
});

test('partner CBA detail renders a named Base Total component and zero defaults', () => {
  const cba = read('apps/web/src/components/CbaWorkspace.tsx');
  assert.match(cba, /partner-base-total-panel/);
  assert.match(cba, /<h2 id="partner-base-total-heading">Base Total<\/h2>/);
  assert.match(cba, /Mandatory Base Total component for your permitted nationality/);
  assert.match(cba, /money\(String\(item\.baseTotal \?\? '0'\)/);
  assert.match(cba, /isDefaultZero\?: boolean/);
});

test('official Seaspan logo asset is bundled and used in the workspace and CBA portal headers', () => {
  const logo = read('apps/web/src/components/SeaspanLogo.tsx');
  const topbar = read('apps/web/src/components/WorkspaceTopbar.tsx');
  const cba = read('apps/web/src/components/CbaWorkspace.tsx');
  assert.match(logo, /src="\/seaspan-logo\.webp"/);
  assert.match(topbar, /<SeaspanLogo className="seaspan-workspace-logo"/);
  assert.match(cba, /<SeaspanLogo className="partner-scale-brand-logo"/);
  assert.match(cba, /<SeaspanLogo className="cba-brand-logo"/);
  const asset = path.join(root, 'apps/web/public/seaspan-logo.webp');
  assert.ok(fs.existsSync(asset), 'official Seaspan logo image must be present in public assets');
  assert.ok(fs.statSync(asset).size > 1000, 'logo image must not be an empty placeholder');
});

test('CBA Wage Scales sidebar typography and responsive topbar rules are defined', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /\.workspace-sidebar-group-link,[\s\S]{0,150}font-size: 15px !important/);
  assert.match(css, /\.workspace-sidebar-sublink \{ font-size: 13\.25px !important/);
  assert.match(css, /@media \(max-width: 1240px\)[\s\S]*?\.seaspan-workspace-product, \.seaspan-brand-divider \{ display: none; \}/);
});

test('partner access table supports exact column widths, drag resizing, auto-fit and row-height resizing', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const css = read('apps/web/src/app/globals.css');
  assert.match(workspace, /const partnerAccessExcelColumns: ExcelGridColumn\[\]/);
  assert.match(workspace, /renderExcelColumnManager\('partner-access', partnerAccessExcelColumns\)/);
  assert.match(workspace, /renderExcelResizeHandle\('partner-access', column\)/);
  assert.match(workspace, /renderExcelRowResizeHandle\('partner-access', partnerRowKey\)/);
  assert.match(workspace, /getExcelRowStyle\('partner-access', partnerRowKey\)/);
  assert.match(css, /\.wage-partner-access-table \{ width: max-content; min-width: 0 !important; table-layout: fixed !important; \}/);
});

test('release versions and backup metadata are aligned at 0.7.9.79', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    const manifest = JSON.parse(read(file));
    assert.equal(manifest.version, '0.7.9.79', `${file} version mismatch`);
  }
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(workspace, /portalVersion: '0\.7\.9\.79'/);
});
