'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import SeaspanLogo from '@/components/SeaspanLogo';
import { readApiJsonResponse, type ApiErrorResponse } from '@/lib/api-response';

const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
// Never point a production browser at its own localhost when the deployment
// forgot to configure the separate NestJS API service.
const API = (configuredApiUrl || (process.env.NODE_ENV === 'development' ? 'http://localhost:4000/api' : '')).replace(/\/+$/, '');
const API_REQUEST_TIMEOUT_MS = 15_000;

type OAuthProviderAvailability = ApiErrorResponse & { google: boolean; microsoft: boolean };

async function isOAuthProviderAvailable(provider: 'google' | 'microsoft') {
  const apiBase = requireApiBase();
  const response = await fetchApi(`${apiBase}/auth/providers`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'include',
  });
  const availability = await readApiJsonResponse<OAuthProviderAvailability>(response, 'OAuth provider availability');
  if (typeof availability[provider] !== 'boolean') {
    throw new Error('The API returned an invalid OAuth provider status. Please use email and password sign-in.');
  }
  return availability[provider];
}

async function fetchApi(url: string, init: RequestInit = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), API_REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timeout);
  }
}

function describeApiFailure(caught: unknown) {
  if (caught instanceof DOMException && caught.name === 'AbortError') {
    return `The API request to ${API} timed out after ${API_REQUEST_TIMEOUT_MS / 1000} seconds. Check that the API is running and that this address is reachable from the browser.`;
  }
  if (caught instanceof TypeError && /fetch/i.test(caught.message)) {
    return `Cannot reach the Seaspan API at ${API}. Check the API port, NEXT_PUBLIC_API_URL, and the API terminal startup log.`;
  }
  return caught instanceof Error ? caught.message : 'Unable to complete the API request.';
}

