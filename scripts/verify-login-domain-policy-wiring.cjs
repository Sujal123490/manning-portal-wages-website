const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('password, password-reset and OAuth authentication use the shared Seaspan domain policy', () => {
  const service = read('apps/api/src/auth/auth.service.ts');
  assert.match(service, /isConfiguredSeaspanEmailAllowed\(email\)/);
  assert.match(service, /if \(organisation\.type === 'manning_partner'\) return true/);
  assert.match(service, /SEASPAN_EMAIL_DOMAINS/);
});

test('session guard applies the same runtime policy after OTP login', () => {
  const guard = read('apps/api/src/common/session.guard.ts');
  assert.match(guard, /organisation\.type === 'seaspan' && !isConfiguredSeaspanEmailAllowed\(user\.email\)/);
  assert.match(guard, /organisationDomains\.isActive/);
  assert.match(guard, /SEASPAN_EMAIL_DOMAINS or the exact-email admin allowlist/);
});
