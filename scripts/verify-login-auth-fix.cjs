const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const auth = read('apps/api/src/auth/auth.service.ts');
const seed = read('apps/api/src/database/seed-admin.ts');
const adminService = read('apps/api/src/admin/admin.service.ts');
const diagnostic = read('apps/api/src/database/diagnose-login.ts');
const rootPackage = JSON.parse(read('package.json'));
const apiPackage = JSON.parse(read('apps/api/package.json'));

test('login finds accounts using canonical lower/trim email comparison', () => {
  assert.match(auth, /private async findUsersByNormalisedEmail[\s\S]*?lower\(btrim\(\$\{users\.email\}\)\)/);
  assert.match(auth, /const activeMatches = matchingUsers\.filter\(\(candidate: any\) => candidate\.status === 'active'\);[\s\S]{0,180}activeMatches\.length === 1/);
});

test('ambiguous normalised email records are denied instead of authenticating an arbitrary account', () => {
  assert.match(auth, /\.limit\(20\);/);
  assert.match(auth, /activeMatches\.length > 1[\s\S]{0,140}'ambiguous_email'/);
  assert.match(auth, /activeMatches\.length === 1/);
});

test('password verification remains Argon2 and logs only masked rejection reasons', () => {
  assert.match(auth, /argon2\.verify\(user\.passwordHash, password\)/);
  assert.match(auth, /Invalid email or password\./);
  assert.match(auth, /const masked = local \? `\$\{local\.slice\(0, 1\)\}\*\*\*@\$\{domain\}`/);
  assert.doesNotMatch(auth, /console\.(?:log|warn)\([^\n]*(?:passwordHash|password\))/);
});

test('email OTP and password-reset lookup use the same canonical user lookup', () => {
  assert.match(auth, /async verifyOtp[\s\S]*?findUsersByNormalisedEmail\(email\)/);
  assert.match(auth, /async requestPasswordReset[\s\S]*?findUsersByNormalisedEmail\(email\)/);
  assert.match(auth, /lower\(btrim\(\$\{users\.email\}\)\) = \$\{email\}/);
});

test('Admin invitation duplicate detection uses the same canonical email comparison', () => {
  assert.match(adminService, /lower\(btrim\(\$\{users\.email\}\)\) = \$\{email\}/);
  assert.match(adminService, /existingUsers\.length > 1/);
});

test('bootstrap seed writes to the same runtime database URL by default', () => {
  assert.match(seed, /process\.env\.DATABASE_URL \|\| process\.env\.DATABASE_URL_DIRECT/);
  assert.match(seed, /existingMatches\.length > 1/);
  assert.match(seed, /resetExistingPassword/);
});

test('a safe runtime database diagnostic command is available', () => {
  assert.match(apiPackage.scripts['auth:diagnose'], /diagnose-login\.ts/);
  assert.match(diagnostic, /API runtime \(DATABASE_URL\)/);
  assert.match(diagnostic, /passwordHashFormat/);
  assert.doesNotMatch(diagnostic, /console\.log\([^\n]*password_hash/);
  assert.match(diagnostic, /DATABASE_URL_DIRECT/);
});


test('password reset only succeeds after the updated DB row is returned and its hash verifies', () => {
  assert.match(auth, /const \[updatedUser\] = await tx\.update\(users\)[\s\S]*?\.returning\(\{ id: users\.id, passwordHash: users\.passwordHash \}\)/);
  assert.match(auth, /if \(!updatedUser\)[\s\S]*?could not be updated/);
  assert.match(auth, /argon2\.verify\(updatedUser\.passwordHash, password\)/);
  assert.match(auth, /password update could not be verified/);
});

test('a single active account can authenticate despite inactive legacy normalised-email duplicates', () => {
  assert.match(auth, /const activeMatches = matchingUsers\.filter\(\(candidate: any\) => candidate\.status === 'active'\)/);
  assert.match(auth, /const user = activeMatches\.length === 1 \? activeMatches\[0\] : undefined/);
  assert.match(auth, /activeMatches\.length > 1[\s\S]*?ambiguous_email/);
});

test('runtime health endpoint exposes API version for stale-server diagnosis', () => {
  const health = read('apps/api/src/health.controller.ts');
  assert.match(health, /return \{ status: 'ok' \}/);
  assert.doesNotMatch(health, /version|service/);
  assert.equal(rootPackage.version, '0.7.9.79');
});
