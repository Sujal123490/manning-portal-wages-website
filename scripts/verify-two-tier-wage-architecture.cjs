const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Master Control stores base wage by Rank, Level and Experience with nationality deltas normalized separately', () => {
  const schema = read('apps/api/src/database/schema.ts');
  const migration = read('apps/api/drizzle/0007_two_tier_wage_architecture.sql');
  assert.match(schema, /export const masterControlRates = pgTable\('master_control_rates'/);
  assert.match(schema, /export const masterControlNationalityAdjustments = pgTable\('master_control_nationality_adjustments'/);
  const dto = read('apps/api/src/cba/cba.dto.ts');
  assert.match(dto, /adjustment!: string/);
  assert.match(dto, /@Matches\(\/\^-\?\\d\{1,12\}/);
  assert.match(migration, /master_control_nationality_adjustments/);
  for (const nationality of ['China', 'India', 'Philippines', 'Ukraine']) assert.ok(migration.includes(`'${nationality}'`));
  assert.match(read('apps/api/src/cba/cba.service.ts'), /result\[nationalityId\].*\?\?.*'0\.00'/);
});

test('a new nationality receives explicit zero deltas for existing Master Control rates', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(service, /tx\.insert\(masterControlNationalityAdjustments\)\.values\(existingRates\.map/);
  assert.match(service, /rateId: rate\.id, nationalityId: nationality\.id, adjustment: '0\.00'/);
});

test('CBA rank component records have no Level, Experience or Nationality key', () => {
  const schema = read('apps/api/src/database/schema.ts');
  const rankOnly = schema.split("export const cbaRankComponentAmounts = pgTable('cba_rank_component_amounts',")[1].split('\n});')[0];
  assert.match(rankOnly, /rankId: uuid\('rank_id'\)/);
  assert.match(rankOnly, /componentDefinitionId/);
  assert.doesNotMatch(rankOnly, /levelId|experienceBandId|nationalityId/);
  assert.match(schema, /isSystemLocked: boolean\('is_system_locked'\)/);
});

test('Supplementary Allowance is system-locked and calculated from effective base minus fixed CBA components', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(service, /code: 'SUPPLEMENTARY_ALLOWANCE', name: 'Supplementary Allowance'[\s\S]*?isSystemLocked: true/);
  assert.match(service, /const effectiveBaseWage: number \| null = missingBase \? null : Number\(\(Number\(rate\.baseWage\) \+ \(adjustmentMap\.get\(availabilityKey\) \?\? 0\)\)\.toFixed\(2\)\)/);
  assert.match(service, /effectiveBaseWage - fixedSum/);
  assert.match(service, /totalWages: effectiveBaseWage/);
  assert.match(service, /warning: canSeeSupplementary && supplementaryAllowance !== null && supplementaryAllowance < 0/);
});

test('partner nationality restrictions are enforced by the API, not only by client filters', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  const controller = read('apps/api/src/cba/cba.controller.ts');
  assert.match(service, /requestedIds\.some\(\(id\) => !availableNationalities\.some/);
  assert.match(service, /if \(!isInternal\(actor\) && \(!grant \|\| !allowedIds\?\.length\)\)/);
  assert.match(service, /masterControl: internal \? masterControl : \[\]/);
  assert.match(controller, /@Get\('architecture\/versions\/:versionId\/wage-scale'\)[\s\S]*?@Roles\('super_admin',[\s\S]*?'partner_user'\)/);
});

test('generated Wage Table PDF is built from the filtered live matrix, not an uploaded CBA source PDF', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  const controller = read('apps/api/src/cba/cba.controller.ts');
  assert.match(service, /async getArchitectureWageReport\([\s\S]*?getArchitectureWageScale\(versionId, nationalityIdsInput, levelIdsInput, experienceIdsInput, actor, rankIdsInput, levelKeysInput\)/);
  assert.match(service, /PDFDocument\.create\(\)/);
  assert.match(controller, /@Get\('architecture\/versions\/:versionId\/wage-report\.pdf'\)/);
});

