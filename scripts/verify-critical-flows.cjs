const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const exists = (relative) => fs.existsSync(path.join(root, relative));

const authController = read('apps/api/src/auth/auth.controller.ts');
const authService = read('apps/api/src/auth/auth.service.ts');
const oauthRedirect = read('apps/api/src/auth/oauth-redirect.util.ts');
const main = read('apps/api/src/main.ts');
const cbaController = read('apps/api/src/cba/cba.controller.ts');
const cbaService = read('apps/api/src/cba/cba.service.ts');
const cbaDto = read('apps/api/src/cba/cba.dto.ts');
const fpdController = read('apps/api/src/fpd/fpd.controller.ts');
const fpdService = read('apps/api/src/fpd/fpd.service.ts');
const adminController = read('apps/api/src/admin/admin.controller.ts');
const adminService = read('apps/api/src/admin/admin.service.ts');
const sessionGuard = read('apps/api/src/common/session.guard.ts');
const rolesGuard = read('apps/api/src/common/roles.guard.ts');

function decoratedRoute(source, decorator, route, roleSnippet) {
  const escaped = route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`${decorator}\\('${escaped}'\\)[\\s\\S]{0,220}${roleSnippet}`);
  assert.match(source, regex, `${decorator} ${route} should be present with expected role constraints`);
}

test('FLOW-0.6.4: all documented Next.js pages have concrete App Router page files', () => {
  const routes = [
    '/', '/dashboard', '/admin', '/cba', '/fpd', '/forgot-password',
    '/reset-password', '/accept-invitation', '/security',
  ];
  for (const route of routes) {
    const file = route === '/' ? 'apps/web/src/app/page.tsx' : `apps/web/src/app${route}/page.tsx`;
    assert.ok(exists(file), `Missing page implementation for ${route}`);
  }
});

