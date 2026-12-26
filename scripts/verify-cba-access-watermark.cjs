const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const cba = read('apps/api/src/cba/cba.service.ts');
const cbaController = read('apps/api/src/cba/cba.controller.ts');
const authController = read('apps/api/src/auth/auth.controller.ts');
const schema = read('apps/api/src/database/schema.ts');
const cbaPage = read('apps/web/src/components/CbaWorkspace.tsx');
const pdfViewer = read('apps/web/src/components/SeaspanPdfViewerClient.tsx');
const watermark = read('apps/web/src/components/SessionWatermark.tsx');
const rootLayout = read('apps/web/src/app/layout.tsx');
const css = read('apps/web/src/app/globals.css');

test('partner CBA list is scoped to the authenticated active Manning Partner organisation', () => {
  assert.match(cba, /eq\(organisations\.id, actor\.organisationId\)/);
  assert.match(cba, /partnerOrganisation\.type !== 'manning_partner'/);
  assert.match(cba, /!partnerOrganisation\.isActive/);
  assert.match(cba, /eq\(cbaVersionAccess\.organisationId, partnerOrganisation\.id\)/);
  assert.match(cba, /latestPublishedByCba/);
  assert.match(cba, /rows = \[\.\.\.latestPublishedByCba\.values\(\)\]\.filter/);
  assert.match(cba, /row\.version\.status !== 'published'/);
});

test('individual CBA detail and PDF access require an explicit view grant and published version', () => {
  assert.match(cba, /eq\(cbaVersionAccess\.cbaVersionId, versionId\)/);
  assert.match(cba, /eq\(cbaVersionAccess\.organisationId, actor\.organisationId\)/);
  assert.match(cba, /eq\(cbaVersionAccess\.canView, true\)/);
  assert.match(cba, /record\.version\.status !== 'published'/);
  assert.match(cbaController, /@Get\(':versionId\/document'\)/);
  assert.match(cbaController, /this\.cbaService\.getPdf\(versionId, request\.user!\)/);
});

