import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { resolveOAuthWebOrigin } from '../apps/api/src/auth/oauth-redirect.util.ts';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

test('production OAuth origin never falls back to localhost', () => {
  const oldNodeEnv = process.env.NODE_ENV;
  const oldWebOrigin = process.env.WEB_ORIGIN;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.WEB_ORIGIN;
    assert.equal(resolveOAuthWebOrigin(), null);

    process.env.WEB_ORIGIN = 'http://localhost:3000';
    assert.equal(resolveOAuthWebOrigin(), null, 'production must reject insecure HTTP origins');

    process.env.WEB_ORIGIN = 'https://seaspanportalv07979-web.vercel.app/';
    assert.equal(resolveOAuthWebOrigin(), 'https://seaspanportalv07979-web.vercel.app');

    process.env.WEB_ORIGIN = 'not-a-url';
    assert.equal(resolveOAuthWebOrigin(), null);
  } finally {
    if (oldNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldNodeEnv;
    if (oldWebOrigin === undefined) delete process.env.WEB_ORIGIN;
    else process.env.WEB_ORIGIN = oldWebOrigin;
  }
});

test('the API controller uses the validated origin for both providers', () => {
  const controller = read('apps/api/src/auth/auth.controller.ts');
  assert.match(controller, /resolveOAuthWebOrigin\(\)/);
  assert.match(controller, /oauthOriginUnavailable\(response\)/);
  assert.doesNotMatch(controller, /process\.env\.WEB_ORIGIN\s*\|\|\s*['"]http:\/\/localhost:3000/);
  assert.match(controller, /@Get\('providers'\)/);
  assert.match(controller, /statusCode: 503/);
  assert.doesNotMatch(controller, /response\.redirect\(`\$\{webOrigin\}\/\?auth=(?:google|microsoft)-not-configured`\)/, 'missing provider credentials must not redirect to an error page');
});

test('production provider redirect URLs use the frontend same-origin API proxy', () => {
  const readme = read('README.md');
  const nextConfig = read('apps/web/next.config.ts');
  const origin = 'https://seaspanportalv07979-web.vercel.app';
  assert.ok(readme.includes(`GOOGLE_REDIRECT_URI=${origin}/api/auth/google/callback`));
  assert.ok(readme.includes(`MICROSOFT_REDIRECT_URI=${origin}/api/auth/microsoft/callback`));
  assert.match(nextConfig, /source:\s*['"]\/api\/:path\*['"]/) ;
  assert.match(nextConfig, /destination:\s*`\$\{target\}\/api\/:path\*`/);
});