function requireApiBase() {
  if (!API) {
    throw new Error('The production API URL is not configured. In Vercel, set NEXT_PUBLIC_API_URL to the public NestJS API base URL ending in /api, then redeploy the frontend.');
  }
  let pathname = '';
  try { pathname = new URL(API, window.location.origin).pathname.replace(/\/+$/, ''); }
  catch { throw new Error('NEXT_PUBLIC_API_URL is invalid. Set it to the public NestJS API base URL ending in /api.'); }
  if (!pathname.endsWith('/api')) {
    throw new Error('NEXT_PUBLIC_API_URL must end in /api. Use the NestJS API service URL, not the frontend website URL.');
  }
  return API;
}

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<'credentials' | 'otp'>('credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fragmentParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    // OAuth identity data is returned in the fragment so it is never sent in
    // the next HTTP request or copied into proxy/access logs as a query string.
    const authResult = params.get('auth') || fragmentParams.get('auth');
    const authEmail = params.get('email') || fragmentParams.get('email');
    if (authResult === 'microsoft-otp') {
      const microsoftEmail = authEmail;
      if (microsoftEmail) {
        setEmail(microsoftEmail);
        setStep('otp');
        setNotice('Microsoft account verified. Complete email verification to continue.');
      }
      window.history.replaceState({}, '', window.location.pathname);
    } else if (authResult === 'microsoft-error') {
      setError('Microsoft 365 sign-in could not be completed. Check your organisation account and try again, or use email and password.');
      window.history.replaceState({}, '', window.location.pathname);
    } else if (authResult === 'microsoft-not-configured') {
      setError('Microsoft 365 sign-in is not configured. Ask the portal administrator to add the Microsoft Entra application credentials.');
      window.history.replaceState({}, '', window.location.pathname);
    } else if (authResult === 'google-otp') {
      const googleEmail = authEmail;
      if (googleEmail) {
        setEmail(googleEmail);
        setStep('otp');
        setNotice('Google account verified. Complete email verification to continue.');
      }
      window.history.replaceState({}, '', window.location.pathname);
    } else if (authResult === 'google-error') {
      setError('Google sign-in could not be completed. Please try again or use your email and password.');
      window.history.replaceState({}, '', window.location.pathname);
    } else if (authResult === 'google-not-configured') {
      setError('Google sign-in is not configured yet. Ask the portal administrator to add the Google OAuth credentials.');
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [router]);

  async function handleGoogleLogin() {
    setBusy(true); setError(''); setNotice('');
    try {
      const available = await isOAuthProviderAvailable('google');
      if (!available) {
        setError('Google sign-in is not configured for this portal yet. You can still sign in using your email address and password.');
        return;
      }
      window.location.assign(`${requireApiBase()}/auth/google`);
    } catch (caught) {
      setError(describeApiFailure(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleMicrosoftLogin() {
    setBusy(true); setError(''); setNotice('');
    try {
      const available = await isOAuthProviderAvailable('microsoft');
      if (!available) {
        setError('Microsoft 365 sign-in is not configured for this portal yet. You can still sign in using your email address and password.');
        return;
      }
      window.location.assign(`${requireApiBase()}/auth/microsoft`);
    } catch (caught) {
      setError(describeApiFailure(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const apiBase = requireApiBase();
      const response = await fetchApi(`${apiBase}/auth/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email, password }), credentials: 'include',
      });
      await readApiJsonResponse<ApiErrorResponse>(response, 'Sign-in');
      setStep('otp');
      setNotice('A one-time verification code has been sent to your registered email address.');
    } catch (caught) {
      setError(describeApiFailure(caught));
    } finally { setBusy(false); }
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const apiBase = requireApiBase();
      const response = await fetchApi(`${apiBase}/auth/verify-otp`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email, code }), credentials: 'include',
      });
      await readApiJsonResponse<ApiErrorResponse>(response, 'Email verification');
      router.push('/dashboard');
    } catch (caught) {
      setError(describeApiFailure(caught));
    } finally { setBusy(false); }
  }

  return (
    <main className="portal-shell">
      <header className="portal-topbar">
        <div className="brand-lockup"><SeaspanLogo className="portal-wordmark-logo" priority/><div><div className="brand-subtitle">Manning Partner Portal</div></div></div>
        <div className="topbar-label">Authorised access only</div>
      </header>
      <section className="auth-layout">
        <div className="auth-intro">
          <div className="eyebrow">Partner information portal</div>
          <h1>One secure place for partner information.</h1>
          <p>Access approved CBA wage scales and the Seaspan FPD Manual through a controlled, auditable portal.</p>
          <div className="feature-list">
            <div className="feature-row"><span className="feature-icon">✓</span> Individual partner accounts and verified access</div>
            <div className="feature-row"><span className="feature-icon">⌕</span> Centralised wage scale and manual information</div>
            <div className="feature-row"><span className="feature-icon">◇</span> Confidential document viewing controls</div>
          </div>
        </div>
        <div className="auth-card">
          {step === 'credentials' ? <>
            <h2>Sign in to your account</h2>
            <p className="auth-help">Use the exact email address associated with your Manning Partner invitation. Personal Gmail and other providers are supported.</p>
            <form onSubmit={handleLogin}>
              <label className="field-label" htmlFor="email">Email address</label>
              <input className="form-input" id="email" type="email" autoComplete="username" required maxLength={320} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" />
              <label className="field-label" htmlFor="password">Password</label>
              <input className="form-input" id="password" type="password" autoComplete="current-password" required minLength={12} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" />
              {error && <div className="form-error" role="alert">{error}</div>}
              <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Please wait…' : 'Continue securely'}</button>
            </form>
            <p className="auth-help" style={{ textAlign: 'right', marginTop: 10 }}><Link href="/forgot-password">Forgot your password?</Link></p>
            <div className="auth-divider"><span>OR</span></div>
            <button className="google-button" type="button" onClick={handleGoogleLogin} disabled={busy}>
              <span className="google-mark" aria-hidden="true">G</span>
              Continue with Google
            </button>
            <button className="microsoft-button" type="button" onClick={handleMicrosoftLogin} disabled={busy}>
              <span className="microsoft-mark" aria-hidden="true"><i/><i/><i/><i/></span>
              Continue with Microsoft 365
            </button>
          </> : <>
            <h2>Verify your email</h2>
            <p className="auth-help">Enter the six-digit code sent to <strong>{email}</strong>. The code expires after a short period.</p>
            <form onSubmit={handleVerify}>
              <label className="field-label" htmlFor="otp">One-time verification code</label>
              <input className="form-input" id="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" />
              {notice && <div className="form-success">{notice}</div>}
              {error && <div className="form-error" role="alert">{error}</div>}
              <button className="primary-button" type="submit" disabled={busy || code.length !== 6}>{busy ? 'Verifying…' : 'Verify and sign in'}</button>
            </form>
            <div style={{ marginTop: 17 }}><button className="text-button" type="button" onClick={() => { setStep('credentials'); setCode(''); setError(''); setNotice(''); }}>Back to sign in</button></div>
          </>}
          <div className="security-note">Access is restricted to invited users. Portal activity may be logged for information security and audit purposes. Never share your password or verification code.</div>
        </div>
      </section>
    </main>
  );
}
