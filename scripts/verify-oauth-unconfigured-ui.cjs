const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const controller = read('apps/api/src/auth/auth.controller.ts');
const loginPage = read('apps/web/src/app/page.tsx');
const service = read('apps/api/src/auth/auth.service.ts');
const availability = read('apps/api/src/auth/oauth-provider-config.util.ts');

assert.match(controller, /@Get\('providers'\)/, 'API exposes an OAuth availability endpoint');
assert.match(controller, /redirectReady\s*&&\s*providers\.google/);
assert.match(controller, /redirectReady\s*&&\s*providers\.microsoft/);
assert.match(controller, /Google sign-in is not configured for this deployment/);
assert.match(controller, /Microsoft 365 sign-in is not configured for this deployment/);
assert.doesNotMatch(controller, /google-not-configured`\)/, 'missing Google credentials do not redirect to a query-string error page');
assert.doesNotMatch(controller, /microsoft-not-configured`\)/, 'missing Microsoft credentials do not redirect to a query-string error page');
assert.match(service, /oauthProviderAvailability\(\)/);
assert.match(availability, /GOOGLE_CLIENT_ID/);
assert.match(availability, /GOOGLE_CLIENT_SECRET/);
assert.match(availability, /GOOGLE_REDIRECT_URI/);
assert.match(availability, /MICROSOFT_CLIENT_ID/);
assert.match(availability, /MICROSOFT_CLIENT_SECRET/);
assert.match(availability, /MICROSOFT_REDIRECT_URI/);
assert.match(loginPage, /fetchApi\(`\$\{apiBase\}\/auth\/providers`/);
assert.match(loginPage, /const available = await isOAuthProviderAvailable\('google'\)/);
assert.match(loginPage, /const available = await isOAuthProviderAvailable\('microsoft'\)/);
assert.match(loginPage, /if \(!available\)\s*\{\s*setError\(/);
assert.match(loginPage, /window\.location\.assign\(`\$\{requireApiBase\(\)\}\/auth\/google`\)/);
assert.match(loginPage, /window\.location\.assign\(`\$\{requireApiBase\(\)\}\/auth\/microsoft`\)/);

console.log('OAuth not-configured UI checks passed.');
