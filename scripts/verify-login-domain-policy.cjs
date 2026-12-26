const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Seaspan domain policy honours live configured domains without requiring a database reseed', () => {
  const policy = read('apps/api/src/common/auth-domain-policy.ts');
  assert.match(policy, /process\.env\.SEASPAN_EMAIL_DOMAINS/);
  assert.match(policy, /configuredDomains\.includes\(emailDomain\(normalizedEmail\)\)/);
  assert.match(read('apps/api/src/auth/auth.service.ts'), /isConfiguredSeaspanEmailAllowed\(email\)/);
  assert.match(read('apps/api/src/common/session.guard.ts'), /isConfiguredSeaspanEmailAllowed\(user\.email\)/);
});

test('bootstrap admin exception is exact-email only and does not allowlist public email domains', () => {
  const policy = read('apps/api/src/common/auth-domain-policy.ts');
  assert.match(policy, /process\.env\.SEED_ADMIN_EMAIL/);
  assert.match(policy, /process\.env\.SEASPAN_ADMIN_EMAIL_ALLOWLIST/);
  assert.match(policy, /explicitlyApprovedEmails\.includes\(normalizedEmail\)/);
  const executablePolicy = policy.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(executablePolicy, /gmail\.com|yahoo\.com|outlook\.com/);
});

test('Manning Partner accounts remain invitation-based and do not require partner domain metadata', () => {
  const service = read('apps/api/src/auth/auth.service.ts');
  assert.match(service, /if \(organisation\.type === 'manning_partner'\) return true/);
  assert.match(service, /invitedOrganisation/);
  assert.match(service, /if \(organisation\.type === 'manning_partner'\) return true[\s\S]*SEASPAN_EMAIL_DOMAINS/);
});

test('session guard uses the same trusted Seaspan policy as password and OAuth sign-in', () => {
  const guard = read('apps/api/src/common/session.guard.ts');
  assert.match(guard, /organisation\.type === 'seaspan' && !isConfiguredSeaspanEmailAllowed\(user\.email\)/);
  assert.match(guard, /organisationDomains\.isActive/);
  assert.match(guard, /SEASPAN_EMAIL_DOMAINS or the exact-email admin allowlist/);
});
