'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import SeaspanPdfViewer from '@/components/SeaspanPdfViewer';
import ClientPagination from '@/components/ClientPagination';
import WorkspaceSidebar from '@/components/WorkspaceSidebar';
import LineIcon from '@/components/LineIcon';
import SeaspanLogo from '@/components/SeaspanLogo';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
type Me = { id: string; email: string; fullName: string; organisation: string; roles: string[]; sessionId: string };
type Manual = {
  id: string; manualId: string; title: string; description?: string | null; versionNumber: number; versionLabel: string;
  status: string; pageCount: number; publishedAt?: string | null; createdAt: string;
  document: { id: string; filename: string; size: number };
};
type Viewer = { versionId: string; title: string; filename: string };

async function api<T>(path: string): Promise<T> {
  const response = await fetch(`${API}${path}`, { credentials: 'include', cache: 'no-store' });
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  if (!response.ok) {
    const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    throw new Error(message || `Request failed (${response.status}).`);
  }
  return body as T;
}
function dateLabel(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}
function sizeLabel(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function FpdManualPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [manuals, setManuals] = useState<Manual[]>([]);
  const [manualPage, setManualPage] = useState(1);
  const [manualPageSize, setManualPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const roles = me?.roles || [];
  const canViewUnpublished = roles.some((role) => ['super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver'].includes(role));
  const manualPageCount = Math.max(1, Math.ceil(manuals.length / manualPageSize));
  const currentManualPage = Math.min(manualPage, manualPageCount);
  const paginatedManuals = useMemo(() => manuals.slice((currentManualPage - 1) * manualPageSize, currentManualPage * manualPageSize), [manuals, currentManualPage, manualPageSize]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const current = await api<Me>('/auth/me');
      const rows = await api<Manual[]>('/fpd/manuals');
      setMe(current);
      setManuals(rows);
      setManualPage(1);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Unable to load the FPD Manual library.';
      if (message.toLowerCase().includes('sign in') || message.toLowerCase().includes('session')) router.replace('/');
      else setError(message);
    } finally {
      setLoading(false);
    }
  }, [router]);
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const current = await api<Me>('/auth/me');
        const rows = await api<Manual[]>('/fpd/manuals');
        if (active) { setMe(current); setManuals(rows); }
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : 'Unable to load the FPD Manual library.';
        if (message.toLowerCase().includes('sign in') || message.toLowerCase().includes('session')) router.replace('/');
        else if (active) setError(message);
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [router, refresh]);

  if (loading) return <main className="fpd-shell"><div className="fpd-loading" role="status" aria-live="polite">Loading FPD Manual library…</div></main>;

  return (
    <main className={`fpd-shell${canViewUnpublished ? ' has-workspace-sidebar' : ''}`}>
      {canViewUnpublished && <WorkspaceSidebar active="fpd" roles={roles}/>}
      <header className="fpd-topbar">
        <Link href="/dashboard" className="fpd-brand"><SeaspanLogo className="fpd-brand-logo" priority/><span><small>Manning Partner Portal</small></span></Link>
        <div className="fpd-top-actions">{canViewUnpublished ? <span className="workspace-topbar-notification" aria-hidden="true"><LineIcon name="bell" size={20}/><i/></span> : <Link href="/dashboard">Partner workspace</Link>}{me && <div className="workspace-user-chip"><span className="workspace-user-avatar">{me.fullName.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</span><span><strong>{me.fullName}</strong><small>{roles.map((role) => role.replace(/_/g, ' ')).join(' · ')}</small></span></div>}</div>
      </header>
      <div className="fpd-container">
        <div className="fpd-breadcrumb"><Link href="/dashboard">Workspace</Link><span>/</span><strong>FPD Manual</strong></div>
        <div className="fpd-heading-row">
          <div><div className="fpd-eyebrow">CONTROLLED PDF LIBRARY</div><h1>Seaspan FPD Manual</h1><p>Open assigned PDF manuals in the secure, watermarked document viewer.</p></div>
          {canViewUnpublished && <Link href="/admin?tab=fpd" className="fpd-primary">Manage PDF access →</Link>}
        </div>
        {error && <div className="fpd-alert error" role="alert"><strong>Unable to load library</strong><span>{error}</span><button type="button" className="fpd-alert-retry" onClick={() => void refresh()}>Try again</button><button type="button" className="fpd-alert-dismiss" aria-label="Dismiss library error" onClick={() => setError('')}>×</button></div>}
        <section className="fpd-panel fpd-library-panel">
          <div className="fpd-panel-head"><div><h2>Available PDF versions</h2><p>{canViewUnpublished ? 'Internal view of uploaded PDF versions and publication status.' : 'Published PDF documents assigned to your Manning Partner organisation.'}</p></div><span className="fpd-count">{manuals.length} version{manuals.length === 1 ? '' : 's'}</span></div>
          {manuals.length ? <div className="fpd-table-wrap" role="region" aria-label="Available PDF manual versions" tabIndex={0}><table className="fpd-table"><thead><tr><th>MANUAL</th><th>VERSION</th><th>STATUS</th><th>PAGES</th><th>PDF FILE</th><th>UPDATED</th><th>ACTIONS</th></tr></thead><tbody>
            {paginatedManuals.map((manual) => <tr key={manual.id}>
              <td><strong>{manual.title}</strong><small>{manual.description || 'Seaspan controlled PDF manual'}</small></td>
              <td>{manual.versionLabel}<small>Version {manual.versionNumber}</small></td>
              <td><span className={`fpd-status ${manual.status}`}>{manual.status.replace('_', ' ')}</span></td>
              <td>{manual.pageCount || '—'}</td>
              <td><span className="fpd-file-name" title={manual.document.filename}>{manual.document.filename}</span><small>{sizeLabel(manual.document.size)}</small></td>
              <td>{dateLabel(manual.publishedAt || manual.createdAt)}</td>
              <td><div className="fpd-row-actions"><button className="fpd-mini-button" disabled={!canViewUnpublished && manual.status !== 'published'} onClick={() => setViewer({ versionId: manual.id, title: `${manual.title} · ${manual.versionLabel}`, filename: manual.document.filename })}>Open PDF</button></div></td>
            </tr>)}
          </tbody></table></div> : <div className="fpd-empty"><strong>No PDF manuals are available</strong><p>{canViewUnpublished ? 'Upload the approved PDF from Administration → FPD Manual Access, then grant partner organisations access.' : 'Your organisation has not yet been assigned access to a published FPD Manual PDF.'}</p></div>}
          <ClientPagination className="fpd-manual-pagination" page={currentManualPage} pageSize={manualPageSize} total={manuals.length} onPageChange={setManualPage} onPageSizeChange={setManualPageSize} label="FPD manual PDF versions" />
        </section>
        <div className="fpd-security-foot"><span>🔒</span><div><strong>Controlled PDF access</strong><small>PDF retrieval checks the organisation's current access grant on every request. Pages are watermarked server-side with the viewer's identity and session. Browser controls cannot prevent external screen capture or photography.</small></div></div>
      </div>
      {viewer && me && <SeaspanPdfViewer documentUrl={`/fpd/manuals/versions/${viewer.versionId}/document`} title={viewer.title} filename={viewer.filename} user={me} onClose={() => setViewer(null)} />}
    </main>
  );
}