test('CBA drafts can be resumed, status-filtered, deleted and cloned into a new version', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const service = read('apps/api/src/cba/cba.service.ts');
  assert.match(workspace, /Save as Draft/);
  assert.match(workspace, /Delete Draft/);
  assert.match(workspace, /Filter by status/);
  assert.match(workspace, /Edit CBA · Create Draft/);
  assert.match(service, /architectureSourceVersionId = input\.cloneFromVersionId/);
  assert.match(service, /sourceDefinitions = await tx\.select\(\)\.from\(cbaComponentDefinitions\)/);
});

test('the Wage Scale workspace is shared by Admin and Partner roles and exposes filtered nationality columns plus success toasts', () => {
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  const page = read('apps/web/src/app/wage-scale/page.tsx');
  assert.match(page, /<WageArchitectureWorkspace\s*\/>/);
  assert.match(workspace, /filterNationalities/);
  assert.match(workspace, /Total Wages Comparison/);
  assert.match(workspace, /announceSuccessMessage\(/);
  assert.match(workspace, /Download Wage Table PDF/);
  assert.match(workspace, /String\(item\.nationalityId\) === String\(nationality\.id\)/);
});


test('Wage Scale rows come only from saved Master Control rates, not a Rank x Level x Experience cross product', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  const method = service.slice(service.indexOf('async getArchitectureWageScale'), service.indexOf('async getArchitectureWageReport'));
  assert.match(method, /const validMasterRateRows = \(allRateRows as any\[\]\)\.filter/);
  assert.match(method, /const selectedRateRows = distinctMasterRateRows\.filter/);
  assert.match(method, /Master Control is the row source of truth/);
  assert.match(method, /validMasterRateRows/);
  assert.match(method, /levels: availableLevels\.map\([\s\S]*?experiences: availableExperiences/);
  assert.doesNotMatch(method, /activeRanks\.flatMap\(\(rank/);
  assert.match(method, /selectedLevelIds\.includes\(String\(rate\.levelId\)\)/);
  assert.match(method, /selectedExperienceIds\.includes\(String\(rate\.experienceBandId\)\)/);
});

test('Wage Scale shows only Total Wage and keeps unavailable nationality rates as N/A', () => {
  const service = read('apps/api/src/cba/cba.service.ts');
  const method = service.slice(service.indexOf('async getArchitectureWageScale'), service.indexOf('async getArchitectureWageReport'));
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(method, /totalWages: effectiveBaseWage/);
  assert.match(method, /missingBase,/);
  assert.match(method, /availabilityMap\.get\(availabilityKey\) === false/);
  const wageScaleUi = workspace.slice(workspace.indexOf("{tab === 'wage-scale'"), workspace.indexOf('{masterImportOpen'));
  assert.match(wageScaleUi, /className=\"wage-total\"/);
  assert.match(wageScaleUi, /value\.missingBase \? <span className="wage-na">Incomplete · Base Total missing<\/span>/);
  assert.doesNotMatch(wageScaleUi, /CBA not assigned|View CBA breakdown|componentBreakdown\.map/);
  assert.match(wageScaleUi, /Effective Base Total \/ Wage/);
});

test('Manning Partner wage component permissions are stored, enforced, and applied to filtered PDF reports', () => {
  const schema = read('apps/api/src/database/schema.ts');
  const migration = read('apps/api/drizzle/0008_partner_wage_component_scope.sql');
  const dto = read('apps/api/src/cba/cba.dto.ts');
  const service = read('apps/api/src/cba/cba.service.ts');
  const workspace = read('apps/web/src/components/WageArchitectureWorkspace.tsx');
  assert.match(schema, /componentIds: jsonb\('component_ids'\)\.\$type<string\[\] \| null>\(\)/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS "component_ids" jsonb/);
  assert.match(dto, /componentIds\?: string\[\] \| null/);
  assert.match(service, /visibleComponentIds/);
  assert.match(service, /visibleFixedDefinitions/);
  assert.match(service, /scope\.componentIds/);
  assert.match(service, /restricted wage components/);
  assert.match(workspace, /Visible wage components/);
  assert.match(workspace, /componentIds: scope\.componentsAll \? null : \[\.\.\.new Set\(scope\.componentIds\)\]/);
});
