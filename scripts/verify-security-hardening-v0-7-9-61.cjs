const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const pkg = (file) => JSON.parse(read(file));

test('security release aligns package versions and patched dependency lines', () => {
  for (const file of ['package.json', 'apps/api/package.json', 'apps/web/package.json']) {
    assert.equal(pkg(file).version, '0.7.9.79');
  }
  const api = pkg('apps/api/package.json');
  assert.match(api.dependencies['@nestjs/core'], /^\^11\./);
  assert.match(api.dependencies['@nestjs/platform-express'], /^\^11\./);
  assert.match(api.dependencies['@nestjs/config'], /^\^4\./);
  assert.match(api.dependencies['drizzle-orm'], /^\^0\.45\./);
  assert.match(api.dependencies.nodemailer, /^\^10\./);
  const overrides = pkg('package.json').overrides;
  for (const key of ['body-parser', 'multer', 'unzipper', 'tmp', 'uuid', 'lodash']) assert.ok(overrides[key]);
  assert.match(pkg('package.json').scripts['ci:verify'], /security:audit/);
  assert.equal(pkg('package.json').engines.node, '>=22.24.0');
  assert.equal(pkg('apps/api/package.json').engines.node, '>=22.24.0');
  assert.equal(pkg('apps/web/package.json').engines.node, '>=22.24.0');
});

test('all CBA and FPD multipart routes use private disk-backed temporary uploads', () => {
  const cba = read('apps/api/src/cba/cba.controller.ts');
  const fpd = read('apps/api/src/fpd/fpd.controller.ts');
  assert.doesNotMatch(cba + fpd, /FileInterceptor\('file', \{ limits:/);
  assert.match(cba, /diskBufferedFileUpload\('file'/);
  assert.match(fpd, /diskBufferedFileUpload\('file', configuredFpdUploadLimitBytes\)/);
  assert.match(read('apps/api/src/cba/cba.module.ts'), /UploadConcurrencyInterceptor/);
  assert.match(read('apps/api/src/fpd/fpd.module.ts'), /UploadConcurrencyInterceptor/);
  const helper = read('apps/api/src/common/disk-upload.util.ts');
  assert.match(helper, /diskStorage\(/);
  assert.match(helper, /MAX_CONCURRENT_UPLOADS_PER_PROCESS = 2/);
  assert.match(helper, /limits: \{/);
  assert.match(helper, /fileSize: resolvedFileSize/);
  assert.match(helper, /class UploadConcurrencyInterceptor/);
  assert.match(helper, /HttpStatus\.TOO_MANY_REQUESTS/);
  assert.match(helper, /new HttpException\(/);
  assert.match(helper, /randomUUID\(\)/);
  assert.match(helper, /finalize\(/);
  assert.match(helper, /unlink\(temporaryPath\)/);
  assert.match(fpd, /limit: 2, ttl: 60_000/);
  assert.match(read('apps/api/src/fpd/fpd.service.ts'), /Math\.min\([^\n]*50\)/);
});

test('web app uses per-request nonce CSP and required security headers', () => {
  const middleware = read('apps/web/src/middleware.ts');
  for (const directive of ['default-src', 'nonce-', 'strict-dynamic', 'connect-src', 'object-src', 'frame-ancestors']) {
    assert.ok(middleware.includes(directive));
  }
  assert.match(middleware, /Strict-Transport-Security/);
  assert.match(middleware, /x-forwarded-proto/);
  assert.match(middleware, /max-age=31536000/);
  assert.match(middleware, /Permissions-Policy/);
  assert.match(middleware, /X-Content-Type-Options/);
  assert.match(middleware, /X-Frame-Options/);
  assert.match(read('apps/web/next.config.ts'), /poweredByHeader:\s*false/);
});

test('API throttling uses an untrusted-cookie-safe IP bucket; auth and uploads keep route-level limits', () => {
  const guard = read('apps/api/src/common/session-aware-throttler.guard.ts');
  assert.match(guard, /return `ip:\$\{address\}`/);
  assert.doesNotMatch(guard, /request\.cookies|sp_session|sessionKey/);
  assert.match(read('apps/api/src/app.module.ts'), /limit: 120/);
  assert.match(read('apps/api/src/auth/auth.controller.ts'), /@Throttle/);
  assert.match(read('apps/api/src/cba/cba.controller.ts'), /limit: 5, ttl: 60_000/);
});

test('production DB enforces TLS; idle timeout is 60 minutes; health endpoint exposes status only', () => {
  assert.match(read('apps/api/src/database/database.module.ts'), /sslmode=require/);
  assert.match(read('apps/api/src/database/database.module.ts'), /verify-full/);
  assert.match(read('apps/api/src/common/session.guard.ts'), /SESSION_IDLE_TIMEOUT_MINUTES \|\| 60/);
  const health = read('apps/api/src/health.controller.ts');
  assert.match(health, /return \{ status: 'ok' \}/);
  assert.doesNotMatch(health, /version|service/);
  assert.match(read('apps/api/src/main.ts'), /SESSION_COOKIE_SAME_SITE must remain strict or lax/);
  assert.match(read('apps/api/src/main.ts'), /allowedWebOrigins/);
});
