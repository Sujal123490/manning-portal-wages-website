'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import SeaspanLogo from '@/components/SeaspanLogo';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch(`${API}/auth/password-reset/request`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }), credentials: 'include',
      });
      const result = await response.json().catch(() => ({})) as { message?: string | string[] };
      if (!response.ok) throw new Error(Array.isArray(result.message) ? result.message.join(', ') : result.message || 'Unable to request a password reset.');
      setSent(true);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to request a password reset.'); }
    finally { setBusy(false); }
  }
  return <main className="portal-shell"><header className="portal-topbar"><div className="brand-lockup"><SeaspanLogo className="portal-wordmark-logo" priority/><div><div className="brand-subtitle">Manning Partner Portal</div></div></div><div className="topbar-label">Password recovery</div></header><section className="auth-layout" style={{ gridTemplateColumns: '1fr', maxWidth: 620 }}><div className="auth-card"><div className="eyebrow">Account recovery</div><h2 style={{ marginTop: 10 }}>Reset your password</h2><p className="auth-help">Enter the email address registered with your portal account. Personal email providers such as Gmail are supported for Manning Partner accounts.</p>{sent ? <><div className="form-success">If the address belongs to an active portal account, a password-reset link has been sent.</div><p style={{ marginTop: 20 }}><Link className="text-button" href="/">Return to sign in</Link></p></> : <form onSubmit={submit}><label className="field-label" htmlFor="reset-email">Registered email address</label><input className="form-input" id="reset-email" type="email" required maxLength={320} value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="name@gmail.com or name@company.com"/>{error && <div className="form-error" role="alert">{error}</div>}<button className="primary-button" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button></form>}<div className="security-note">Reset links expire after 30 minutes and can only be used once.</div></div></section></main>;
}