test('FLOW-0.6.4: password login validates inputs before service-level rate limiting', () => {
  assert.match(authController, /@Post\('login'\)[\s\S]{0,500}@SkipThrottle\(\)/);
  assert.match(authController, /login\(@Body\(\) body: LoginDto/);
  assert.match(main, /new ValidationPipe\(\{\s*whitelist:\s*true,\s*forbidNonWhitelisted:\s*true,\s*transform:\s*true\s*\}\)/);
  assert.match(authService, /password-login-ip-account/);
  assert.match(authService, /password-login-account/);
  assert.match(authService, /password-login-ip', loginIp, 300/);
});

test('FLOW-0.6.4: email OTP is required before an HTTP-only session is issued', () => {
  assert.match(authController, /@Post\('verify-otp'\)[\s\S]{0,240}verifyOtp\(@Body\(\) body: VerifyOtpDto/);
  assert.match(authController, /response\.cookie\('sp_session', result\.sessionToken, sessionCookieOptions\(maxAge\)\)/);
  assert.match(authController, /httpOnly:\s*true/);
  assert.match(authService, /mfaMethod:\s*'email_otp'/);
  assert.match(authService, /await this\.issueEmailOtp\(user, metadata/);
});

test('FLOW-0.6.4: OAuth callbacks do not bypass email OTP verification', () => {
  assert.match(authController, /completeGoogleOAuth\(code, state/);
  assert.match(authController, /oauthOtpRedirect\(webOrigin, 'google', result\.email\)/);
  assert.match(authController, /completeMicrosoftOAuth\(code, state/);
  assert.match(authController, /oauthOtpRedirect\(webOrigin, 'microsoft', result\.email\)/);
  assert.match(oauthRedirect, /target\.hash = new URLSearchParams/);
  assert.doesNotMatch(oauthRedirect, /target\.search|searchParams\.set/);
  assert.match(authService, /Microsoft identity proves[\s\S]{0,260}issueEmailOtp/);
});

test('FLOW-0.6.8: CBA creation, editing, component management and assignment require internal edit roles', () => {
  decoratedRoute(cbaController, '@Post', 'masters', "@Roles\\('super_admin', 'seaspan_admin', 'wage_scale_editor'\\)");
  decoratedRoute(cbaController, '@Put', 'versions/:versionId/components', "@Roles\\('super_admin', 'seaspan_admin', 'wage_scale_editor'\\)");
  decoratedRoute(cbaController, '@Put', 'versions/:versionId/access', "@Roles\\('super_admin', 'seaspan_admin', 'wage_scale_editor'\\)");
  assert.match(cbaService, /Only draft versions can be edited/);
  assert.match(cbaService, /Wage components can only be changed while the version is in draft/);
});

test('FLOW-0.6.8: CBA review, approval, rejection and publication enforce workflow state', () => {
  assert.match(cbaService, /Only draft versions can be submitted for review/);
  assert.match(cbaService, /Only versions awaiting review can be approved/);
  assert.match(cbaService, /Only versions awaiting review can be returned to draft/);
  assert.match(cbaService, /Only an Approved version can be published/);
  assert.match(cbaService, /Assign at least one Manning Partner before publishing this wage scale/);
});

test('FLOW-0.6.8: partner CBA listing and document access are bound to session organisation grants and Published state', () => {
  assert.match(cbaService, /actor\.organisationId/);
  assert.match(cbaService, /eq\(cbaVersionAccess\.organisationId, partnerOrganisation\.id\)/);
  assert.match(cbaService, /latestPublishedByCba/);
  assert.match(cbaService, /latestPublishedByCba\.values\(\)\]\.filter\(\(row: any\) => permitted\.has/);
  assert.match(cbaService, /record\.version\.status !== 'published'/);
  assert.match(cbaController, /@Get\(':versionId\/document'\)/);
});

test('FLOW-0.6.8: all CBA date inputs use strict calendar date validation and enforce date order', () => {
  assert.equal((cbaDto.match(/@IsCalendarDate\(\)/g) || []).length, 10);
  assert.match(cbaService, /effectiveTo < input\.effectiveFrom/);
  assert.match(cbaService, /effectiveTo < effectiveFrom/);
});

test('FLOW-0.6.10: admin API exposes organisation, domain, user, invitation, review, email and audit flows', () => {
  for (const pathText of [
    "@Get('overview')", "@Get('organisations')", "@Post('organisations')",
    "@Post('organisations/:id/domains')", "@Delete('organisations/:id/domains/:domainId')",
    "@Get('users')", "@Patch('users/:id/status')", "@Patch('users/:id/role')",
    "@Get('access-review')", "@Get('invitations')", "@Post('invitations')",
    "@Post('invitations/:id/revoke')", "@Get('email/status')", "@Post('email/test')", "@Get('audit-logs')",
  ]) assert.ok(adminController.includes(pathText), `Missing admin API route ${pathText}`);
});

test('FLOW-0.6.10: partner administrators are scoped to their own organisation and may invite partner users only', () => {
  assert.match(adminService, /input\.organisationId !== actor\.organisationId/);
  assert.match(adminService, /input\.role !== 'partner_user'/);
  assert.match(adminService, /eq\(users\.organisationId, actor\.organisationId\)/);
  assert.match(adminService, /invitation\.organisationId !== actor\.organisationId/);
});

test('FLOW-0.6.10: only Super Admin can change roles and last Super Admin protection exists', () => {
  assert.match(adminService, /Only a Super Admin can change portal roles/);
  assert.match(adminService, /The last active super administrator cannot be suspended or revoked/);
  decoratedRoute(adminController, '@Patch', 'users/:id/role', "@Roles\\('super_admin'\\)");
});

test('FPD flow: PDF upload is size/type/signature validated before private storage', () => {
  assert.match(fpdController, /diskBufferedFileUpload\('file', configuredFpdUploadLimitBytes\)/);
  assert.match(fpdService, /file\.mimetype !== 'application\/pdf'/);
  assert.match(fpdService, /subarray\(0, 5\)\.toString\('ascii'\) !== '%PDF-'/);
  assert.match(fpdService, /writeFile\(path, file\.buffer, \{ flag: 'wx', mode: 0o600 \}\)/);
});

test('FPD flow: publication requires a valid PDF page count and at least one partner grant', () => {
  assert.match(fpdService, /row\.version\.pageCount < 1/);
  assert.match(fpdService, /Only a draft PDF version can be published/);
  assert.match(fpdService, /Assign at least one Manning Partner before publishing this manual/);
  assert.match(fpdService, /findStoredPdfPath\(row\.document\.storageKey\)/);
});

test('FPD flow: partner listing is limited to published versions granted to the authenticated organisation', () => {
  assert.match(fpdService, /eq\(fpdManualAccess\.organisationId, actor\.organisationId\)/);
  assert.match(fpdService, /row\.version\.status === 'published' && allowed\.has\(row\.version\.id\)/);
  assert.match(fpdService, /eq\(fpdManualAccess\.canView, true\)/);
});

test('session and authorization guards enforce active account, active organisation, session and role checks', () => {
  assert.match(sessionGuard, /isNull\(sessions\.revokedAt\)/);
  assert.match(sessionGuard, /gt\(sessions\.expiresAt, new Date\(\)\)/);
  assert.match(sessionGuard, /eq\(users\.status, 'active'\)/);
  assert.match(sessionGuard, /eq\(organisations\.isActive, true\)/);
  assert.match(rolesGuard, /roles\.includes\(role\)/);
});

test('frontend navigation uses only implemented internal page routes', () => {
  const appRoot = path.join(root, 'apps/web/src/app');
  const files = [];
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.tsx')) files.push(full);
    }
  };
  walk(appRoot);
  const routes = new Set(['/']);
  const pages = [];
  const collectPages = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) collectPages(full);
      else if (entry.name === 'page.tsx') pages.push(full);
    }
  };
  collectPages(appRoot);
  for (const file of pages) {
    const relative = path.relative(appRoot, path.dirname(file)).split(path.sep).filter(Boolean);
    routes.add(relative.length ? `/${relative.join('/')}` : '/');
  }
  const broken = [];
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const patterns = [/(?:href|router\.(?:push|replace|prefetch))\s*=\s*['"](\/[A-Za-z0-9_/-]*)['"]/g,
      /router\.(?:push|replace|prefetch)\(['"](\/[A-Za-z0-9_/-]*)['"]\)/g];
    for (const pattern of patterns) {
      let match;
      while ((match = pattern.exec(source))) if (!routes.has(match[1])) broken.push(`${path.relative(root, file)} -> ${match[1]}`);
    }
  }
  assert.deepEqual(broken, [], `Broken internal route links found: ${broken.join('; ')}`);
});

test('session credentials are not persisted in browser localStorage or sessionStorage', () => {
  const webRoot = path.join(root, 'apps/web/src');
  const files = [];
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(tsx?|jsx?)$/.test(entry.name)) files.push(full);
    }
  };
  walk(webRoot);
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /(?:localStorage|sessionStorage)\s*\.\s*setItem\s*\(/, `${path.relative(root, file)} persists browser-side state`);
  }
  assert.match(authController, /httpOnly:\s*true/);
});

