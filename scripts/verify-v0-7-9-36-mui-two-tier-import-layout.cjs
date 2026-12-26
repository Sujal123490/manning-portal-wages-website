const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const dataset = JSON.parse(read('data/mui-ibf-two-tier-sample.json'));

test('bundled MUI sample contains all six schedules and complete two-tier counts', () => {
  assert.equal(dataset.summary.worksheets, 6);
  assert.equal(dataset.summary.sourceWageRows, 181);
  assert.equal(dataset.summary.uniqueMasterControlRows, 73);
  assert.equal(dataset.summary.cbaSchedules, 6);
  assert.equal(dataset.summary.cbaRankSchedules, 61);
  assert.equal(dataset.summary.fixedComponents, 42);
  assert.equal(dataset.nationalities.length, 8);
  assert.equal(dataset.masterControlRows.length, 73);
  assert.equal(dataset.cbaSchedules.length, 6);
});

test('Master Control import dataset uses Onboard Payment-derived target wages and preserves missing nationality values', () => {
  assert.ok(dataset.masterControlRows.every((row) => Number.isFinite(Number(row.baseWage))));
  assert.ok(dataset.masterControlRows.every((row) => row.rank && row.level && row.experience));
  assert.ok(dataset.masterControlRows.some((row) => Object.values(row.nationalityWages).some((value) => value === null)));
  assert.ok(dataset.masterControlRows.every((row) => Object.values(row.nationalityWages).some((value) => value !== null)));
  assert.equal(dataset.summary.effectiveDates.INDIA, '2026-11-01');
  for (const [sheet, date] of Object.entries(dataset.summary.effectiveDates)) {
    if (sheet !== 'INDIA') assert.equal(date, '2020-01-01');
  }
});

test('CBA schedules import rank-only fixed components and keep Supplementary Allowance out of fixed definitions', () => {
  for (const cba of dataset.cbaSchedules) {
    assert.ok(cba.ranks.length > 0, `${cba.title} has rank schedules`);
    assert.ok(cba.components.length > 0, `${cba.title} has component headings`);
    assert.ok(!cba.components.some((name) => name.toLowerCase() === 'supplementary allowance'));
    for (const rank of cba.ranks) {
      assert.ok(Object.keys(rank.amounts).every((name) => cba.components.includes(name)));
      assert.ok(Object.values(rank.amounts).every((amount) => Number.isFinite(Number(amount))));
    }
  }
});

test('all 245 mapped nationality wage combinations reconcile with non-negative calculated Supplementary Allowance', () => {
  let mapped = 0;
  for (const cba of dataset.cbaSchedules) {
    for (const nationality of cba.nationalities) {
      for (const row of dataset.masterControlRows) {
        const target = row.nationalityWages?.[nationality];
        const rank = cba.ranks.find((item) => item.rank.toLowerCase() === row.rank.toLowerCase());
        if (target === null || target === undefined || !rank) continue;
        const fixedTotal = cba.components.reduce((sum, component) => sum + Number(rank.amounts[component] ?? 0), 0);
        const supplementary = Number(target) - fixedTotal;
        assert.ok(supplementary >= 0, `${cba.sourceSheet}/${nationality}/${row.rank}/${row.level}/${row.experience} has a negative supplementary allowance`);
        assert.equal(Number((fixedTotal + supplementary).toFixed(2)), Number(Number(target).toFixed(2)));
        mapped += 1;
      }
    }
  }
  assert.equal(mapped, 245);
});

test('API exposes an authenticated preview and atomic full MUI import endpoint', () => {
  const controller = read('apps/api/src/cba/cba.controller.ts');
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(controller, /Get\('architecture\/mui-sample\/preview'\)/);
  assert.match(controller, /Post\('architecture\/mui-sample\/import'\)/);
  assert.match(controller, /this\.cbaService\.previewMuiTwoTierSample\(\)/);
  assert.match(controller, /this\.cbaService\.importMuiTwoTierSample\(request\.user!\)/);
  assert.match(service, /this\.db\.transaction\(async \(tx: any\) =>/);
  assert.match(service, /masterControlRates/);
  assert.match(service, /masterControlNationalityAdjustments/);
  assert.match(service, /cbaVersionNationalities/);
  assert.match(service, /cbaComponentDefinitions/);
  assert.match(service, /cbaRankComponentAmounts/);
  assert.match(service, /isAvailable: target !== undefined/);
  assert.match(service, /Supplementary Allowance is not stored as a fixed component/);
  assert.match(service, /rankSchedule\.amounts\?\.\[component\.name\] \?\? 0/);
});

test('Master Control and CBA Register both expose the full-sample import flow and Wage Scale refresh follows import', () => {
  const ui = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.equal((ui.match(/onClick=\{\(\) => void openMuiSampleImport\(\)\}/g) || []).length, 2);
  assert.match(ui, /openMuiSampleImport/);
  assert.match(ui, /importFullMuiSample/);
  assert.match(ui, /setTab\('wage-scale'\)/);
  assert.match(ui, /Initial load completed:/);
  assert.match(ui, /Run one-time initial load/);
});

test('Master Control nationality matrix is horizontally scrollable, keeps readable fixed columns and avoids letter-by-letter wrapping', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /\.wage-panel:has\(\.wage-master-table\) \.wage-table-wrap[\s\S]*?overflow-x:\s*auto/);
  assert.match(css, /\.wage-master-table[\s\S]*?table-layout:\s*fixed/);
  assert.match(css, /\.wage-master-table th, \.wage-master-table td[\s\S]*?font-size:\s*13px/);
  assert.match(css, /word-break:\s*normal !important/);
  assert.match(css, /\.wage-master-table th:nth-child\(n\+5\)/);
});

test('release versions and health endpoint align to 0.7.9.79', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(JSON.parse(read(file)).version, '0.7.9.79');
  }
  assert.match(read('apps/api/src/health.controller.ts'), /return \{ status: 'ok' \}/);
});