test('access assignment validates IDs, active partner type, and atomically persists/reactivates grants', () => {
  assert.match(cba, /const UUID_PATTERN = \//);
  assert.match(cba, /UUID_PATTERN\.test\(value\)/);
  assert.match(cba, /eq\(organisations\.type, 'manning_partner'\)/);
  assert.match(cba, /eq\(organisations\.isActive, true\)/);
  assert.match(cba, /await this\.db\.transaction\(async \(tx: any\) => \{/);
  assert.match(cba, /tx\.update\(cbaVersionAccess\)\.set\(\{ canView: false \}\)/);
  assert.match(cba, /tx\.insert\(cbaVersionAccess\)\.values/);
  assert.match(cba, /set\(\{ canView: true, grantedBy: actor\.id, nationalityIds, componentIds: scope\.componentIds \}\)/);
  assert.match(cba, /cba\.partner_access_updated/);
});

test('multiple CBA assignments are supported with a unique version/organisation grant key', () => {
  assert.match(schema, /versionOrgUnique: uniqueIndex\('cba_version_access_version_org_unique'\)\.on\(table\.cbaVersionId, table\.organisationId\)/);
  assert.match(cba, /input\.organisationIds\s*\|\|\s*\[\]\)\.map/);
  assert.match(cba, /for \(const scope of scopes\)/);
  assert.match(cba, /existingByOrganisation/);
});


test('bulk access updates soft-revoke removed active partners while preserving dormant grants', () => {
  assert.match(cba, /const mutablePartnerIds = activePartnerRows\.map/);
  assert.match(cba, /inArray\(cbaVersionAccess\.organisationId, mutablePartnerIds\)/);
  assert.match(cba, /set\(\{ canView: false \}\)/);
  assert.match(cba, /revokedOrganisationIds/);
  assert.match(cba, /cba\.partner_access_updated/);
});

test('partner response is read-only and omits internal component breakdown and notes', () => {
  assert.match(cbaController, /@Put\('versions\/:versionId\/components'\)[\s\S]*?@Roles\('super_admin', 'seaspan_admin', 'wage_scale_editor'\)/);
  assert.match(cba, /notes: isInternal\(actor\) \? row\.master\.notes : null/);
  assert.match(cba, /metadata: \{\s*nationality: component\.metadata/);
});

test('publication requires approval and at least one can-view assignment', () => {
  assert.match(cba, /row\.version\.status !== 'approved'/);
  assert.match(cba, /eq\(cbaVersionAccess\.cbaVersionId, versionId\), eq\(cbaVersionAccess\.canView, true\)/);
  assert.match(cba, /Assign at least one Manning Partner before publishing/);
});

test('CBA search includes agreement, partner and rank fields', () => {
  assert.match(cba, /row\.master\.title, row\.master\.agreementReference, row\.version\.currency/);
  assert.match(cba, /grant\.organisationName/);
  assert.match(cba, /rankName: wageComponents\.rankNameSnapshot/);
  assert.match(cba, /rankCode: wageComponents\.rankCodeSnapshot/);
});

test('CBA create, edit, component, access, approval, publishing and archive actions are audited', () => {
  for (const action of [
    'cba.master_created', 'cba.version_created', 'cba.version_updated', 'cba.components_replaced',
    'cba.partner_access_updated', 'cba.pdf_uploaded', 'cba.submitted_for_review',
    'cba.version_approved', 'cba.version_rejected_to_draft', 'cba.version_published', 'cba.version_archived',
  ]) assert.ok(cba.includes(action), `Missing audit action: ${action}`);
});

test('version history and effective dates are represented in the data model and API', () => {
  assert.match(schema, /effectiveFrom: date\('effective_from'\)/);
  assert.match(schema, /effectiveTo: date\('effective_to'\)/);
  assert.match(schema, /versionNumber: integer\('version_number'\)/);
  assert.match(schema, /versionUnique: uniqueIndex\('cba_versions_number_unique'\)/);
  assert.match(cbaController, /@Post\('masters\/:cbaId\/versions'\)/);
  assert.match(cbaController, /@Get\(':versionId'\)/);
});

test('partner API hides internal wage component details', () => {
  assert.match(cba, /const visibleComponents = isInternal\(actor\) \? componentScopedComponents : componentScopedComponents\.map/);
  assert.match(cba, /metadata: \{\s*nationality: component\.metadata\?\.nationality/);
  assert.match(cba, /level: component\.metadata\?\.level/);
  assert.match(cba, /experience: component\.metadata\?\.experience/);
  assert.match(cba, /notes: isInternal\(actor\) \? row\.master\.notes : null/);
});

test('partner dashboard has a manual refresh and fetches the CBA list without cache', () => {
  assert.match(cbaPage, /api<WageVersion\[]>\('\/cba'\)/);
  assert.match(cbaPage, /onClick=\{\(\) => void refresh\(\)\}/);
  assert.match(cbaPage, /No CBA wage scales are currently visible/);
  assert.match(cbaPage, /credentials: 'include'/);
  assert.match(cbaPage, /cache: 'no-store'/);
});

test('session endpoint exposes current session reference, not session cookie/token', () => {
  assert.match(authController, /sessionId: user\.sessionId/);
  assert.doesNotMatch(authController, /sp_session\s*:\s*token/);
});

test('global watermark is mounted and repeats identity, organisation, timestamp and session reference', () => {
  assert.match(rootLayout, /<SessionWatermark \/>/);
  assert.match(watermark, /fetch\(`\$\{API\}\/auth\/me`/);
  assert.match(watermark, /Array\.from\(\{ length: 30 \}/);
  assert.match(watermark, /user\.email/);
  assert.match(watermark, /user\.organisation/);
  assert.match(watermark, /const stamp = useMemo/);
  assert.match(watermark, /SESSION \$\{sessionRef\}/);
});

test('PDF viewer repeats watermark on each page and preserves it through scroll/zoom/page changes', () => {
  assert.match(pdfViewer, /className="spdf-page-watermark"/);
  assert.match(pdfViewer, /Array\.from\(\{ length: 12 \}/);
  assert.match(pdfViewer, /SESSION \$\{sessionRef\}/);
  assert.match(pdfViewer, /setScale/);
  assert.match(pdfViewer, /scrollIntoView/);
  assert.match(css, /\.spdf-page-watermark \{ position: absolute/);
  assert.match(css, /\.session-watermark-pattern \{[^}]*repeat\(5, minmax\(250px, 1fr\)\)/);
  assert.match(css, /grid-auto-rows: 78px/);
  assert.match(css, /rgba\(105, 77, 91, \.24\)/);
  assert.match(css, /pointer-events: none/);
});

test('server burns user, organisation, timestamp and session reference into every PDF page', () => {
  assert.match(cba, /for \(const page of pdf\.getPages\(\)\)/);
  assert.match(cba, /VIEWED BY \$\{username\} \| \$\{actor\.email\} \| \$\{actor\.organisationName\} \| \$\{issuedAt\} \| REF \$\{actor\.sessionId\.slice\(0, 8\)\}/);
  assert.match(cba, /watermarkUsername: actor\.fullName/);
});

test('vessel-search support is documented as not represented in the current source schema/workbook', () => {
  assert.doesNotMatch(schema, /vesselType|vessel_type/);
  assert.doesNotMatch(read('data/seaspan-wage-scales-import.json'), /"vessel(Type)?"\s*:/);
});
