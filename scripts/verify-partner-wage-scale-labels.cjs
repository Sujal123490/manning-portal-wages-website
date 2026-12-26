const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'apps/web/src/components/WageArchitectureWorkspace.tsx'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const apiPackage = JSON.parse(fs.readFileSync(path.join(root, 'apps/api/package.json'), 'utf8'));
const webPackage = JSON.parse(fs.readFileSync(path.join(root, 'apps/web/package.json'), 'utf8'));

test('partner-facing labels are enabled only for real Partner sessions and Partner preview', () => {
  assert.match(source, /const partnerWageScaleView\s*=\s*!internal\s*\|\|\s*Boolean\(previewPartnerOrgId\)/);
});

test('Partner heading removes the word Comparison while Admin keeps the comparison heading', () => {
  assert.match(source, /partnerWageScaleView\s*\?\s*'Total Wages'\s*:\s*'Total Wages Comparison'/);
});

test('Partner version selector is labelled Wage Scale while Admin keeps CBA / version', () => {
  assert.match(source, /partnerWageScaleView\s*\?\s*'Wage Scale'\s*:\s*'CBA \/ version'/);
  assert.match(source, /partnerWageScaleView\s*\?\s*'Select Wage Scale'\s*:\s*'Select CBA'/);
});

test('Partner sees CBA-free display titles without modifying stored titles or option identity', () => {
  assert.match(source, /function partnerWageScaleTitle\(value: unknown\)/);
  assert.match(source, /\.replace\(\/\\bCBA\\b\/gi, ' '\)/);
  assert.match(source, /partnerWageScaleView\s*\?\s*partnerWageScaleTitle\(version\.title\)\s*:\s*version\.title/);
  assert.match(source, /<option key=\{version\.id\} value=\{version\.id\}/);
});

test('Partner copy avoids internal CBA/comparison terminology', () => {
  assert.match(source, /'View the final Total Wage for each saved Rank \+ Level row for your assigned nationalities\.'/);
});

test('Admin comparison wording and partner management gates remain intact', () => {
  assert.match(source, /'Total Wages Comparison'/);
  assert.match(source, /internal && !previewPartnerOrgId && <><button type="button" className="wage-secondary"[^]*?Download CBA CSV/);
  assert.match(source, /if \(\(!internal \|\| previewPartnerOrgId\) && nextTab !== 'wage-scale'\) return/);
});

test('release metadata is aligned at v0.7.9.79', () => {
  assert.equal(packageJson.version, '0.7.9.79');
  assert.equal(apiPackage.version, '0.7.9.79');
  assert.equal(webPackage.version, '0.7.9.79');
  assert.match(source, /portalVersion: '0\.7\.9\.79'/);
});
