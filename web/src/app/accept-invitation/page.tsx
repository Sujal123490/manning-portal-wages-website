'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import SeaspanLogo from '@/components/SeaspanLogo';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export default function AcceptInvitationPage() {
  const [token, setToken] = useState('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    // Invitation secrets are carried in the fragment, which browsers never send in HTTP requests.
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    setToken(params.get('token') || '');
    setEmail(params.get('email') || '');
    window.history.replaceState(null, document.title, window.location.pathname);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    if (password !== confirmPassword) { setError('The passwords do not match.'); return; }
    setBusy(true);
    try {
      const response = await fetch(`${API}/auth/accept-invitation`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ email, token, fullName, password }),
      });
      const result = await response.json() as { message?: string | string[]; error?: string };
      if (!response.ok) throw new Error(Array.isArray(result.message) ? result.message.join(', ') : result.message || result.error || 'Unable to accept invitation.');
      setSuccess(true);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to accept invitation.'); }
    finally { setBusy(false); }
  }

  return <main className="portal-shell">
    <header className="portal-topbar"><div className="brand-lockup"><SeaspanLogo className="portal-wordmark-logo" priority/><div><div className="brand-subtitle">Manning Partner Portal</div></div></div><div className="topbar-label">Account activation</div></header>
    <section className="auth-layout" style={{ gridTemplateColumns: '1fr', maxWidth: 620 }}>
      <div className="auth-card">
        <div className="eyebrow">Partner invitation</div>
        <h2 style={{ marginTop: 10 }}>Create your portal account</h2>
        <p className="auth-help">Complete your account setup using the email address that received the invitation.</p>
        {!token || !email ? <div className="form-error">The invitation link is incomplete. Please open the full link from your invitation email.</div> : success ? <><div className="form-success">Your account has been created. You can now sign in to the portal.</div><p style={{ marginTop: 20 }}><Link className="text-button" href="/">Go to sign in</Link></p></> : <form onSubmit={submit}>
          <label className="field-label" htmlFor="invite-email">Invited email address</label><input className="form-input" id="invite-email" value={email} readOnly />
          <label className="field-label" htmlFor="full-name">Full name</label><input className="form-input" id="full-name" value={fullName} onChange={(event) => setFullName(event.target.value)} required maxLength={180} />
          <label className="field-label" htmlFor="new-password">Create password</label><input className="form-input" id="new-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={12} maxLength={128} autoComplete="new-password" />
          <label className="field-label" htmlFor="confirm-password">Confirm password</label><input className="form-input" id="confirm-password" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required minLength={12} maxLength={128} autoComplete="new-password" />
          <p className="auth-help" style={{ marginTop: 10, marginBottom: 0 }}>Use at least 12 characters. A longer unique passphrase is recommended.</p>
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="primary-button" type="submit" disabled={busy || !token}>{busy ? 'Creating account…' : 'Activate account'}</button>
        </form>}
        <div className="security-note">This invitation link is personal and must not be forwarded. Contact your Seaspan representative if you did not request access.</div>
      </div>
    </section>
  </main>;
}
