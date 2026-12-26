'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
type SessionUser = { email: string; fullName: string; organisation: string; roles: string[]; sessionId: string };

export default function SessionWatermark() {
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let active = true;
    const loadIdentity = async () => {
      try {
        const response = await fetch(`${API}/auth/me`, { credentials: 'include', cache: 'no-store' });
        if (!response.ok) { if (active) setUser(null); return; }
        const identity = await response.json() as SessionUser;
        if (active) setUser(identity);
      } catch {
        if (active) setUser(null);
      }
    };
    void loadIdentity();
    const refreshIdentity = window.setInterval(loadIdentity, 5 * 60_000);
    const clock = window.setInterval(() => setNow(new Date()), 30_000);
    window.addEventListener('focus', loadIdentity);
    return () => {
      active = false;
      window.clearInterval(refreshIdentity);
      window.clearInterval(clock);
      window.removeEventListener('focus', loadIdentity);
    };
  }, [pathname]);

  const stamp = useMemo(() => now.toLocaleString(), [now]);
  if (!user) return null;
  const sessionRef = user.sessionId ? user.sessionId.slice(0, 8).toUpperCase() : 'SESSION-UNAVAILABLE';
  const label = `VIEWED BY ${user.fullName || user.email} · ${user.email} · ${user.organisation} · ${stamp} · SESSION ${sessionRef} · SEASPAN CONFIDENTIAL`;

  return (
    <aside className="session-watermark" aria-label={`Seaspan confidential session watermark for ${user.fullName}, ${user.email}`}>
      <div className="session-watermark-pattern" aria-hidden="true">
        {Array.from({ length: 30 }, (_, index) => <span key={index}>{label}</span>)}
      </div>
      <div className="session-watermark-banner" aria-hidden="true">
        <strong>SEASPAN CONFIDENTIAL</strong>
        <span>VIEWED BY {user.fullName || user.email} ({user.email})</span>
        <span>{user.organisation} · {stamp} · SESSION {sessionRef}</span>
      </div>
    </aside>
  );
}
