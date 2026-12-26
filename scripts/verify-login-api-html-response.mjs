import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readApiJsonResponse } from '../apps/web/src/lib/api-response.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const loginPage = fs.readFileSync(path.join(root, 'apps/web/src/app/page.tsx'), 'utf8');

function fakeResponse(body, { status = 200, contentType = 'application/json', url = 'https://api.example.com/api/auth/login', redirected = false } = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    statusText: status === 404 ? 'Not Found' : status === 401 ? 'Unauthorized' : 'OK',
    url,
    redirected,
    headers: new Headers({ 'content-type': contentType }),
    text: async () => body,
  };
}

test('HTML 404 is diagnosed as a wrong API destination, not shown as a JSON parse exception', async () => {
  const response = fakeResponse('<!DOCTYPE html><html><body>Not Found</body></html>', {
    status: 404,
    contentType: 'text/html; charset=utf-8',
    url: 'https://seaspan-frontend.vercel.app/api/auth/login?token=do-not-display',
  });
  await assert.rejects(
    readApiJsonResponse(response, 'Sign-in'),
    (error) => {
      assert.match(error.message, /HTML page instead of a JSON API response/);
      assert.match(error.message, /seaspan-frontend\.vercel\.app\/api\/auth\/login/);
      assert.match(error.message, /NEXT_PUBLIC_API_URL/);
      assert.doesNotMatch(error.message, /do-not-display/);
      assert.doesNotMatch(error.message, /Unexpected token/);
      return true;
    },
  );
});

test('JSON success payload is returned to the existing login flow', async () => {
  const response = fakeResponse('{"challengeId":"challenge-1","message":"OTP sent"}');
  const result = await readApiJsonResponse(response, 'Sign-in');
  assert.equal(result.challengeId, 'challenge-1');
});

test('JSON API errors preserve the backend message', async () => {
  const response = fakeResponse('{"statusCode":401,"message":"Invalid email or password."}', { status: 401 });
  await assert.rejects(readApiJsonResponse(response, 'Sign-in'), /Invalid email or password/);
});

test('redirected HTML response explains that the API request was redirected', async () => {
  const response = fakeResponse('<!doctype html><title>Sign in</title>', {
    status: 200,
    contentType: 'text/html',
    url: 'https://frontend.vercel.app/login',
    redirected: true,
  });
  await assert.rejects(readApiJsonResponse(response, 'Email verification'), /request was redirected/i);
});

test('unconfigured production API does not silently target visitor localhost', () => {
  assert.match(loginPage, /process\.env\.NODE_ENV === 'development' \? 'http:\/\/localhost:4000\/api' : ''/);
  assert.match(loginPage, /NEXT_PUBLIC_API_URL must end in \/api/);
  assert.match(loginPage, /readApiJsonResponse/);
  assert.doesNotMatch(loginPage, /response\.json\(\) as ApiError/);
});
