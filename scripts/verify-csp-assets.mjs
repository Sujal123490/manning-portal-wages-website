import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildContentSecurityPolicy } from '../apps/web/src/lib/content-security-policy.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

function parsePolicy(policy) {
  const directives = new Map();
  for (const part of policy.split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (!name) continue;
    assert.equal(directives.has(name), false, `duplicate CSP directive: ${name}`);
    directives.set(name, values);
  }
  return directives;
}

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return walk(full);
    return [full];
  });
}

test('production CSP allows same-origin Next chunks and nonce-bearing hydration without strict-dynamic', () => {
  const nonce = 'AQIDBAUGBwgJCgsMDQ4PEA==';
  const policy = buildContentSecurityPolicy({ nonce, apiOrigin: null, isProduction: true });
  const directives = parsePolicy(policy);
  const scripts = directives.get('script-src');

  assert.ok(scripts.includes("'self'"), 'same-origin /_next/static chunks must be allowed');
  assert.ok(scripts.includes(`'nonce-${nonce}'`), 'nonce-bearing inline hydration scripts must be allowed');
  assert.ok(!scripts.includes("'strict-dynamic'"), 'strict-dynamic must not suppress same-origin fallback');
  assert.ok(!scripts.includes("'unsafe-inline'"), 'script-src must not permit arbitrary inline scripts');
  assert.ok(!scripts.includes("'unsafe-eval'"), 'production must not permit eval');
  assert.ok(scripts.includes("'wasm-unsafe-eval'"), 'self-hosted PDF.js WASM decoders need the narrow WebAssembly CSP permission');
});

test('production CSP includes the required directives once and retains SVG data images', () => {
  const directives = parsePolicy(buildContentSecurityPolicy({
    nonce: 'AQIDBAUGBwgJCgsMDQ4PEA==', apiOrigin: null, isProduction: true,
  }));

  for (const name of ['default-src', 'script-src', 'style-src', 'font-src', 'img-src', 'connect-src', 'frame-ancestors']) {
    assert.ok(directives.has(name), `missing ${name}`);
  }
  assert.deepEqual(directives.get('default-src'), ["'self'"]);
  assert.ok(directives.get('img-src').includes('data:'), 'inline SVG data URIs must continue to load');
  assert.ok(directives.get('frame-ancestors').includes("'none'"));
  assert.ok(directives.get('object-src').includes("'none'"));
  assert.ok(directives.get('base-uri').includes("'self'"));
  assert.ok(directives.get('form-action').includes("'self'"));
});

test('Inter assets are self-hosted and external Google Fonts hosts are not required', () => {
  const layout = read('apps/web/src/app/layout.tsx');
  const webSource = path.join(root, 'apps/web/src');
  const sourceText = walk(webSource)
    .filter((file) => /\.(?:ts|tsx|js|jsx|css|html)$/i.test(file))
    .map((file) => fs.readFileSync(file, 'utf8'))
    .join('\n');

  assert.match(layout, /from ['"]next\/font\/google['"]/);
  assert.match(layout, /export const dynamic = ['"]force-dynamic['"];/);
  assert.match(layout, /className=\{inter\.variable\}/);
  assert.doesNotMatch(sourceText, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
});

test('font policy is limited to self-hosted and data fonts; stylesheet policy has no external Google host', () => {
  const directives = parsePolicy(buildContentSecurityPolicy({
    nonce: 'AQIDBAUGBwgJCgsMDQ4PEA==', apiOrigin: null, isProduction: true,
  }));
  assert.deepEqual(directives.get('font-src'), ["'self'", 'data:']);
  assert.deepEqual(directives.get('style-src'), ["'self'", "'unsafe-inline'"]);
});

test('production connect-src only includes an explicitly configured HTTPS API origin', () => {
  const external = parsePolicy(buildContentSecurityPolicy({
    nonce: 'AQIDBAUGBwgJCgsMDQ4PEA==', apiOrigin: 'https://api.example.test', isProduction: true,
  }));
  assert.deepEqual(external.get('connect-src'), ["'self'", 'https://api.example.test']);

  const sameOriginRewrite = parsePolicy(buildContentSecurityPolicy({
    nonce: 'AQIDBAUGBwgJCgsMDQ4PEA==', apiOrigin: null, isProduction: true,
  }));
  assert.deepEqual(sameOriginRewrite.get('connect-src'), ["'self'"]);
});

test('development-only eval and websocket allowances do not leak into production', () => {
  const nonce = 'AQIDBAUGBwgJCgsMDQ4PEA==';
  const production = parsePolicy(buildContentSecurityPolicy({ nonce, apiOrigin: null, isProduction: true }));
  const development = parsePolicy(buildContentSecurityPolicy({ nonce, apiOrigin: 'http://localhost:4000', isProduction: false }));

  assert.ok(!production.get('script-src').includes("'unsafe-eval'"));
  assert.ok(production.get('script-src').includes("'wasm-unsafe-eval'"));
  assert.ok(!production.get('connect-src').includes('ws:'));
  assert.ok(!production.get('connect-src').includes('wss:'));
  assert.ok(development.get('script-src').includes("'unsafe-eval'"));
  assert.ok(development.get('connect-src').includes('ws:'));
  assert.ok(development.get('connect-src').includes('wss:'));
});

test('middleware forwards the exact CSP to Next and emits it on the document response', () => {
  const middleware = read('apps/web/src/middleware.ts');
  assert.match(middleware, /requestHeaders\.set\('Content-Security-Policy', contentSecurityPolicy\)/);
  assert.match(middleware, /response\.headers\.set\('Content-Security-Policy', contentSecurityPolicy\)/);
  assert.match(middleware, /requestHeaders\.set\('x-nonce', nonce\)/);
  assert.match(middleware, /acceptsHtml/);
  assert.match(middleware, /Cache-Control', 'private, no-store, max-age=0, must-revalidate'/);
  assert.match(middleware, /NextResponse\.next\(\{ request: \{ headers: requestHeaders \} \}\)/);
  assert.doesNotMatch(middleware, /['\"]strict-dynamic['\"]/);
});

test('the web app does not define a second CSP in Next config or a meta tag', () => {
  const nextConfig = read('apps/web/next.config.ts');
  const layout = read('apps/web/src/app/layout.tsx');
  assert.doesNotMatch(nextConfig, /async\s+headers\s*\(/);
  assert.doesNotMatch(layout, /http-equiv\s*=\s*['"]Content-Security-Policy['"]/i);
});


test('web source emits CSP only from middleware, not duplicate route or meta policies', () => {
  const webSource = path.join(root, 'apps/web/src');
  const cspWriters = walk(webSource)
    .filter((file) => /\.(?:ts|tsx|js|jsx|html)$/i.test(file))
    .filter((file) => /\.set\(\s*['"]Content-Security-Policy['"]/.test(fs.readFileSync(file, 'utf8')))
    .map((file) => path.relative(root, file).replaceAll('\\', '/'));

  assert.deepEqual(cspWriters, ['apps/web/src/middleware.ts']);
  for (const configPath of ['vercel.json', 'netlify.toml', 'nginx.conf', 'apps/web/vercel.json']) {
    assert.equal(fs.existsSync(path.join(root, configPath)), false, `${configPath} must not add another CSP`);
  }
});
