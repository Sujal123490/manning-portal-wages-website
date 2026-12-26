'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ClientPagination from '@/components/ClientPagination';
import LineIcon from '@/components/LineIcon';
import SeaspanLogo from '@/components/SeaspanLogo';
import SeaspanPdfViewer from '@/components/SeaspanPdfViewer';

import { announceApiSuccess } from '@/lib/success-toast';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

type Me = { id: string; email: string; fullName: string; organisation: string; roles: string[]; sessionId: string };
type Domain = { id: string; domain: string; isActive: boolean };
type Organisation = { id: string; name: string; type: 'seaspan' | 'manning_partner'; isActive: boolean; microsoftTenantId: string | null; domains: Domain[]; userCount: number; pendingInvitationCount: number };
type PortalUser = { id: string; fullName: string; email: string; status: string; organisationId: string; organisationName: string; organisationType: 'seaspan' | 'manning_partner'; lastLoginAt: string | null; createdAt: string; roles: string[] };
type Invitation = { id: string; email: string; fullName: string; role: string; organisationId: string; organisationName: string; expiresAt: string; acceptedAt: string | null; revokedAt: string | null; createdAt: string; status: string };
type AuditEntry = { id: string; action: string; resourceType: string | null; resourceId: string | null; metadata: Record<string, unknown> | null; createdAt: string; actorName: string | null; actorEmail: string | null; organisationName: string | null };
type Overview = { organisations: number; activeOrganisations: number; users: number; activeUsers: number; pendingInvitations: number; recentActivity: AuditEntry[] };
type AccessReview = { asOf: string; inactivityThresholdDays: number; autoSuspendEnabled: boolean; users: Array<PortalUser & { activityAt: string; lastMfaMethod: string | null; daysInactive: number; daysUntilAutoSuspend: number | null; autoSuspendExempt: boolean }> };
type Tab = 'overview' | 'organisations' | 'users' | 'access' | 'fpd' | 'email' | 'audit';
type FpdPartner = { id: string; name: string };
type FpdVersion = { id: string; manualId: string; title: string; description?: string | null; versionNumber: number; versionLabel: string; status: string; pageCount: number; createdAt: string; publishedAt?: string | null; document: { id: string; filename: string; size: number }; assignedPartners: FpdPartner[] };
type FpdViewerState = { versionId: string; title: string; filename: string };
type EmailStatus = { configured: boolean; provider: string; host: string | null; port: number | null; secure: boolean; sender: string | null; authenticationEnabled: boolean; usernameConfigured: boolean; passwordConfigured: boolean; note: string };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData;
  const response = await fetch(`${API}${path}`, {
    ...init,
    credentials: 'include',
    headers: { ...(isFormData ? {} : { 'Content-Type': 'application/json' }), ...(init?.headers || {}) },
  });
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  if (!response.ok) {
    const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    throw new Error(message || `Request failed (${response.status}).`);
  }
  announceApiSuccess(path, init?.method || 'GET');
  return body as T;
}

function dateLabel(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function titleCase(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());
}

