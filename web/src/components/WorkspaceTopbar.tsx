'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import LineIcon from '@/components/LineIcon';
import SeaspanLogo from '@/components/SeaspanLogo';

type Partner = { id?: string; organisationId?: string; name: string };
type User = { fullName?: string; email?: string; organisation?: string; roles?: string[] };

type Props = {
  user: User | null;
  internal: boolean;
  partners?: Partner[];
  previewPartnerOrgId?: string;
  onPreviewPartnerChange?: (organisationId: string) => void;
  onExitPreview?: () => void;
};

function initials(user: User | null) {
  const value = (user?.fullName || user?.email || 'SA').trim();
  return value.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'SA';
}

export default function WorkspaceTopbar({ user, internal, partners = [], previewPartnerOrgId = '', onPreviewPartnerChange, onExitPreview }: Props) {
  const router = useRouter();
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const helpWrapRef = useRef<HTMLDivElement>(null);
  const profileWrapRef = useRef<HTMLDivElement>(null);
  const helpTriggerRef = useRef<HTMLButtonElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);
  const role = internal ? 'Seaspan administration' : (user?.organisation || 'Manning Partner');
  async function signOut() { setSigningOut(true); await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => undefined); router.replace('/'); }

  useEffect(() => {
    if (!helpOpen && !profileOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (profileOpen) profileTriggerRef.current?.focus();
      else helpTriggerRef.current?.focus();
      setHelpOpen(false);
      setProfileOpen(false);
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (!helpWrapRef.current?.contains(target)) setHelpOpen(false);
      if (!profileWrapRef.current?.contains(target)) setProfileOpen(false);
    }

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [helpOpen, profileOpen]);

  return (
    <header className="seaspan-workspace-topbar">
      <Link href="/dashboard" className="seaspan-workspace-brand" aria-label="Seaspan Wage Management home">
        <SeaspanLogo className="seaspan-workspace-logo" priority />
        <span className="seaspan-brand-divider" />
        <span className="seaspan-workspace-product">Seafarer Wage / CBA Portal</span>
      </Link>
      <div className="seaspan-workspace-top-actions">
        {internal && <label className="seaspan-view-as-control"><span>View as:</span><select aria-label="View as Manning Partner" value={previewPartnerOrgId} onChange={(event) => onPreviewPartnerChange?.(event.target.value)}><option value="">Admin (Full Access)</option>{partners.map((partner, index) => { const id = String(partner.organisationId || partner.id || ''); return id ? <option key={id || `partner-${index}`} value={id}>{partner.name}</option> : null; })}</select></label>}
        {internal && (previewPartnerOrgId ? <button type="button" className="seaspan-preview-control active" onClick={onExitPreview}><LineIcon name="eye" size={16}/> Exit Partner Preview</button> : <span className="seaspan-preview-label"><LineIcon name="shield" size={15}/> Admin workspace</span>)}
        <Link className="seaspan-top-icon-link" href={internal ? '/admin?tab=audit' : '/dashboard'} aria-label={internal ? 'Open audit log' : 'Open partner workspace'} title={internal ? 'Audit log' : 'Partner workspace'}><LineIcon name="bell" size={18}/></Link>
        <div className="seaspan-top-help-wrap" ref={helpWrapRef}><button ref={helpTriggerRef} type="button" className="seaspan-top-icon-link" aria-label="Help" title="Help" aria-expanded={helpOpen} aria-controls={helpOpen ? "workspace-help-popover" : undefined} onClick={() => { setHelpOpen((value) => !value); setProfileOpen(false); }}><LineIcon name="help" size={18}/></button>{helpOpen && <div id="workspace-help-popover" className="seaspan-top-popover seaspan-help-popover" role="region" aria-label="Wage management help"><strong>Wage Management Help</strong><p>Master Control stores nationality-specific Base Totals. CBA Register stores fixed components per Rank + Level. Supplementary Allowance is calculated automatically.</p><Link href="/admin?tab=audit" onClick={() => setHelpOpen(false)}>Open audit history</Link></div>}</div>
        <div className="seaspan-top-profile-wrap" ref={profileWrapRef}><button ref={profileTriggerRef} type="button" className="seaspan-top-user seaspan-top-user-button" aria-expanded={profileOpen} aria-controls={profileOpen ? "workspace-profile-popover" : undefined} onClick={() => { setProfileOpen((value) => !value); setHelpOpen(false); }}><span className="seaspan-top-avatar">{initials(user)}</span><span><strong>{user?.fullName || user?.email || 'Portal user'}</strong><small>{role}</small></span><LineIcon name="chevron" size={14}/></button>{profileOpen && <div id="workspace-profile-popover" className="seaspan-top-popover seaspan-profile-popover" role="region" aria-label="Account menu"><strong>{user?.fullName || user?.email || 'Portal user'}</strong><small>{user?.email}</small>{internal ? <Link href="/admin" onClick={() => setProfileOpen(false)}>Admin workspace</Link> : <Link href="/dashboard" onClick={() => setProfileOpen(false)}>Partner workspace</Link>}<button type="button" disabled={signingOut} onClick={signOut}><LineIcon name="logout" size={15}/>{signingOut ? 'Signing out…' : 'Sign out'}</button></div>}</div>
      </div>
    </header>
  );
}
