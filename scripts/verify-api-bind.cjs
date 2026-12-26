const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'apps/api/src/main.ts'), 'utf8');
const env = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');

test('API listens on all interfaces by default', () => {
  assert.match(main, /const host = process\.env\.API_HOST \|\| '0\.0\.0\.0'/);
  assert.match(main, /await app\.listen\(port, host\)/);
});

test('API port selection is configurable and validated', () => {
  assert.match(main, /process\.env\.API_PORT \|\| process\.env\.PORT \|\| '4000'/);
  assert.match(main, /port < 1 \|\| port > 65535/);
});

test('startup failures are logged and terminate the API process', () => {
  assert.match(main, /bootstrap\(\)\.catch\(\(error\) => \{/);
  assert.match(main, /process\.exit\(1\)/);
});

test('environment template documents API bind host', () => {
  assert.match(env, /^API_HOST=0\.0\.0\.0$/m);
});

test('deployment guidance warns against localhost for separately hosted services', () => {
  assert.match(readme, /do \*\*not\*\* use `localhost` in `NEXT_PUBLIC_API_URL`/);
});


test('login and OTP browser requests have a finite timeout and explain API failures', () => {
  const loginPage = fs.readFileSync(path.join(root, 'apps/web/src/app/page.tsx'), 'utf8');
  assert.match(loginPage, /API_REQUEST_TIMEOUT_MS = 15_000/);
  assert.match(loginPage, /controller\.abort\(\)/);
  assert.match(loginPage, /fetchApi\(`\$\{apiBase\}\/auth\/login`/);
  assert.match(loginPage, /fetchApi\(`\$\{apiBase\}\/auth\/verify-otp`/);
  assert.match(loginPage, /timed out after/);
  assert.match(loginPage, /NEXT_PUBLIC_API_URL/);
});