export default function AdminPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [users, setUsers] = useState<PortalUser[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [accessReview, setAccessReview] = useState<AccessReview | null>(null);
  const [accessReviewLoading, setAccessReviewLoading] = useState(false);
  const [tab, setTab] = useState<Tab>('overview');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [organisationSearch, setOrganisationSearch] = useState('');
  const [organisationPage, setOrganisationPage] = useState(1);
  const [organisationPageSize, setOrganisationPageSize] = useState(10);
  const [usersPage, setUsersPage] = useState(1);
  const [usersPageSize, setUsersPageSize] = useState(10);
  const [invitationsPage, setInvitationsPage] = useState(1);
  const [invitationsPageSize, setInvitationsPageSize] = useState(10);
  const [accessReviewPage, setAccessReviewPage] = useState(1);
  const [accessReviewPageSize, setAccessReviewPageSize] = useState(10);
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(10);
  const [cbaVersionCount, setCbaVersionCount] = useState<number | null>(null);
  const [overviewOrgStatus, setOverviewOrgStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [overviewOrgPage, setOverviewOrgPage] = useState(1);
  const [overviewOrgPageSize, setOverviewOrgPageSize] = useState(10);
  const [showCreateOrganisation, setShowCreateOrganisation] = useState(false);
  const [newOrganisationName, setNewOrganisationName] = useState('');
  const [newOrganisationDomains, setNewOrganisationDomains] = useState('');
  const [newPartnerAdminName, setNewPartnerAdminName] = useState('');
  const [newPartnerAdminEmail, setNewPartnerAdminEmail] = useState('');
  const [emailStatus, setEmailStatus] = useState<EmailStatus | null>(null);
  const [emailStatusLoading, setEmailStatusLoading] = useState(false);
  const [inviteFullName, setInviteFullName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteOrganisationId, setInviteOrganisationId] = useState('');
  const [inviteRole, setInviteRole] = useState('partner_user');
  const [domainInputs, setDomainInputs] = useState<Record<string, string>>({});
  const [microsoftTenantInputs, setMicrosoftTenantInputs] = useState<Record<string, string>>({});
  const [fpdVersions, setFpdVersions] = useState<FpdVersion[]>([]);
  const [fpdPartners, setFpdPartners] = useState<FpdPartner[]>([]);
  const [fpdLoading, setFpdLoading] = useState(false);
  const [selectedFpdVersion, setSelectedFpdVersion] = useState<FpdVersion | null>(null);
  const [fpdUploadOpen, setFpdUploadOpen] = useState(false);
  const [fpdUploadMode, setFpdUploadMode] = useState<'new' | 'version'>('new');
  const [fpdTargetManualId, setFpdTargetManualId] = useState('');
  const [fpdUploadTitle, setFpdUploadTitle] = useState('Seaspan FPD Manual');
  const [fpdUploadDescription, setFpdUploadDescription] = useState('');
  const [fpdVersionLabel, setFpdVersionLabel] = useState('1.0');
  const [fpdUploadFile, setFpdUploadFile] = useState<File | null>(null);
  const [fpdViewer, setFpdViewer] = useState<FpdViewerState | null>(null);

  const isSeaspanAdmin = Boolean(me?.roles.some((role) => role === 'super_admin' || role === 'seaspan_admin'));
  const isSuperAdmin = Boolean(me?.roles.includes('super_admin'));
  const isPartnerAdmin = Boolean(me?.roles.includes('partner_admin') && !isSeaspanAdmin);
  const canManageOrganisations = isSeaspanAdmin;
  const eligibleInviteOrganisations = organisations.filter((org) => org.isActive && (isPartnerAdmin ? org.type === 'manning_partner' : true));
  const selectedInviteOrganisation = organisations.find((org) => org.id === inviteOrganisationId);
  const inviteEmailDomain = inviteEmail.trim().toLowerCase().split('@')[1] || '';
  const inviteEmailDomainApproved = Boolean(selectedInviteOrganisation?.domains.some((domain) => domain.isActive && domain.domain === inviteEmailDomain));

  const refresh = useCallback(async () => {
    const [summary, orgRows, userRows, invitationRows, logs, cbaRows] = await Promise.all([
      api<Overview>('/admin/overview'),
      api<Organisation[]>('/admin/organisations'),
      api<PortalUser[]>('/admin/users'),
      api<Invitation[]>('/admin/invitations'),
      api<AuditEntry[]>('/admin/audit-logs'),
      isPartnerAdmin ? Promise.resolve([] as Array<{ id: string }>) : api<Array<{ id: string }>>('/cba').catch(() => []),
    ]);
    setOverview(summary);
    setOrganisations(orgRows);
    setUsers(userRows);
    setInvitations(invitationRows);
    setAuditLogs(logs);
    setCbaVersionCount(cbaRows.length);
    const eligibleOrganisations = orgRows.filter((org) => org.isActive);
    const preferredOrganisation = eligibleOrganisations.find((org) => org.type === 'manning_partner') || eligibleOrganisations.find((org) => org.type === 'seaspan');
    setInviteOrganisationId((current) => eligibleOrganisations.some((org) => org.id === current) ? current : preferredOrganisation?.id || '');
    if (!inviteOrganisationId && preferredOrganisation?.type === 'seaspan') setInviteRole('seaspan_admin');
  }, [isPartnerAdmin]);

  const refreshFpdAdmin = useCallback(async () => {
    const [versions, partners] = await Promise.all([
      api<FpdVersion[]>('/fpd/manuals'),
      api<FpdPartner[]>('/fpd/manuals/partners'),
    ]);
    setFpdVersions(versions);
    setFpdPartners(partners);
  }, []);

  async function loadAccessReview() {
    setAccessReviewLoading(true);
    setError('');
    try {
      setAccessReview(await api<AccessReview>('/admin/access-review'));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to load the access review.');
    } finally {
      setAccessReviewLoading(false);
    }
  }

  async function changeUserRole(user: PortalUser, role: string) {
    if (!role || role === user.roles[0]) return;
    const confirmed = window.confirm(`Change ${user.fullName}'s role from ${user.roles.join(', ') || 'none'} to ${titleCase(role)}? Their active sessions will be revoked and they must sign in again.`);
    if (!confirmed) return;
    await runAction(
      () => api(`/admin/users/${user.id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }),
      `${user.fullName}'s role was changed to ${titleCase(role)}.`,
    );
  }

  async function loadEmailStatus() {
    setEmailStatusLoading(true);
    try {
      setEmailStatus(await api<EmailStatus>('/admin/email/status'));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to load email delivery status.');
    } finally {
      setEmailStatusLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const currentUser = await api<Me>('/auth/me');
        if (!currentUser.roles.some((role) => ['super_admin', 'seaspan_admin', 'partner_admin'].includes(role))) {
          router.replace('/dashboard');
          return;
        }
        if (active) setMe(currentUser);
        await refresh();
      } catch (caught) {
        if (active) {
          const message = caught instanceof Error ? caught.message : 'Unable to load administration console.';
          if (message.toLowerCase().includes('sign in') || message.toLowerCase().includes('session')) router.replace('/');
          else setError(message);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    const requestedTab = new URLSearchParams(window.location.search).get('tab') as Tab | null;
    if (requestedTab && ['overview', 'organisations', 'users', 'access', 'fpd', 'email', 'audit'].includes(requestedTab)) setTab(requestedTab);
    return () => { active = false; };
  }, [refresh, router]);

  useEffect(() => {
    if (tab !== 'fpd' || !isSeaspanAdmin) return;
    let active = true;
    setFpdLoading(true);
    refreshFpdAdmin().catch((caught) => {
      if (active) setError(caught instanceof Error ? caught.message : 'Unable to load FPD Manual access.');
    }).finally(() => { if (active) setFpdLoading(false); });
    return () => { active = false; };
  }, [tab, isSeaspanAdmin, refreshFpdAdmin]);

  const filteredUsers = useMemo(() => {
    const search = userSearch.trim().toLowerCase();
    if (!search) return users;
    return users.filter((user) => `${user.fullName} ${user.email} ${user.organisationName} ${user.roles.join(' ')}`.toLowerCase().includes(search));
  }, [users, userSearch]);

  const filteredOrganisations = useMemo(() => {
    const search = organisationSearch.trim().toLowerCase();
    if (!search) return organisations;
    return organisations.filter((org) => `${org.name} ${org.domains.map((domain) => domain.domain).join(' ')}`.toLowerCase().includes(search));
  }, [organisations, organisationSearch]);

  const filteredOverviewOrganisations = useMemo(() => {
    const search = organisationSearch.trim().toLowerCase();
    return organisations.filter((org) => {
      const matchesSearch = !search || `${org.name} ${org.domains.map((domain) => domain.domain).join(' ')}`.toLowerCase().includes(search);
      const matchesStatus = overviewOrgStatus === 'all' || (overviewOrgStatus === 'active' ? org.isActive : !org.isActive);
      return matchesSearch && matchesStatus;
    });
  }, [organisations, organisationSearch, overviewOrgStatus]);

  useEffect(() => { setUsersPage(1); }, [userSearch]);
  useEffect(() => { setOrganisationPage(1); }, [organisationSearch]);
  useEffect(() => { setOverviewOrgPage(1); }, [organisationSearch, overviewOrgStatus]);

  const organisationPageCount = Math.max(1, Math.ceil(filteredOrganisations.length / organisationPageSize));
  const currentOrganisationPage = Math.min(organisationPage, organisationPageCount);
  const paginatedOrganisations = useMemo(() => filteredOrganisations.slice((currentOrganisationPage - 1) * organisationPageSize, currentOrganisationPage * organisationPageSize), [filteredOrganisations, currentOrganisationPage, organisationPageSize]);
  const overviewOrgPageCount = Math.max(1, Math.ceil(filteredOverviewOrganisations.length / overviewOrgPageSize));
  const currentOverviewOrgPage = Math.min(overviewOrgPage, overviewOrgPageCount);
  const paginatedOverviewOrganisations = useMemo(() => filteredOverviewOrganisations.slice((currentOverviewOrgPage - 1) * overviewOrgPageSize, currentOverviewOrgPage * overviewOrgPageSize), [filteredOverviewOrganisations, currentOverviewOrgPage, overviewOrgPageSize]);
  const usersPageCount = Math.max(1, Math.ceil(filteredUsers.length / usersPageSize));
  const currentUsersPage = Math.min(usersPage, usersPageCount);
  const paginatedUsers = useMemo(() => filteredUsers.slice((currentUsersPage - 1) * usersPageSize, currentUsersPage * usersPageSize), [filteredUsers, currentUsersPage, usersPageSize]);
  const invitationsPageCount = Math.max(1, Math.ceil(invitations.length / invitationsPageSize));
  const currentInvitationsPage = Math.min(invitationsPage, invitationsPageCount);
  const paginatedInvitations = useMemo(() => invitations.slice((currentInvitationsPage - 1) * invitationsPageSize, currentInvitationsPage * invitationsPageSize), [invitations, currentInvitationsPage, invitationsPageSize]);
  const accessReviewUsers = accessReview?.users || [];
  const accessReviewPageCount = Math.max(1, Math.ceil(accessReviewUsers.length / accessReviewPageSize));
  const currentAccessReviewPage = Math.min(accessReviewPage, accessReviewPageCount);
  const paginatedAccessReviewUsers = useMemo(() => accessReviewUsers.slice((currentAccessReviewPage - 1) * accessReviewPageSize, currentAccessReviewPage * accessReviewPageSize), [accessReviewUsers, currentAccessReviewPage, accessReviewPageSize]);
  const auditPageCount = Math.max(1, Math.ceil(auditLogs.length / auditPageSize));
  const currentAuditPage = Math.min(auditPage, auditPageCount);
  const paginatedAuditLogs = useMemo(() => auditLogs.slice((currentAuditPage - 1) * auditPageSize, currentAuditPage * auditPageSize), [auditLogs, currentAuditPage, auditPageSize]);

  async function openFpdAccess(versionId: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      const detail = await api<FpdVersion>(`/fpd/manuals/versions/${versionId}`);
      setSelectedFpdVersion(detail);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to load FPD partner assignments.'); }
    finally { setBusy(false); }
  }

  async function changeFpdPartnerAccess(version: FpdVersion, partner: FpdPartner, grant: boolean) {
    const verb = grant ? 'grant access to' : 'revoke access from';
    if (!grant && !window.confirm(`Revoke ${partner.name}'s access to ${version.title} (${version.versionLabel})? The organisation will immediately lose access to the PDF.`)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const method = grant ? 'POST' : 'DELETE';
      await api(`/fpd/manuals/versions/${version.id}/access/${partner.id}`, { method });
      await refreshFpdAdmin();
      const detail = await api<FpdVersion>(`/fpd/manuals/versions/${version.id}`);
      setSelectedFpdVersion(detail);
      setNotice(`${partner.name}: access ${grant ? 'granted' : 'revoked'}.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : `Unable to ${verb} this PDF.`); }
    finally { setBusy(false); }
  }

  async function submitFpdUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!fpdUploadFile) { setError('Choose a PDF file before uploading.'); return; }
    if (fpdUploadMode === 'version' && !fpdTargetManualId) { setError('Select the manual that this PDF version belongs to.'); return; }
    const form = new FormData();
    form.append('file', fpdUploadFile);
    form.append('versionLabel', fpdVersionLabel.trim());
    if (fpdUploadMode === 'new') {
      form.append('title', fpdUploadTitle.trim());
      form.append('description', fpdUploadDescription.trim());
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const result = fpdUploadMode === 'new'
        ? await api<FpdVersion>('/fpd/manuals', { method: 'POST', body: form })
        : await api<FpdVersion>(`/fpd/manuals/${fpdTargetManualId}/versions`, { method: 'POST', body: form });
      await refreshFpdAdmin();
      const detail = await api<FpdVersion>(`/fpd/manuals/versions/${result.id}`);
      setSelectedFpdVersion(detail);
      setFpdUploadFile(null); setFpdUploadOpen(false);
      setNotice('PDF uploaded successfully as a Draft. No text extraction or OCR was performed. Grant partner access, then publish.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to upload the FPD PDF.'); }
    finally { setBusy(false); }
  }

  async function fpdWorkflow(version: FpdVersion, action: 'publish' | 'archive' | 'activate-pdf') {
    const confirmation = action === 'publish'
      ? `Publish ${version.title} (${version.versionLabel}) to the assigned Manning Partners?`
      : action === 'archive'
        ? `Archive ${version.title} (${version.versionLabel})?`
        : `Activate the stored PDF for ${version.title} (${version.versionLabel}) as a Draft without text extraction?`;
    if (!window.confirm(confirmation)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await api(`/fpd/manuals/versions/${version.id}/${action}`, { method: 'POST' });
      await refreshFpdAdmin();
      const detail = await api<FpdVersion>(`/fpd/manuals/versions/${version.id}`);
      setSelectedFpdVersion(detail);
      setNotice(action === 'publish' ? 'PDF version published.' : action === 'archive' ? 'PDF version archived.' : 'Legacy PDF is now a Draft and ready for partner assignment.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to update the FPD PDF version.'); }
    finally { setBusy(false); }
  }

  async function deleteFpdPdf(version: FpdVersion) {
    const partnerCount = version.assignedPartners?.length || 0;
    const lastVersionWarning = fpdVersions.filter((item) => item.manualId === version.manualId).length === 1
      ? '\nThis is the last version, so the manual entry will also be removed.'
      : '';
    const confirmation = [
      `Permanently delete ${version.title} (${version.versionLabel})?`,
      `${partnerCount} partner access grant${partnerCount === 1 ? '' : 's'} will be revoked.`,
      'The uploaded PDF and its stored bytes will be deleted.',
      lastVersionWarning,
      'This action cannot be undone.',
    ].filter(Boolean).join('\n');
    if (!window.confirm(confirmation)) return;

    setBusy(true); setError(''); setNotice('');
    try {
      await api(`/fpd/manuals/versions/${version.id}`, { method: 'DELETE' });
      if (selectedFpdVersion?.id === version.id) setSelectedFpdVersion(null);
      if (fpdViewer?.versionId === version.id) setFpdViewer(null);
      await refreshFpdAdmin();
      setNotice(`Deleted ${version.title} (${version.versionLabel}) and removed its partner access grants.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to delete the FPD PDF.');
    } finally {
      setBusy(false);
    }
  }

  async function runAction(action: () => Promise<unknown>, successMessage: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      await action();
      await refresh();
      setNotice(successMessage);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The operation could not be completed.');
    } finally { setBusy(false); }
  }

  async function submitOrganisation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const contactName = newPartnerAdminName.trim();
    const contactEmail = newPartnerAdminEmail.trim().toLowerCase();
    if (Boolean(contactName) !== Boolean(contactEmail)) {
      setError('Enter both the primary partner administrator name and email, or leave both fields empty.');
      return;
    }
    const domains = newOrganisationDomains.split(/[\s,;]+/).map((value) => value.trim()).filter(Boolean).map((value) => {
      // Accept a pasted email address in the domain field and derive its domain.
      return value.includes('@') ? value.slice(value.lastIndexOf('@') + 1).toLowerCase() : value.replace(/^@/, '').toLowerCase();
    });
    // Manning Partner email domains are optional metadata. The invited email
    // itself is the access boundary, so Gmail and other personal providers work.
    const uniqueDomains = [...new Set(domains)];

    await runAction(async () => {
      const created = await api<{ id: string }>('/admin/organisations', { method: 'POST', body: JSON.stringify({ name: newOrganisationName.trim(), domains: uniqueDomains }) });
      if (contactEmail && contactName) {
        try {
          await api('/admin/invitations', { method: 'POST', body: JSON.stringify({ email: contactEmail, fullName: contactName, organisationId: created.id, role: 'partner_admin' }) });
        } catch (caught) {
          await refresh();
          setNewOrganisationName(''); setNewOrganisationDomains(''); setNewPartnerAdminName(''); setNewPartnerAdminEmail(''); setShowCreateOrganisation(false);
          throw new Error(`The Manning Partner was created, but the primary administrator invitation could not be delivered. ${caught instanceof Error ? caught.message : 'Check Email delivery, then send the invitation from Users & invitations.'}`);
        }
      }
      setNewOrganisationName(''); setNewOrganisationDomains(''); setNewPartnerAdminName(''); setNewPartnerAdminEmail(''); setShowCreateOrganisation(false);
    }, contactEmail ? 'Manning Partner created and its primary administrator invitation was emailed.' : 'Manning Partner organisation created.');
  }

  async function submitInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanEmail = inviteEmail.trim().toLowerCase();
    if (selectedInviteOrganisation?.type === 'seaspan' && inviteEmailDomain && !inviteEmailDomainApproved) {
      setError(`The email domain @${inviteEmailDomain} is not approved for the Seaspan internal organisation.`);
      return;
    }
    await runAction(async () => {
      await api('/admin/invitations', { method: 'POST', body: JSON.stringify({ email: cleanEmail, fullName: inviteFullName.trim(), organisationId: inviteOrganisationId, role: isPartnerAdmin ? 'partner_user' : inviteRole }) });
      setInviteFullName(''); setInviteEmail('');
    }, 'Invitation sent successfully.');
  }

  async function addDomain(org: Organisation) {
    const rawValue = (domainInputs[org.id] || '').trim().toLowerCase();
    const domain = rawValue.includes('@') ? rawValue.slice(rawValue.lastIndexOf('@') + 1) : rawValue.replace(/^@/, '');
    if (!domain) return;
    await runAction(async () => {
      await api(`/admin/organisations/${org.id}/domains`, { method: 'POST', body: JSON.stringify({ domain }) });
      setDomainInputs((current) => ({ ...current, [org.id]: '' }));
    }, `Approved domain added to ${org.name}.`);
  }

  async function setMicrosoftTenant(org: Organisation) {
    const tenantId = (microsoftTenantInputs[org.id] ?? org.microsoftTenantId ?? '').trim().toLowerCase();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantId)) {
      setError('Enter a valid Microsoft Entra tenant GUID.');
      return;
    }
    await runAction(() => api(`/admin/organisations/${org.id}/microsoft-tenant`, {
      method: 'PATCH',
      body: JSON.stringify({ microsoftTenantId: tenantId }),
    }), `Microsoft Entra tenant pinned for ${org.name}.`);
  }

  async function sendTestEmail() {
    await runAction(() => api('/admin/email/test', { method: 'POST' }), `Test email sent to ${me?.email || 'your account'}.`);
    await loadEmailStatus();
  }

  async function logout() {
    await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => undefined);
    router.replace('/');
  }

  if (loading) return <main className="admin-loading">Loading Seaspan administration…</main>;

  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-nav-label">WORKSPACE</div>
        <nav className="admin-nav" aria-label="Admin navigation">
          <button className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}><span><LineIcon name="home"/></span> Overview</button>
          {canManageOrganisations && <button className={tab === 'organisations' ? 'active' : ''} onClick={() => setTab('organisations')}><span><LineIcon name="building"/></span> Organisations</button>}
          <button className={tab === 'users' ? 'active' : ''} onClick={() => setTab('users')}><span><LineIcon name="users"/></span> Users & invitations</button>
          {!isPartnerAdmin && <Link href="/wage-scale" className="admin-nav-link"><span><LineIcon name="file"/></span> CBA Register</Link>}
          {isSeaspanAdmin && <button className={tab === 'fpd' ? 'active' : ''} onClick={() => { setTab('fpd'); setSelectedFpdVersion(null); }}><span><LineIcon name="book"/></span> FPD Manual</button>}
          {isSeaspanAdmin && <button className={tab === 'access' ? 'active' : ''} onClick={() => { setTab('access'); void loadAccessReview(); }}><span><LineIcon name="shield"/></span> Access review</button>}
          {isSeaspanAdmin && <button className={tab === 'email' ? 'active' : ''} onClick={() => { setTab('email'); void loadEmailStatus(); }}><span><LineIcon name="mail"/></span> Email delivery</button>}
          <button className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}><span><LineIcon name="list"/></span> Audit log</button>
        </nav>
        <div className="admin-sidebar-bottom">
          <div className="admin-security-note"><span className="security-dot"/> Secure administration<br/><small>Access is recorded for audit.</small></div>
          <button className="admin-sidebar-link" onClick={() => router.push('/dashboard')}>← Partner workspace</button>
          <button className="admin-sidebar-link" onClick={logout}>↗ Sign out</button>
        </div>
      </aside>

      <section className="admin-main">
        <header className="admin-topbar">
          <Link href="/dashboard" className="admin-header-brand" aria-label="Seaspan Manning Partner Portal home">
            <SeaspanLogo className="admin-header-brand-image" priority />
            <span><small>Manning Partner Portal</small></span>
          </Link>
          <div className="admin-topbar-actions">
            <span className="admin-topbar-notification" aria-hidden="true"><LineIcon name="bell" size={20}/><i/></span>
            <div className="admin-user-chip"><div className="admin-avatar">{(me?.fullName || 'A').split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</div><div><strong>{me?.fullName}</strong><small>{me?.roles.map(titleCase).join(' · ')}</small></div></div>
          </div>
        </header>
        <div className="admin-content">
          {error && <div className="admin-alert error" role="alert"><strong>Action could not be completed</strong><span>{error}</span><button onClick={() => setError('')}>×</button></div>}
          {notice && <div className="admin-alert success" role="status"><strong>Success</strong><span>{notice}</span><button onClick={() => setNotice('')}>×</button></div>}

          {tab === 'overview' && <>
            <div className="admin-intro-row"><div><div className="admin-eyebrow">CONTROL CENTRE</div><h1>Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, {me?.fullName.split(' ')[0]}.</h1><p>Manage partner organisations, access invitations and portal activity.</p></div><span className="admin-live-indicator"><i/> Portal access active</span></div>
            <div className="admin-metric-grid">
              <Metric label="Organisations" value={overview?.organisations ?? '—'} detail={`${overview?.activeOrganisations ?? 0} active`} icon="grid" />
              <Metric label="Registered users" value={overview?.users ?? '—'} detail={`${overview?.activeUsers ?? 0} active accounts`} icon="users" />
              <Metric label="Pending invitations" value={overview?.pendingInvitations ?? '—'} detail="Awaiting account activation" icon="mail" />
              <Metric label="CBA versions" value={cbaVersionCount ?? '—'} detail="Wage-scale versions" icon="file" />
            </div>
            <div className="admin-overview-grid">
              <section className="admin-panel">
                <div className="admin-panel-heading"><div><h2>Recent activity</h2><p>Latest administrative and access events</p></div><button className="admin-text-button" onClick={() => setTab('audit')}>View audit log →</button></div>
                <AuditList items={overview?.recentActivity || []}/>
              </section>
              <section className="admin-panel admin-quick-panel">
                <div className="admin-panel-heading"><div><h2>Quick actions</h2><p>Common administration tasks</p></div></div>
                {canManageOrganisations && <button className="quick-action" onClick={() => { setTab('organisations'); setShowCreateOrganisation(true); }}><span className="quick-icon"><LineIcon name="plus"/></span><span><strong>Add Manning Partner</strong><small>Create an organisation and optionally invite its primary contact</small></span><b>→</b></button>}
                <button className="quick-action" onClick={() => setTab('users')}><span className="quick-icon"><LineIcon name="mail"/></span><span><strong>Invite a user</strong><small>Send a secure portal invitation</small></span><b>→</b></button>
                <button className="quick-action" onClick={() => setTab('users')}><span className="quick-icon"><LineIcon name="users"/></span><span><strong>Manage user access</strong><small>Review, suspend or revoke accounts</small></span><b>→</b></button>
                <Link className="quick-action" href="/wage-scale"><span className="quick-icon"><LineIcon name="file"/></span><span><strong>Create new CBA</strong><small>Start a wage-scale version</small></span><b>→</b></Link>
                <button className="quick-action" onClick={() => { setTab('fpd'); setFpdUploadOpen(true); }}><span className="quick-icon"><LineIcon name="book"/></span><span><strong>Upload FPD manual PDF</strong><small>Upload a PDF, then grant or revoke partner access</small></span><b>→</b></button>
              </section>
            </div>
            <section className="admin-table-section overview-organisations-section">
              <div className="admin-panel-heading"><div><h2>My organisations</h2><p>Manning partner organisations and their status.</p></div><button className="admin-primary-button" onClick={() => { setTab('organisations'); setShowCreateOrganisation(true); }}>＋ Add organisation</button></div>
              <div className="admin-toolbar overview-org-toolbar"><div className="admin-search"><span>⌕</span><input value={organisationSearch} onChange={(event) => setOrganisationSearch(event.target.value)} placeholder="Search organisations or domains"/></div><select className="admin-status-filter" aria-label="Filter organisations by status" value={overviewOrgStatus} onChange={(event) => setOverviewOrgStatus(event.target.value as 'all' | 'active' | 'inactive')}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select><span className="admin-result-count">{filteredOverviewOrganisations.length} organisations</span></div>
              <div className="table-wrap"><table className="admin-table overview-org-table"><thead><tr><th>Organisation</th><th>Domain</th><th>Type</th><th>Users</th><th>Invitations</th><th>Status</th><th>Actions</th></tr></thead><tbody>{paginatedOverviewOrganisations.map((org) => <tr key={org.id}><td><strong>{org.name}</strong><small>{org.type === 'seaspan' ? 'Internal organisation' : 'Manning Partner'}</small></td><td>{org.domains.filter((domain) => domain.isActive).map((domain) => domain.domain).join(', ') || '—'}</td><td>{org.type === 'seaspan' ? 'Internal' : 'Manning Partner'}</td><td>{org.userCount}</td><td>{org.pendingInvitationCount}</td><td><span className={`status-pill ${org.isActive ? 'active' : 'suspended'}`}>{org.isActive ? 'Active' : 'Inactive'}</span></td><td><button className="admin-text-button" onClick={() => setTab('organisations')}>Manage →</button></td></tr>)}</tbody></table>{filteredOverviewOrganisations.length === 0 && <EmptyState title="No organisations found" text="Try another search or status filter."/>}</div>
              <ClientPagination className="admin-pagination" page={currentOverviewOrgPage} pageSize={overviewOrgPageSize} total={filteredOverviewOrganisations.length} onPageChange={setOverviewOrgPage} onPageSizeChange={setOverviewOrgPageSize}/>
            </section>
          </>}

          {tab === 'organisations' && canManageOrganisations && <>
            <div className="admin-section-heading"><div><div className="admin-eyebrow">PARTNER DIRECTORY</div><h1>Manning Partner organisations</h1><p>Maintain partner records and optional company-domain metadata. Partner access is invitation-based and supports personal email providers.</p></div><button className="admin-primary-button" onClick={() => setShowCreateOrganisation((value) => !value)}>＋ Add organisation</button></div>
            {showCreateOrganisation && <section className="admin-panel create-panel"><div className="admin-panel-heading"><div><h2>Create Manning Partner</h2><p>Register the partner and optionally invite its primary administrator in one step.</p></div><button className="close-button" type="button" aria-label="Close create organisation form" onClick={() => setShowCreateOrganisation(false)}>×</button></div><form className="admin-form-grid" onSubmit={submitOrganisation}><Field label="Organisation name"><input required maxLength={180} value={newOrganisationName} onChange={(event) => setNewOrganisationName(event.target.value)} placeholder="e.g. Example Manning Services"/></Field><Field label="Optional corporate email domains" hint="Optional directory metadata only. Manning Partner users can be invited using any email provider, including Gmail."><input value={newOrganisationDomains} onChange={(event) => setNewOrganisationDomains(event.target.value)} placeholder="example.com, example.org"/></Field><div className="form-subheading" style={{ gridColumn: '1 / -1' }}>Primary partner administrator <span className="muted-action">Optional</span></div><Field label="Administrator full name"><input maxLength={180} value={newPartnerAdminName} onChange={(event) => setNewPartnerAdminName(event.target.value)} placeholder="Partner administrator name"/></Field><Field label="Administrator email" hint="Corporate or personal email is accepted, including Gmail. An invitation will be sent to this exact address."><input type="email" maxLength={320} value={newPartnerAdminEmail} onChange={(event) => setNewPartnerAdminEmail(event.target.value)} placeholder="name@gmail.com or name@partner-company.com"/></Field><div className="form-actions"><button className="admin-primary-button" disabled={busy}>Create partner{newPartnerAdminEmail.trim() ? ' & send invitation' : ''}</button></div></form></section>}
            <div className="admin-toolbar"><div className="admin-search"><span>⌕</span><input value={organisationSearch} onChange={(event) => setOrganisationSearch(event.target.value)} placeholder="Search organisations or domains"/></div><span className="admin-result-count">{filteredOrganisations.length} organisations</span></div>
            <div className="organisation-list">{paginatedOrganisations.map((org) => <article className="admin-panel organisation-card" key={org.id}>
              <div className="organisation-card-head"><div className="organisation-monogram">{org.name.slice(0, 1).toUpperCase()}</div><div className="organisation-title"><h2>{org.name}</h2><div><span className={`status-pill ${org.isActive ? 'active' : 'suspended'}`}>{org.isActive ? 'Active' : 'Inactive'}</span><span className="organisation-type">{org.type === 'seaspan' ? 'Internal organisation' : 'Manning Partner'}</span></div></div><div className="organisation-stat"><strong>{org.userCount}</strong><small>Users</small></div><div className="organisation-stat"><strong>{org.pendingInvitationCount}</strong><small>Invitations</small></div>{org.type === 'manning_partner' && <button className="admin-secondary-button compact" disabled={busy} onClick={() => { const next = org.isActive ? 'inactive' : 'active'; if (next === 'inactive' && !window.confirm(`Deactivate ${org.name}? Its users will lose portal access until it is reactivated.`)) return; void runAction(() => api(`/admin/organisations/${org.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next }) }), `Organisation ${next === 'inactive' ? 'deactivated' : 'activated'}.`); }}>{org.isActive ? 'Deactivate' : 'Activate'}</button>}</div>
              <div className="domain-section"><div className="domain-section-title">{org.type === 'manning_partner' ? 'OPTIONAL CORPORATE EMAIL DOMAINS' : 'SEASPAN EMAIL DOMAINS'}</div><div className="domain-chips">{org.domains.map((domain) => <span className={`domain-chip ${!domain.isActive ? 'inactive' : ''}`} key={domain.id}>{domain.domain}{!domain.isActive && <em>inactive</em>}{org.type === 'manning_partner' && domain.isActive && <button type="button" title="Deactivate domain metadata" aria-label={`Deactivate ${domain.domain} metadata`} disabled={busy} onClick={() => { if (!window.confirm(`Deactivate ${domain.domain} as optional directory metadata? This does not revoke individually invited users.`)) return; void runAction(() => api(`/admin/organisations/${org.id}/domains/${domain.id}`, { method: 'DELETE' }), `Domain ${domain.domain} deactivated.`); }}>×</button>}</span>)}</div>{org.type === 'manning_partner' && <div className="add-domain-row"><input value={domainInputs[org.id] || ''} onChange={(event) => setDomainInputs((current) => ({ ...current, [org.id]: event.target.value }))} placeholder="Optional company domain, e.g. partner-company.com"/><button className="admin-secondary-button" disabled={busy || !(domainInputs[org.id] || '').trim()} onClick={() => addDomain(org)}>Add domain</button></div>}</div>
              {isSuperAdmin && <div className="domain-section tenant-pin-section"><div className="domain-section-title">MICROSOFT ENTRA TENANT TRUST PIN</div><p className="form-hint">{org.microsoftTenantId ? `Pinned tenant: ${org.microsoftTenantId}` : 'Not pinned. Microsoft sign-in is disabled for this organisation until a tenant is configured.'}</p><div className="add-domain-row"><input value={microsoftTenantInputs[org.id] ?? org.microsoftTenantId ?? ''} onChange={(event) => setMicrosoftTenantInputs((current) => ({ ...current, [org.id]: event.target.value }))} placeholder="00000000-0000-0000-0000-000000000000" aria-label={`Microsoft tenant ID for ${org.name}`}/><button className="admin-secondary-button" disabled={busy || !(microsoftTenantInputs[org.id] ?? org.microsoftTenantId ?? '').trim()} onClick={() => void setMicrosoftTenant(org)}>Save tenant ID</button></div></div>}
            </article>)}{filteredOrganisations.length === 0 && <EmptyState title="No organisations found" text="Try another search or create a new Manning Partner organisation."/>}</div><ClientPagination className="organisation-pagination" page={currentOrganisationPage} pageSize={organisationPageSize} total={filteredOrganisations.length} onPageChange={setOrganisationPage} onPageSizeChange={setOrganisationPageSize} />
          </>}

          {tab === 'users' && <>
            <div className="admin-section-heading"><div><div className="admin-eyebrow">ACCESS MANAGEMENT</div><h1>Users & invitations</h1><p>Invite exact email addresses and control account access. Manning Partner users may use Gmail or company email.</p></div></div>
            <section className="admin-panel invite-panel"><div className="admin-panel-heading"><div><h2>Invite a portal user</h2><p>Manning Partners may use company email or personal email addresses such as Gmail. Each invitation authorises only the exact address entered.</p></div><span className="secure-mini">⌑ Invitation protected</span></div><form className="invite-form" onSubmit={submitInvitation}>
              <Field label="Full name"><input required maxLength={180} value={inviteFullName} onChange={(event) => setInviteFullName(event.target.value)} placeholder="User's full name"/></Field>
              <Field label={selectedInviteOrganisation?.type === 'manning_partner' ? "Partner email address" : "Seaspan corporate email"} hint={selectedInviteOrganisation?.type === 'manning_partner' ? "Company or personal email is accepted, including Gmail, Outlook and other providers. Access is tied to this exact invitation address." : "Use an approved Seaspan corporate email address."}><input type="email" required maxLength={320} value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} onBlur={() => setInviteEmail((value) => value.trim())} placeholder={selectedInviteOrganisation?.type === 'manning_partner' ? "name@gmail.com or name@partner.com" : "name@seaspan.com"}/></Field>{selectedInviteOrganisation?.type === 'seaspan' && inviteEmailDomain && !inviteEmailDomainApproved && <div className="admin-alert error domain-inline-warning" style={{ gridColumn: '1 / -1' }}><span>The domain <strong>@{inviteEmailDomain}</strong> is not in the Seaspan internal domain allowlist.</span></div>}
              <Field label="Organisation"><select required value={inviteOrganisationId} onChange={(event) => { const nextId = event.target.value; const nextOrganisation = organisations.find((org) => org.id === nextId); setInviteOrganisationId(nextId); setInviteRole(nextOrganisation?.type === 'seaspan' ? 'seaspan_admin' : 'partner_user'); }}><option value="">Select an organisation</option>{eligibleInviteOrganisations.map((org) => <option key={org.id} value={org.id}>{org.name}{org.type === 'seaspan' ? ' (Internal)' : ''}</option>)}</select></Field>
              {!isPartnerAdmin && <Field label="Portal role"><select value={inviteRole} onChange={(event) => setInviteRole(event.target.value)}>{selectedInviteOrganisation?.type === 'seaspan' ? <><option value="seaspan_admin">Seaspan Administrator</option><option value="wage_scale_editor">Wage Scale Editor</option><option value="wage_scale_approver">Wage Scale Approver</option></> : <><option value="partner_user">Manning Partner User</option><option value="partner_admin">Manning Partner Administrator</option></>}</select></Field>}
              <button className="admin-primary-button invite-submit" disabled={busy || !inviteOrganisationId || !eligibleInviteOrganisations.length}>Send invitation →</button>
            </form></section>
            <div className="admin-table-section"><div className="admin-panel-heading table-heading"><div><h2>Registered users</h2><p>Accounts currently registered in the portal</p></div><span className="admin-result-count">{filteredUsers.length} users</span></div><div className="admin-toolbar"><div className="admin-search"><span>⌕</span><input value={userSearch} onChange={(event) => setUserSearch(event.target.value)} placeholder="Search name, email, organisation or role"/></div></div><div className="table-wrap"><table className="admin-table"><thead><tr><th>USER</th><th>ORGANISATION</th><th>ROLE</th><th>STATUS</th><th>LAST LOGIN</th><th>ACTION</th></tr></thead><tbody>{paginatedUsers.map((user) => <tr key={user.id}><td><div className="table-user"><span className="table-avatar">{user.fullName.slice(0, 1).toUpperCase()}</span><span><strong>{user.fullName}</strong><small>{user.email}</small></span></div></td><td>{user.organisationName}</td><td><div className="role-tags">{user.roles.map((role) => <span key={role}>{titleCase(role)}</span>)}</div>{isSuperAdmin && user.id !== me?.id && <select className="table-action-select" style={{ marginTop: 7, maxWidth: 170 }} value="" disabled={busy} aria-label={`Change role for ${user.fullName}`} onChange={(event) => { const nextRole = event.target.value; event.target.value = ''; if (nextRole) void changeUserRole(user, nextRole); }}><option value="">Change role…</option>{(user.organisationType === 'seaspan' ? [{ value: 'seaspan_admin', label: 'Seaspan Administrator' }, { value: 'wage_scale_editor', label: 'Wage Scale Editor' }, { value: 'wage_scale_approver', label: 'Wage Scale Approver' }, { value: 'super_admin', label: 'Super Admin' }] : [{ value: 'partner_admin', label: 'Partner Administrator' }, { value: 'partner_user', label: 'Partner User' }]).filter((option) => !user.roles.includes(option.value)).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>}</td><td><span className={`status-pill ${user.status === 'active' ? 'active' : user.status === 'suspended' ? 'suspended' : 'revoked'}`}>{titleCase(user.status)}</span></td><td>{dateLabel(user.lastLoginAt)}</td><td>{user.id === me?.id ? <span className="muted-action">Current user</span> : user.status === 'revoked' && !isSuperAdmin ? <span className="muted-action">Super Admin only</span> : user.roles.includes('super_admin') && !isSuperAdmin ? <span className="muted-action">Super Admin only</span> : <><select className="table-action-select" aria-label={`Change status for ${user.fullName}`} value="" disabled={busy} onChange={(event) => { const nextStatus = event.target.value; if (nextStatus) { if (nextStatus === 'revoked' && !window.confirm(`Permanently revoke ${user.fullName}'s portal account? It can only be restored by a Super Admin.`)) return; if (user.status === 'revoked' && nextStatus === 'active' && !window.confirm(`Restore ${user.fullName}'s account? Their existing password will remain; they can use Forgot password if needed.`)) return; void runAction(() => api(`/admin/users/${user.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) }), `${user.fullName}'s access updated.`); } }}><option value="">Manage</option>{user.status === 'active' && <option value="suspended">Suspend access</option>}{user.status === 'suspended' && <option value="active">Reactivate access</option>}{user.status === 'revoked' && isSuperAdmin && <option value="active">Restore revoked account</option>}{isSeaspanAdmin && user.status !== 'revoked' && <option value="revoked">Permanently revoke</option>}</select></>}</td></tr>)}</tbody></table>{filteredUsers.length === 0 && <EmptyState title="No users found" text="No registered user matches this search."/>}</div><ClientPagination className="admin-pagination" page={currentUsersPage} pageSize={usersPageSize} total={filteredUsers.length} onPageChange={setUsersPage} onPageSizeChange={setUsersPageSize} /></div>
            <div className="admin-table-section"><div className="admin-panel-heading table-heading"><div><h2>Invitation history</h2><p>Invitations expire automatically after 48 hours.</p></div><span className="admin-result-count">{invitations.length} invitations</span></div><div className="table-wrap"><table className="admin-table"><thead><tr><th>INVITEE</th><th>ORGANISATION</th><th>ROLE</th><th>STATUS</th><th>EXPIRES</th><th>ACTION</th></tr></thead><tbody>{paginatedInvitations.map((invitation) => <tr key={invitation.id}><td><div className="table-user"><span className="table-avatar invite-avatar">✉</span><span><strong>{invitation.fullName}</strong><small>{invitation.email}</small></span></div></td><td>{invitation.organisationName}</td><td>{titleCase(invitation.role)}</td><td><span className={`status-pill ${invitation.status === 'pending' ? 'pending' : invitation.status === 'accepted' ? 'active' : 'suspended'}`}>{titleCase(invitation.status)}</span></td><td>{dateLabel(invitation.expiresAt)}</td><td>{invitation.status === 'pending' ? <button className="table-link-button" disabled={busy} onClick={() => { if (!window.confirm(`Revoke the invitation for ${invitation.email}?`)) return; void runAction(() => api(`/admin/invitations/${invitation.id}/revoke`, { method: 'POST' }), 'Invitation revoked.'); }}>Revoke</button> : <span className="muted-action">—</span>}</td></tr>)}</tbody></table>{invitations.length === 0 && <EmptyState title="No invitations yet" text="Invitations sent to partner users will appear here."/>}</div><ClientPagination className="admin-pagination" page={currentInvitationsPage} pageSize={invitationsPageSize} total={invitations.length} onPageChange={setInvitationsPage} onPageSizeChange={setInvitationsPageSize} /></div>
          </>}

          {tab === 'access' && isSeaspanAdmin && <>
            <div className="admin-section-heading"><div><div className="admin-eyebrow">PERIODIC ACCESS GOVERNANCE</div><h1>Access review</h1><p>Review active accounts, last login and inactivity. Accounts inactive for {accessReview?.inactivityThresholdDays || 90} days are automatically suspended; Super Admin accounts are excluded from automatic suspension.</p></div><button className="admin-secondary-button" disabled={accessReviewLoading || busy} onClick={() => void loadAccessReview()}>{accessReviewLoading ? 'Refreshing…' : 'Refresh review'}</button></div>
            {accessReview && <div className="admin-metric-grid"><Metric label="Accounts reviewed" value={accessReview.users.length} detail="Active, suspended and revoked" icon="users"/><Metric label="Active accounts" value={accessReview.users.filter((row) => row.status === 'active').length} detail="Currently enabled" icon="✓"/><Metric label="At or beyond threshold" value={accessReview.users.filter((row) => row.status === 'active' && !row.autoSuspendExempt && row.daysInactive >= accessReview.inactivityThresholdDays).length} detail="Eligible for automatic suspension" icon="◷"/></div>}
            <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Account review register</h2><p>{accessReview?.autoSuspendEnabled ? `Automatic suspension is enabled · ${accessReview?.inactivityThresholdDays || 90}-day threshold · daily sweep.` : 'Automatic inactivity suspension is disabled by configuration.'} Last review snapshot: {accessReview ? dateLabel(accessReview.asOf) : 'Not loaded'}.</p></div><span className={`status-pill ${accessReview?.autoSuspendEnabled ? 'active' : 'suspended'}`}>{accessReview?.autoSuspendEnabled ? 'Policy active' : 'Policy disabled'}</span></div>
              {accessReviewLoading && !accessReview ? <p className="muted-action">Loading access review…</p> : <div className="table-wrap"><table className="admin-table"><thead><tr><th>USER</th><th>ORGANISATION</th><th>ROLE</th><th>STATUS</th><th>LAST LOGIN</th><th>LAST ACTIVITY</th><th>INACTIVE</th><th>LOGIN VERIFICATION</th><th>ACTION</th></tr></thead><tbody>{paginatedAccessReviewUsers.map((user) => <tr key={user.id}><td><div className="table-user"><span className="table-avatar">{user.fullName.slice(0, 1).toUpperCase()}</span><span><strong>{user.fullName}</strong><small>{user.email}</small></span></div></td><td>{user.organisationName}</td><td>{user.roles.map(titleCase).join(', ') || 'No role'}</td><td><span className={`status-pill ${user.status === 'active' ? 'active' : user.status === 'suspended' ? 'suspended' : 'revoked'}`}>{titleCase(user.status)}</span></td><td>{user.lastLoginAt ? dateLabel(user.lastLoginAt) : 'Never logged in'}</td><td>{user.activityAt ? dateLabel(user.activityAt) : 'No recorded activity'}</td><td>{user.daysInactive} days{user.autoSuspendExempt ? ' · exempt' : user.status === 'active' && user.daysUntilAutoSuspend !== null ? ` · ${user.daysUntilAutoSuspend} days left` : ''}</td><td><span className="status-pill pending">Password + Email OTP</span></td><td>{user.id === me?.id || user.autoSuspendExempt && !isSuperAdmin ? <span className="muted-action">Manual review</span> : user.status === 'active' ? <button className="table-link-button" disabled={busy} onClick={() => { if (window.confirm(`Suspend ${user.fullName}'s access now? All active sessions will be revoked.`)) void runAction(() => api(`/admin/users/${user.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'suspended' }) }), `${user.fullName}'s access suspended.`); }}>Suspend</button> : user.status === 'suspended' ? <button className="table-link-button" disabled={busy} onClick={() => void runAction(() => api(`/admin/users/${user.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'active' }) }), `${user.fullName}'s access reactivated.`)}>Reactivate</button> : <span className="muted-action">Revoked</span>}</td></tr>)}</tbody></table>{accessReview && accessReview.users.length === 0 && <EmptyState title="No accounts to review" text="No users are currently registered."/>}</div>} {accessReview && <ClientPagination className="admin-pagination" page={currentAccessReviewPage} pageSize={accessReviewPageSize} total={accessReview.users.length} onPageChange={setAccessReviewPage} onPageSizeChange={setAccessReviewPageSize} />}
            </section>
          </>}

          {tab === 'fpd' && isSeaspanAdmin && <>
            <div className="admin-section-heading">
              <div><div className="admin-eyebrow">CONTROLLED PDF LIBRARY</div><h1>FPD Manual PDF access</h1><p>Upload PDF files only. The portal does not extract, convert, OCR or index manual text. Grant and revoke access by Manning Partner organisation.</p></div>
              <button className="admin-primary-button" onClick={() => setFpdUploadOpen((current) => !current)}>＋ Upload PDF manual</button>
            </div>
            {fpdUploadOpen && <section className="admin-panel">
              <div className="admin-panel-heading"><div><h2>Upload FPD Manual PDF</h2><p>The uploaded PDF is stored privately and created as a Draft. Assign partners before publishing.</p></div><button className="admin-secondary-button compact" type="button" onClick={() => setFpdUploadOpen(false)}>Close</button></div>
              <div className="fpd-admin-mode"><button type="button" className={fpdUploadMode === 'new' ? 'active' : ''} onClick={() => setFpdUploadMode('new')}>New manual</button><button type="button" className={fpdUploadMode === 'version' ? 'active' : ''} onClick={() => setFpdUploadMode('version')}>New version</button></div>
              <form onSubmit={submitFpdUpload} className="admin-form-grid fpd-admin-upload-form">
                {fpdUploadMode === 'new' ? <>
                  <Field label="Manual title *"><input required maxLength={220} value={fpdUploadTitle} onChange={(event) => setFpdUploadTitle(event.target.value)}/></Field>
                  <Field label="Description"><input maxLength={4000} value={fpdUploadDescription} onChange={(event) => setFpdUploadDescription(event.target.value)} placeholder="Optional description"/></Field>
                </> : <Field label="Existing manual *"><select required value={fpdTargetManualId} onChange={(event) => setFpdTargetManualId(event.target.value)}><option value="">Select an existing manual</option>{Array.from(new Map(fpdVersions.map((item) => [item.manualId, item.title])).entries()).map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></Field>}
                <Field label="Version label *"><input required maxLength={100} value={fpdVersionLabel} onChange={(event) => setFpdVersionLabel(event.target.value)} placeholder="e.g. 2026.1"/></Field>
                <Field label="PDF file *" hint="PDF only · 100 MB maximum (server limit may be lower) · no text extraction or OCR"><input required type="file" accept="application/pdf,.pdf" onChange={(event) => setFpdUploadFile(event.target.files?.[0] || null)}/></Field>
                {fpdUploadFile && <div className="form-hint fpd-upload-selected">Selected: <strong>{fpdUploadFile.name}</strong> · {(fpdUploadFile.size / 1024 / 1024).toFixed(2)} MB</div>}
                <div className="form-actions"><button className="admin-primary-button" type="submit" disabled={busy}>{busy ? 'Uploading PDF…' : 'Upload PDF as Draft'}</button><button className="admin-secondary-button" type="button" onClick={() => { setFpdUploadOpen(false); setFpdUploadFile(null); }}>Cancel</button></div>
              </form>
            </section>}
            <section className="admin-panel">
              <div className="admin-panel-heading"><div><h2>FPD PDF versions</h2><p>Partner access is enforced by the API on every PDF request. Revocation takes effect on the next request.</p></div><button className="admin-secondary-button" disabled={fpdLoading || busy} onClick={() => { setFpdLoading(true); void refreshFpdAdmin().catch((caught) => setError(caught instanceof Error ? caught.message : 'Unable to refresh PDF versions.')).finally(() => setFpdLoading(false)); }}>Refresh</button></div>
              {fpdLoading ? <p className="muted-action">Loading FPD PDF versions…</p> : fpdVersions.length ? <div className="table-wrap"><table className="admin-table fpd-admin-table"><thead><tr><th>MANUAL</th><th>VERSION</th><th>PDF FILE</th><th>STATUS</th><th>PAGES</th><th>PARTNER ACCESS</th><th>ACTIONS</th></tr></thead><tbody>
                {fpdVersions.map((version) => <tr key={version.id}>
                  <td><strong>{version.title}</strong><small>Created {dateLabel(version.createdAt)}</small></td>
                  <td>{version.versionLabel}<small>Version {version.versionNumber}</small></td>
                  <td><strong>{version.document.filename}</strong><small>{(version.document.size / 1024 / 1024).toFixed(2)} MB</small></td>
                  <td><span className={`status-pill ${version.status === 'published' ? 'active' : version.status === 'draft' ? 'pending' : 'suspended'}`}>{titleCase(version.status)}</span></td>
                  <td>{version.pageCount || '—'}</td>
                  <td>{version.assignedPartners?.length || 0} partner{version.assignedPartners?.length === 1 ? '' : 's'}</td>
                  <td><div className="fpd-admin-row-actions">
                    <button className="table-link-button" onClick={() => void openFpdAccess(version.id)} disabled={busy}>Manage access</button>
                    <button className="table-link-button" onClick={() => setFpdViewer({ versionId: version.id, title: `${version.title} · ${version.versionLabel}`, filename: version.document.filename })}>View PDF</button>
                    {['failed', 'processing'].includes(version.status) && <button className="table-link-button" disabled={busy} onClick={() => void fpdWorkflow(version, 'activate-pdf')}>Activate PDF</button>}
                    {version.status === 'draft' && <button className="table-link-button" disabled={busy || !version.assignedPartners?.length} onClick={() => void fpdWorkflow(version, 'publish')}>Publish</button>}
                    {version.status === 'published' && <button className="table-link-button danger" disabled={busy} onClick={() => void fpdWorkflow(version, 'archive')}>Archive</button>}
                    <button className="table-link-button danger" type="button" disabled={busy} onClick={() => void deleteFpdPdf(version)} aria-label={`Delete PDF ${version.title} ${version.versionLabel}`}>Delete PDF</button>
                  </div></td>
                </tr>)}
              </tbody></table></div> : <EmptyState title="No FPD PDFs uploaded" text="Upload the approved FPD Manual PDF to create a Draft version. No extraction or indexing is required."/>}
            </section>
            {selectedFpdVersion && <section className="admin-panel fpd-access-panel">
              <div className="admin-panel-heading"><div><div className="admin-eyebrow">PARTNER ACCESS CONTROL</div><h2>{selectedFpdVersion.title} · {selectedFpdVersion.versionLabel}</h2><p>Grant or revoke this PDF for each active Manning Partner. Access changes are audit-logged.</p></div><button className="admin-secondary-button compact" onClick={() => setSelectedFpdVersion(null)}>Close</button></div>
              <div className="fpd-access-summary"><span><strong>{selectedFpdVersion.assignedPartners.length}</strong> organisations granted access</span><span className={`status-pill ${selectedFpdVersion.status === 'published' ? 'active' : 'pending'}`}>{titleCase(selectedFpdVersion.status)}</span></div>
              {fpdPartners.length ? <div className="table-wrap"><table className="admin-table"><thead><tr><th>MANNING PARTNER ORGANISATION</th><th>ACCESS STATUS</th><th>ACTION</th></tr></thead><tbody>{fpdPartners.map((partner) => {
                const granted = selectedFpdVersion.assignedPartners.some((item) => item.id === partner.id || (item as any).organisationId === partner.id);
                return <tr key={partner.id}><td><strong>{partner.name}</strong></td><td><span className={`status-pill ${granted ? 'active' : 'suspended'}`}>{granted ? 'Granted' : 'Not assigned'}</span></td><td>{granted
                  ? <button className="table-link-button danger" disabled={busy} onClick={() => void changeFpdPartnerAccess(selectedFpdVersion, partner, false)}>Revoke access</button>
                  : <button className="table-link-button" disabled={busy || !['draft', 'published'].includes(selectedFpdVersion.status)} onClick={() => void changeFpdPartnerAccess(selectedFpdVersion, partner, true)}>Grant access</button>}</td></tr>;
              })}</tbody></table></div> : <EmptyState title="No active Manning Partners" text="Create or reactivate a Manning Partner organisation before granting PDF access."/>}
              <div className="api-help-list"><p><strong>Access rule:</strong> Partner organisations must have an active grant and the manual version must be Published before the PDF can be opened.</p><p><strong>Revoke:</strong> Removes the organisation's grant immediately. The CBA/FPD file remains stored and the revoke event is written to the audit log.</p></div>
            </section>}
          </>}

          {tab === 'email' && isSeaspanAdmin && <>
            <div className="admin-section-heading"><div><div className="admin-eyebrow">SYSTEM CONFIGURATION</div><h1>Email delivery</h1><p>Invitation links and login verification codes are sent using the server-side SMTP account.</p></div><button className="admin-secondary-button" disabled={emailStatusLoading || busy} onClick={() => void loadEmailStatus()}>Refresh status</button></div>
            <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Outbound mail configuration</h2><p>Credentials are read from the API server environment and are never displayed in the portal.</p></div><span className={`status-pill ${emailStatus?.configured ? 'active' : 'suspended'}`}>{emailStatusLoading ? 'Checking…' : emailStatus?.configured ? 'Configured' : 'Not configured'}</span></div>
              {emailStatus ? <div className="admin-form-grid"><Field label="Provider"><input readOnly value={emailStatus.provider}/></Field><Field label="SMTP host"><input readOnly value={emailStatus.host || 'Not configured'}/></Field><Field label="Port / TLS"><input readOnly value={`${emailStatus.port || '—'} / ${emailStatus.secure ? 'Implicit TLS' : 'STARTTLS'}`}/></Field><Field label="Sender"><input readOnly value={emailStatus.sender || 'Not configured'}/></Field><Field label="SMTP authentication"><input readOnly value={emailStatus.authenticationEnabled ? 'Enabled' : 'Disabled (e.g. local Mailpit)'}/></Field><Field label="SMTP mailbox"><input readOnly value={emailStatus.usernameConfigured ? 'Configured' : 'Not configured'}/></Field><Field label="SMTP password"><input readOnly value={emailStatus.passwordConfigured ? 'Saved on API server (hidden)' : 'Not configured'}/></Field><div className="form-hint" style={{ gridColumn: '1 / -1' }}>{emailStatus.note}</div><div className="form-actions"><button className="admin-primary-button" disabled={busy || emailStatusLoading || !emailStatus.configured} onClick={() => void sendTestEmail()}>Send test email to my account</button></div></div> : <p className="muted-action">{emailStatusLoading ? 'Loading configuration…' : 'Email configuration has not been checked yet.'}</p>}
            </section>
            <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Where to configure credentials</h2><p>Set these values on the API host in the root .env file or your hosting provider's secret manager.</p></div></div><div className="api-help-list"><p><strong>SMTP_USER</strong> — full sender mailbox address</p><p><strong>SMTP_PASS</strong> — app password or SMTP credential, never the normal account password unless the organisation explicitly supports it</p><p><strong>MAIL_FROM</strong> — verified sender address and display name</p><p>After changing secrets, restart the API and use the test button above before sending partner invitations.</p></div></section>
          </>}

          {tab === 'audit' && <>
            <div className="admin-section-heading"><div><div className="admin-eyebrow">SECURITY & ACCOUNTABILITY</div><h1>Audit log</h1><p>Review recent administrative activity within your permitted organisation scope.</p></div></div>
            <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Activity history</h2><p>Most recent 100 events</p></div><span className="secure-mini">⌑ Audit records</span></div><div className="audit-full-list"><AuditList items={paginatedAuditLogs}/></div>{auditLogs.length > 0 && <ClientPagination className="audit-pagination" page={currentAuditPage} pageSize={auditPageSize} total={auditLogs.length} onPageChange={setAuditPage} onPageSizeChange={setAuditPageSize} />}{auditLogs.length === 0 && <EmptyState title="No activity recorded" text="Portal events will be displayed here as users and administrators work in the system."/>}</section>
          </>}
        </div>
        <footer className="admin-footer"><span>SEASPAN MANNING PARTNER PORTAL</span><span>Confidential · Administrative access</span></footer>
      </section>
      {fpdViewer && me && <SeaspanPdfViewer documentUrl={`/fpd/manuals/versions/${fpdViewer.versionId}/document`} title={fpdViewer.title} filename={fpdViewer.filename} user={me} onClose={() => setFpdViewer(null)} />}
    </main>
  );
}

function Metric({ label, value, detail, icon }: { label: string; value: string | number; detail: string; icon: string }) {
  return <article className="admin-metric"><div className="metric-icon"><LineIcon name={icon} size={19}/></div><div className="metric-value">{value}</div><div className="metric-label">{label}</div><div className="metric-detail">{detail}</div></article>;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="admin-field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

function AuditList({ items }: { items: AuditEntry[] }) {
  if (!items.length) return <EmptyState title="No recent activity" text="There are no recorded events to display yet."/>;
  return <div className="audit-list">{items.map((item) => <div className="audit-row" key={item.id}><span className="audit-symbol"><LineIcon name={item.action.includes('invitation') ? 'mail' : item.action.includes('user') ? 'user' : item.action.includes('organisation') ? 'building' : item.action.includes('cba') ? 'file' : 'clock'}/></span><div className="audit-copy"><strong>{titleCase(item.action.replace(/^admin\./, '').replace(/^auth\./, ''))}</strong><span>{item.actorName || 'System'}{item.organisationName ? ` · ${item.organisationName}` : ''}</span><small>{item.actorEmail || 'System event'}</small></div><time>{dateLabel(item.createdAt)}</time></div>)}</div>;
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="admin-empty"><span><LineIcon name="search" size={20}/></span><strong>{title}</strong><p>{text}</p></div>;
}
