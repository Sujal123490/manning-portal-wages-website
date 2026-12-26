const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

test('Inter is self-hosted by Next Font and attached to the root body', () => {
  const layout = read('apps/web/src/app/layout.tsx');
  const css = read('apps/web/src/app/globals.css');
  assert.match(layout, /import\s+\{\s*Inter\s*\}\s+from\s+['"]next\/font\/google['"]/);
  assert.match(layout, /subsets:\s*\[['"]latin['"]\]/);
  assert.match(layout, /variable:\s*['"]--font-inter['"]/);
  assert.match(layout, /<body\s+className=\{inter\.variable\}/);
  assert.match(css, /--font:\s*var\(--font-inter\)/);
  assert.doesNotMatch(css, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
});

test('Next assets stay same-origin; no unused path prefix is configured', () => {
  const config = read('apps/web/next.config.ts');
  assert.doesNotMatch(config, /\bassetPrefix\s*:|\bbasePath\s*:/);
  assert.match(config, /const nextConfig:\s*NextConfig/);
});

test('CSP keeps the nonce-based same-origin script policy and permits self-hosted fonts', () => {
  const middleware = read('apps/web/src/middleware.ts');
  const policyBuilder = read('apps/web/src/lib/content-security-policy.ts');
  assert.match(middleware, /buildContentSecurityPolicy/);
  assert.doesNotMatch(policyBuilder, /['\"]strict-dynamic['\"]/);
  assert.match(policyBuilder, /style-src 'self' 'unsafe-inline'/);
  assert.match(policyBuilder, /font-src 'self' data:/);
  assert.match(middleware, /requestHeaders\.set\('Content-Security-Policy', contentSecurityPolicy\)/);
  assert.match(middleware, /response\.headers\.set\('Content-Security-Policy', contentSecurityPolicy\)/);
});
