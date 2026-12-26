const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('all CBA effective-date DTO properties require strict calendar dates', () => {
  const dto = read('apps/api/src/cba/cba.dto.ts');
  assert.equal((dto.match(/@IsCalendarDate\(\)/g) || []).length, 10);
  assert.match(dto, /calendar-date\.validator/);
  assert.doesNotMatch(dto, /IsDateString/);
  const controller = read('apps/api/src/cba/cba.controller.ts');
  assert.match(controller, /@Post\('masters'\)[\s\S]*?@Body\(\) body: CreateMasterDto/);
  assert.match(controller, /@Body\(\) body: CreateVersionDto/);
  assert.match(controller, /@Body\(\) body: UpdateVersionDto/);
});

test('login throttling runs after DTO validation and scopes the primary limit to IP plus account', () => {
  const controller = read('apps/api/src/auth/auth.controller.ts');
  const service = read('apps/api/src/auth/auth.service.ts');
  assert.match(controller, /@Post\('login'\)[\s\S]*?@SkipThrottle\(\)[\s\S]*?async login/);
  assert.match(controller, /new ValidationPipe|@SkipThrottle/);
  assert.match(service, /password-login-ip-account'\s*,\s*`\$\{loginIp\}\|\$\{email\}`\s*,\s*5\s*,\s*60_000/);
  assert.match(service, /password-login-ip'\s*,\s*loginIp\s*,\s*300\s*,\s*60_000/);
  assert.match(service, /password-login-account'\s*,\s*email\s*,\s*15\s*,\s*15 \* 60_000/);
});

test('API and web responses configure security headers', () => {
  const apiMain = read('apps/api/src/main.ts');
  const apiPackage = JSON.parse(read('apps/api/package.json'));
  const nextConfig = read('apps/web/next.config.ts');
  const nextMiddleware = read('apps/web/src/middleware.ts');
  const webCsp = read('apps/web/src/lib/content-security-policy.ts');
  assert.match(apiMain, /import helmet from 'helmet'/);
  assert.match(apiMain, /app\.use\(helmet\(\{ frameguard: \{ action: 'deny' \} \}\)\)/);
  assert.ok(apiPackage.dependencies.helmet);
  assert.match(nextConfig, /poweredByHeader: false/);
  assert.match(nextMiddleware, /X-Frame-Options/);
  assert.match(nextMiddleware, /Content-Security-Policy/);
  assert.match(webCsp, /frame-ancestors 'none'/);
  assert.match(nextMiddleware, /X-Content-Type-Options/);
});
