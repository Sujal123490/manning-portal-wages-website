'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import SeaspanLogo from '@/components/SeaspanLogo';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
type User = { id: string; email: string; fullName: string; organisation: string; roles: string[] };

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch(`${API}/auth/me`, { credentials: 'include' })
      .then(async (response) => {
        if (response.status === 401) { router.replace('/'); return null; }
        if (!response.ok) throw new Error('Unable to load your account.');
        const user = await response.json() as User;
        return user;
      })
      .then((data) => { if (active && data) setUser(data); })
      .catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : 'An error occurred.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [router]);

  async function logout() {
    await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => undefined);
    router.replace('/');
  }

  if (loading) return <main className="portal-shell"><header className="portal-topbar"><div className="brand-lockup"><SeaspanLogo className="portal-wordmark-logo" priority/><div><div className="brand-subtitle">Manning Partner Portal</div></div></div></header><div className="dashboard-wrap">Loading your secure workspace…</div></main>;

  return (
    <main className="portal-shell">
      <header className="portal-topbar">
        <div className="brand-lockup"><SeaspanLogo className="portal-wordmark-logo" priority/><div><div className="brand-subtitle">Manning Partner Portal</div></div></div>
        <div className="topbar-label">Secure partner workspace</div>
      </header>
      <section className="dashboard-wrap">
        <div className="dashboard-heading"><div><div className="eyebrow">Partner workspace</div><h1>Welcome{user ? `, ${user.fullName.split(' ')[0]}` : ''}</h1><p>Access the information and documents made available to your organisation.</p></div><span className="status-chip">Authenticated session</span></div>
        {user && <div className="account-panel"><div className="account-meta"><div><strong>{user.fullName}</strong> · {user.organisation}</div><div>{user.email}</div><div>Role: {user.roles.join(', ') || 'No role assigned'}</div></div><div className="account-actions">{user.roles.some((role) => ['super_admin', 'seaspan_admin', 'partner_admin'].includes(role)) && <Link className="admin-entry-link" href="/admin">Administration console →</Link>}<button className="logout-button" onClick={logout}>Sign out</button></div></div>}
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="module-grid">
          <Link href="/wage-scale?tab=cbas" className="module-card module-card-link"><div className="module-symbol">CBA</div><h3>CBA Wage Scale Register</h3><p>Browse approved wage-scale records, review effective dates and open the associated controlled documents.</p><span className="coming-soon">Open register →</span></Link>
          <Link href="/fpd" className="module-card module-card-link"><div className="module-symbol">FPD</div><h3>Seaspan FPD Manual</h3><p>Open assigned PDF manuals in the secure, watermarked document viewer.</p><span className="coming-soon">Open manual →</span></Link>
        </div>
      </section>
    </main>
  );
}