test('auth /me returns a single session trace ID and never returns a session token', () => {
  const meBody = authController.match(/me\(@Req\(\) request: Request\)\s*\{[\s\S]*?return\s*\{([\s\S]*?)\};/);
  assert.ok(meBody, 'Could not locate /auth/me response body');
  assert.equal((meBody[1].match(/sessionId:/g) || []).length, 1, 'sessionId should be declared once');
  assert.doesNotMatch(meBody[1], /sessionToken|tokenHash|sp_session/);
});


test('PDF viewer implements best-effort print/save deterrence and documents screenshot limitations', () => {
  const viewer = read('apps/web/src/components/SeaspanPdfViewerClient.tsx');
  const css = read('apps/web/src/app/globals.css');
  assert.match(viewer, /key === 's'/);
  assert.match(viewer, /event\.preventDefault\(\)/);
  assert.doesNotMatch(viewer, /window\.print\s*\(/);
  const printBlocker = read('apps/web/src/lib/print-shortcut-blocker.ts');
  assert.match(printBlocker, /keyboardEvent\.ctrlKey \|\| keyboardEvent\.metaKey/);
  assert.match(printBlocker, /keyboardEvent\.key\.toLowerCase\(\) === 'p'/);
  assert.match(viewer, /contextmenu/);
  assert.match(css, /@media print[\s\S]*?\.spdf-viewer-overlay\s*\{\s*display:\s*none !important;\s*\}/);
  assert.match(viewer, /authenticated PDF bytes received by the browser/);
});
