'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import SeaspanLogo from '@/components/SeaspanLogo';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export default function ResetPasswordPage() {
  const [token, setToken] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    setToken(params.get('token') || ''); setEmail(params.get('email') || '');
    window.history.replaceState(null, document.title, window.location.pathname);
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    if (password !== confirmPassword) { setError('The passwords do not match.'); return; }
    setBusy(true);
    try {
      const response = await fetch(`${API}/auth/password-reset/complete`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ email, token, password }),
      });
      const result = await response.json().catch(() => ({})) as { message?: string | string[] };
      if (!response.ok) throw new Error(Array.isArray(result.message) ? result.message.join(', ') : result.message || 'Unable to reset your password.');
      setSuccess(true);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to reset your password.'); }
    finally { setBusy(false); }
  }
  return <main className="portal-shell"><header className="portal-topbar"><div className="brand-lockup"><SeaspanLogo className="portal-wordmark-logo" priority/><div><div className="brand-subtitle">Manning Partner Portal</div></div></div><div className="topbar-label">Password reset</div></header><section className="auth-layout" style={{ gridTemplateColumns: '1fr', maxWidth: 620 }}><div className="auth-card"><div className="eyebrow">Account recovery</div><h2 style={{ marginTop: 10 }}>Choose a new password</h2>{!token || !email ? <div className="form-error">This reset link is incomplete or invalid. Request a new link.</div> : success ? <><div className="form-success">Your password has been reset. You can now sign in with your new password.</div><p style={{ marginTop: 20 }}><Link className="text-button" href="/">Go to sign in</Link></p></> : <form onSubmit={submit}><label className="field-label" htmlFor="reset-account-email">Account email</label><input className="form-input" id="reset-account-email" value={email} readOnly/><label className="field-label" htmlFor="new-password">New password</label><input className="form-input" id="new-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={12} maxLength={128} autoComplete="new-password"/><label className="field-label" htmlFor="confirm-password">Confirm new password</label><input className="form-input" id="confirm-password" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required minLength={12} maxLength={128} autoComplete="new-password"/>{error && <div className="form-error" role="alert">{error}</div>}<button className="primary-button" type="submit" disabled={busy || !token}>{busy ? 'Updating password…' : 'Reset password'}</button></form>}<div className="security-note">The reset link is one-time and expires after 30 minutes. Resetting your password signs out all existing sessions.</div></div></section></main>;
}
