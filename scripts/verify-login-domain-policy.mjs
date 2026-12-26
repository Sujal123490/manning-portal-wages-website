import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isConfiguredSeaspanEmailAllowed } from '../apps/api/src/common/auth-domain-policy.ts';

const ENV_KEYS = ['SEASPAN_EMAIL_DOMAINS', 'SEASPAN_ADMIN_EMAIL_ALLOWLIST', 'SEED_ADMIN_EMAIL'];
function withEnv(values, callback) {
  const previous = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const key of ENV_KEYS) {
    if (Object.hasOwn(values, key)) process.env[key] = values[key];
    else delete process.env[key];
  }
  try { callback(); }
  finally {
    for (const key of ENV_KEYS) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
}

test('configured Seaspan corporate domains apply at runtime without database reseeding', () => {
  withEnv({ SEASPAN_EMAIL_DOMAINS: 'seaspancorp.com, example.org' }, () => {
    assert.equal(isConfiguredSeaspanEmailAllowed('staff@seaspancorp.com'), true);
    assert.equal(isConfiguredSeaspanEmailAllowed('STAFF@EXAMPLE.ORG'), true);
    assert.equal(isConfiguredSeaspanEmailAllowed('staff@other.org'), false);
  });
});

test('bootstrap admin is approved by exact address only, not by its public email domain', () => {
  withEnv({ SEED_ADMIN_EMAIL: 'bootstrap@gmail.com' }, () => {
    assert.equal(isConfiguredSeaspanEmailAllowed('BOOTSTRAP@gmail.com'), true);
    assert.equal(isConfiguredSeaspanEmailAllowed('another@gmail.com'), false);
  });
});

test('additional personal-email exception is exact-address only', () => {
  withEnv({ SEASPAN_ADMIN_EMAIL_ALLOWLIST: 'trusted.admin@yahoo.com, second@example.net' }, () => {
    assert.equal(isConfiguredSeaspanEmailAllowed('trusted.admin@yahoo.com'), true);
    assert.equal(isConfiguredSeaspanEmailAllowed('intruder@yahoo.com'), false);
  });
});

test('domain entries accept a leading at-sign and ignore whitespace', () => {
  withEnv({ SEASPAN_EMAIL_DOMAINS: ' @seaspancorp.com , example.org ' }, () => {
    assert.equal(isConfiguredSeaspanEmailAllowed('user@seaspancorp.com'), true);
    assert.equal(isConfiguredSeaspanEmailAllowed('user@example.org'), true);
  });
});
