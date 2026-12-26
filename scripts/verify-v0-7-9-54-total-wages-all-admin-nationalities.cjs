const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const service = fs.readFileSync(path.join(root, 'apps/api/src/cba/cba.service.ts'), 'utf8');
const ui = fs.readFileSync(path.join(root, 'apps/web/src/components/WageArchitectureWorkspace.tsx'), 'utf8');

test('Admin Rank-Level Total Wages includes all active Nationality Register entries', () => {
  assert.match(service, /const internalNationalityRows = isInternal\(actor\)[\s\S]{0,280}wageNationalities\.isActive/);
  assert.match(service, /let permittedIds = isInternal\(actor\) \? internalNationalityRows\.map/);
});

test('Manning Partner nationality scope remains limited to linked and granted nationalities', () => {
  assert.match(service, /permittedIds = Array\.isArray\(grant\.nationalityIds\) \? linkedIds\.filter\(\(id\) => grant\.nationalityIds\.includes\(id\)\) : linkedIds/);
  assert.match(service, /if \(!grant\) throw new NotFoundException\('CBA wage-scale version not found\.'\)/);
});

test('Admin-only extra nationality columns use scoped Master Control reference values when not linked to the CBA', () => {
  assert.match(service, /this\.db\.select\(\)\.from\(masterControlBaseTotals\)/);
  assert.match(service, /const masterControlBaseMap = new Map/);
  assert.match(service, /const usesMasterControlReference = isInternal\(actor\) && !isMasterControllerCba && !associated && hasLiveMasterControlValue/);
  assert.match(service, /masterControlReference: usesMasterControlReference/);
});

test('CBA version snapshots remain preferred for covered nationalities', () => {
  assert.match(service, /const hasVersionSnapshot = baseMap\.has\(baseKey\)/);
  assert.match(service, /const rawBase = associated \? baseMap\.get\(baseKey\)/);
  assert.match(service, /const hasEffectiveBase = associated \? hasVersionSnapshot : usesMasterControlReference/);
  assert.match(service, /baseSource: associated && hasVersionSnapshot \? 'cba-version'[\s\S]*?master-control-reference/);
});

test('Total Wages UI explains Admin-wide scope and labels Master Control reference cells', () => {
  assert.match(ui, /All active Nationality Register entries are available for Admin comparison/);
  assert.match(service, /masterControlReferenceLabel:[\s\S]{0,180}Master Control reference · not linked to this CBA/);
  assert.match(ui, /value\.masterControlReferenceLabel/);
  assert.match(ui, /previewPartnerOrgId && selectedNationalities !== null && !matrixNationalitySelection\.length/);
});
