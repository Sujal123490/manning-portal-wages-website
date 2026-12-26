'use client';

import { ChangeEvent, FormEvent, Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import SeaspanPdfViewer from '@/components/SeaspanPdfViewer';
import ClientPagination from '@/components/ClientPagination';
import WorkspaceSidebar from '@/components/WorkspaceSidebar';
import LineIcon from '@/components/LineIcon';
import SeaspanLogo from '@/components/SeaspanLogo';

import { announceApiSuccess, announceSuccessMessage } from '@/lib/success-toast';
import { hasWagePdfAdminRole } from '@/lib/wage-pdf-permissions';
import AdminOnlyWagePdfAction from '@/components/AdminOnlyWagePdfAction';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
type Me = { id: string; email: string; fullName: string; organisation: string; roles: string[]; sessionId: string };
type Partner = { id: string; organisationId?: string; name: string };
type Rank = { id: string; code: string; name: string; sortOrder: number; isActive: boolean };
type CatalogValue = { id: string; label: string; normalizedKey: string; sortOrder: number; isActive: boolean };
type WageCatalogs = { nationalities: CatalogValue[]; levels: CatalogValue[]; experiences: CatalogValue[] };
type WageBreakdownItem = { name: string; amount: number | string };
type WageMetadata = { nationality?: string | null; level?: string | null; experience?: string | null; period?: string | null; experienceSourceBlank?: boolean; cbaBaseTotal?: string | number; variableComponent?: string | number; componentBreakdown?: WageBreakdownItem[]; sourceMappingAvailable?: boolean; sourceComponentValuesAvailable?: boolean; sourceWorkbook?: string; sourceSha256?: string; sourceDateNote?: string; source?: Record<string, unknown> };
type Component = { sourceRow?: number; id?: string; rankId: string; rankCode?: string; rankName?: string; nationalityId?: string | null; levelId?: string | null; experienceBandId?: string | null; componentCode: string; componentName: string; amount: string; baseTotal?: string | number | null; unit?: string | null; sortOrder?: number; metadata?: WageMetadata | null };
type ImportPreview = { filename: string; totalRows: number; validCount: number; errorCount: number; rows: Component[]; errors: Array<{ row: number; message: string }> };
type WorkbookImportPreview = { nationalities: string[]; rankLevelCount: number; cbas: Array<{ title: string; partnerRows: number; rankLevelCount: number; componentRows: number; warnings: string[] }>; warnings: string[]; rules: string[] };
type WorkbookImportMeta = { title: string; effectiveFrom: string; effectiveTo: string; currency: string };
type PartnerVisibilityStatus = {
  internal: boolean;
  reason?: 'visible' | 'not_assigned' | 'not_published' | 'archived';
  message?: string;
  organisation?: { id: string; name: string };
  summary?: { assignedVersions: number; visibleVersions: number; awaitingPublication: number; archivedVersions: number };
  assignedVersions?: Array<{ id: string; title: string; versionNumber: number; status: string; effectiveFrom: string }>;
};
type WageVersion = {
  id: string; cbaId: string; title: string; agreementReference?: string | null; notes?: string | null; versionNumber: number;
  effectiveFrom: string; effectiveTo?: string | null; currency: string; status: string; reviewNotes?: string | null;
  createdBy?: string; submittedBy?: string | null; lastEditedBy?: string | null; approvedBy?: string | null; approvedAt?: string | null; publishedAt?: string | null;
  document?: { id: string; filename: string; size: number } | null;
  components?: Component[]; baseTotals?: Array<{ id: string; rankId: string; rankName: string; rankLevelId: string; levelLabel: string; nationalityId: string; nationality: string; baseTotal: string | number; currency: string; isDefaultZero?: boolean }>; canViewSourceDocument?: boolean; assignedPartners: Array<{ id: string; organisationId?: string; name: string; nationalityIds?: string[] | null }>;
};
type MasterForm = { title: string; agreementReference: string; notes: string; effectiveFrom: string; effectiveTo: string; currency: string };
type ComponentForm = { rankId: string; nationalityId: string; levelId: string; experienceBandId: string; amount: string; unit: string };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && init?.body instanceof FormData;
  const response = await fetch(`${API}${path}`, {
    ...init,
    credentials: 'include',
    cache: 'no-store',
    headers: { ...(isForm ? {} : { 'Content-Type': 'application/json' }), ...(init?.headers || {}) },
  });
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  if (!response.ok) {
    if (response.status === 413) {
      throw new Error('The wage data is larger than the API request limit. The wage-save endpoint accepts up to 10 MB; reduce the number of rows or source details in this save, then retry. Your unsaved changes are still in this editor.');
    }
    const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    throw new Error(message || `Request failed (${response.status}).`);
  }
  announceApiSuccess(path, init?.method || 'GET');
  return body as T;
}

function dateLabel(value?: string | null) {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}
function money(value: string, currency: string) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return `${value} ${currency}`;
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: 2 }).format(parsed); }
  catch { return `${currency} ${parsed.toFixed(2)}`; }
}
function human(value: string) { return value.replace(/_/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase()); }
function catalogKey(kind: 'nationality' | 'level' | 'experience', raw?: string | null) {
  const value = (raw || '').trim().replace(/\s+/g, ' ');
  if (!value) return '';
  if (kind === 'nationality') {
    const lower = value.toLocaleLowerCase();
    if (['india', 'indian'].includes(lower)) return 'indian';
    if (['philippines', 'filipino'].includes(lower)) return 'filipino';
    if (['bangladesh', 'bangladeshi'].includes(lower)) return 'bangladeshi';
    if (['indonesia', 'indonesian'].includes(lower)) return 'indonesian';
    return value.toLocaleLowerCase();
  }
  if (kind === 'level') {
    const match = value.match(/^(?:level|lvl)\s*(\d+)$/i);
    return match ? `lvl ${match[1]}` : value.toLocaleLowerCase();
  }
  return value.toLocaleLowerCase();
}
function bytes(value: number) { return value < 1024 * 1024 ? `${Math.max(1, Math.round(value / 1024))} KB` : `${(value / (1024 * 1024)).toFixed(1)} MB`; }

export default function CbaWorkspace({ initialVersionId }: { initialVersionId?: string }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [rows, setRows] = useState<WageVersion[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [ranks, setRanks] = useState<Rank[]>([]);
  const [catalogs, setCatalogs] = useState<WageCatalogs>({ nationalities: [], levels: [], experiences: [] });
  const [selected, setSelected] = useState<WageVersion | null>(null);
  const [loading, setLoading] = useState(true);
  const [redirecting, setRedirecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [registerPage, setRegisterPage] = useState(1);
  const [registerPageSize, setRegisterPageSize] = useState(10);
  const [componentPage, setComponentPage] = useState(1);
  const [componentPageSize, setComponentPageSize] = useState(10);
  const [rankSearch, setRankSearch] = useState('');
  const [rankSearchDraft, setRankSearchDraft] = useState('');
  const [componentLevelFilter, setComponentLevelFilter] = useState('all');
  const [componentExperienceFilter, setComponentExperienceFilter] = useState('all');
  const [selectedNationalityIds, setSelectedNationalityIds] = useState<string[]>([]);
  const [adminWageView, setAdminWageView] = useState<'compare' | 'rows'>('compare');
  const [matrixPage, setMatrixPage] = useState(1);
  const [matrixPageSize, setMatrixPageSize] = useState(25);
  const [showCreate, setShowCreate] = useState(false);
  const [showWorkbookImport, setShowWorkbookImport] = useState(false);
  const [workbookImportFile, setWorkbookImportFile] = useState<File | null>(null);
  const [workbookImportPreview, setWorkbookImportPreview] = useState<WorkbookImportPreview | null>(null);
  const [workbookImportMeta, setWorkbookImportMeta] = useState<WorkbookImportMeta[]>([]);
  const [showRank, setShowRank] = useState(false);
  const [masterForm, setMasterForm] = useState<MasterForm>({ title: '', agreementReference: '', notes: '', effectiveFrom: new Date().toISOString().slice(0, 10), effectiveTo: '', currency: 'USD' });
  const [rankForm, setRankForm] = useState({ code: '', name: '', sortOrder: '0' });
  const [componentForm, setComponentForm] = useState<ComponentForm>({ rankId: '', nationalityId: '', levelId: '', experienceBandId: '', amount: '', unit: 'monthly' });
  const [catalogDraft, setCatalogDraft] = useState({ nationality: '', level: '', experience: '' });
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [editingRowIndex, setEditingRowIndex] = useState<number | null>(null);
  const [editingRowDraft, setEditingRowDraft] = useState<Component | null>(null);
  const [expandedComponentIndex, setExpandedComponentIndex] = useState<number | null>(null);
  const [partnerNationality, setPartnerNationality] = useState('');
  const [components, setComponents] = useState<Component[]>([]);
  const [componentsDirty, setComponentsDirty] = useState(false);
  const [visibilityStatus, setVisibilityStatus] = useState<PartnerVisibilityStatus | null>(null);

  useEffect(() => {
    if (!componentsDirty) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [componentsDirty]);

  const confirmDiscardForNavigation = (event: { preventDefault: () => void }) => {
    if (componentsDirty && !window.confirm('You have unsaved wage component rows. Leave this page and discard them?')) {
      event.preventDefault();
    }
  };
  const [partnerSelection, setPartnerSelection] = useState<string[]>([]);
  const [partnerScopeDraft, setPartnerScopeDraft] = useState<Record<string, string[] | null>>({});
  const [editForm, setEditForm] = useState({ effectiveFrom: '', effectiveTo: '', currency: '', reviewNotes: '' });
  const [reviewNotes, setReviewNotes] = useState('');
  const [showNewVersion, setShowNewVersion] = useState(false);
  const [showReopenEditor, setShowReopenEditor] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [newVersionForm, setNewVersionForm] = useState({ effectiveFrom: new Date().toISOString().slice(0, 10), effectiveTo: '', currency: 'USD', clonePreviousRows: true });
  const [rankEditId, setRankEditId] = useState('');
  const [rankEdit, setRankEdit] = useState({ code: '', name: '', sortOrder: '0' });
  const [pdfPreview, setPdfPreview] = useState(false);

  const roles = me?.roles || [];
  const isInternal = roles.some((role) => ['super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver'].includes(role));
  const isWagePdfAdmin = hasWagePdfAdminRole(roles);
  const canEdit = roles.some((role) => ['super_admin', 'seaspan_admin', 'wage_scale_editor'].includes(role));
  const canApprove = roles.some((role) => ['super_admin', 'seaspan_admin', 'wage_scale_approver'].includes(role));
  const isAdminApprover = isWagePdfAdmin;
  const selectedMakerFields = me && selected ? [selected.createdBy, selected.submittedBy, selected.lastEditedBy].filter(Boolean) : [];
  const currentUserIsMaker = Boolean(me && selectedMakerFields.includes(me.id));
  const needsAdminMakerCheckerOverride = currentUserIsMaker && isAdminApprover;
  const makerCheckerBlocksCurrentUser = currentUserIsMaker && !isAdminApprover;
  const canPublish = roles.some((role) => ['super_admin', 'seaspan_admin'].includes(role));
  const canEditComponents = Boolean(selected && canEdit && selected.status === 'draft');
  const canReopenExistingVersion = Boolean(selected && isAdminApprover && ['in_review', 'approved', 'published'].includes(selected.status));

  const refresh = useCallback(async () => {
    const [list, partnerRows, rankRows, wageCatalogs] = await Promise.all([
      api<WageVersion[]>('/cba'), api<Array<Partner | { id?: string; organisationId?: string; name: string }>>('/cba/partners'), api<Rank[]>('/cba/ranks'), api<WageCatalogs>('/cba/wage-catalogs'),
    ]);
    setRows(list);
    // Diagnostics are supplemental; a diagnostics failure must never prevent
    // the CBA register itself from loading.
    try { setVisibilityStatus(await api<PartnerVisibilityStatus>('/cba/visibility-status')); }
    catch { setVisibilityStatus(null); }
    const normalisedPartners = partnerRows.map((partner) => {
      const id = String(partner.organisationId || partner.id || '').trim().toLowerCase();
      return { id, organisationId: id, name: partner.name };
    }).filter((partner) => partner.id.length > 0);
    setPartners(normalisedPartners);
    setRanks(rankRows);
    setCatalogs(wageCatalogs);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const current = await api<Me>('/auth/me');
        const allowedRoles = ['super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver', 'partner_admin', 'partner_user'];
        if (!current.roles.some((role) => allowedRoles.includes(role))) {
          router.replace('/dashboard'); return;
        }
        const hasInternalAccess = current.roles.some((role) => ['super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver'].includes(role));
        if (!hasInternalAccess) {
          if (active) setRedirecting(true);
          router.replace('/wage-scale?tab=wage-scale');
          return;
        }
        if (active) setMe(current);
        await refresh();
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : 'Unable to load the CBA register.';
        if (message.toLowerCase().includes('sign in') || message.toLowerCase().includes('session')) router.replace('/');
        else if (active) setError(message);
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [refresh, router]);

  useEffect(() => {
    if (!initialVersionId || loading || !me || selected?.id === initialVersionId) return;
    void openVersion(initialVersionId, true);
  }, [initialVersionId, loading, me, selected?.id]);

  const filteredRows = useMemo(() => rows.filter((row) => {
    const term = search.trim().toLowerCase();
    const matchesText = !term || `${row.title} ${row.agreementReference || ''} ${row.currency} ${row.assignedPartners.map((partner) => partner.name).join(' ')}`.toLowerCase().includes(term);
    return matchesText && (statusFilter === 'all' || row.status === statusFilter);
  }), [rows, search, statusFilter]);
  const registerPageCount = Math.max(1, Math.ceil(filteredRows.length / registerPageSize));
  const currentRegisterPage = Math.min(registerPage, registerPageCount);
  const paginatedRows = useMemo(() => {
    const start = (currentRegisterPage - 1) * registerPageSize;
    return filteredRows.slice(start, start + registerPageSize);
  }, [filteredRows, currentRegisterPage, registerPageSize]);
  const partnerNationalities = useMemo(() => {
    const labels = new Map<string, string>();
    for (const component of selected?.components || []) {
      const label = component.metadata?.nationality?.trim();
      if (label && !labels.has(label.toLocaleLowerCase())) labels.set(label.toLocaleLowerCase(), label);
    }
    for (const base of selected?.baseTotals || []) {
      const label = String(base.nationality || '').trim();
      if (label && !labels.has(label.toLocaleLowerCase())) labels.set(label.toLocaleLowerCase(), label);
    }
    return labels.size ? Array.from(labels.values()) : ['All nationalities'];
  }, [selected]);
  const activePartnerNationality = partnerNationalities.includes(partnerNationality) ? partnerNationality : partnerNationalities[0];
  const partnerDisplayBaseTotals = useMemo(() => {
    const items = selected?.baseTotals || [];
    if (!activePartnerNationality || activePartnerNationality === 'All nationalities') return items;
    return items.filter((item) => String(item.nationality || '').trim().toLocaleLowerCase() === activePartnerNationality.toLocaleLowerCase());
  }, [selected, activePartnerNationality]);
  const partnerDisplayComponents = useMemo(() => {
    const items = selected?.components || [];
    if (!activePartnerNationality || activePartnerNationality === 'All nationalities') return items;
    return items.filter((component) => component.metadata?.nationality?.trim().toLocaleLowerCase() === activePartnerNationality.toLocaleLowerCase());
  }, [selected, activePartnerNationality]);
  const nationalitiesInVersion = useMemo(() => {
    const values = new Map<string, string>();
    for (const component of components) {
      const label = component.metadata?.nationality?.trim() || catalogs.nationalities.find((item) => item.id === component.nationalityId)?.label || '';
      const id = component.nationalityId || catalogs.nationalities.find((item) => item.normalizedKey === catalogKey('nationality', label))?.id || '';
      if (id && label && !values.has(id)) values.set(id, label);
    }
    return Array.from(values.entries()).map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [components, catalogs.nationalities]);
  const selectedNationalities = useMemo(() => nationalitiesInVersion.filter((item) => selectedNationalityIds.includes(item.id)), [nationalitiesInVersion, selectedNationalityIds]);
  const filteredComponentRows = useMemo(() => {
    const term = rankSearch.trim().toLocaleLowerCase();
    return components.map((component, index) => ({ component, index })).filter(({ component }) => {
      const rank = ranks.find((item) => item.id === component.rankId);
      const rankName = component.rankName || rank?.name || '';
      const rankCode = component.rankCode || rank?.code || '';
      const nationalityId = component.nationalityId || catalogs.nationalities.find((item) => item.normalizedKey === catalogKey('nationality', component.metadata?.nationality))?.id || '';
      const matchesRank = !term || `${rankName} ${rankCode}`.toLocaleLowerCase().includes(term);
      const rowLevel = component.metadata?.level?.trim() || catalogs.levels.find((item) => item.id === component.levelId)?.label || '';
      const rowExperience = component.metadata?.experience?.trim() || catalogs.experiences.find((item) => item.id === component.experienceBandId)?.label || '';
      const matchesLevel = componentLevelFilter === 'all' || rowLevel === componentLevelFilter;
      const matchesExperience = componentExperienceFilter === 'all' || rowExperience === componentExperienceFilter;
      const matchesNationality = selectedNationalityIds.length === 0 || selectedNationalityIds.includes(nationalityId);
      return matchesRank && matchesLevel && matchesExperience && matchesNationality;
    });
  }, [components, ranks, catalogs.nationalities, catalogs.levels, catalogs.experiences, rankSearch, componentLevelFilter, componentExperienceFilter, selectedNationalityIds]);
  const wageMatrixRows = useMemo(() => {
    const grouped = new Map<string, { key: string; rankId: string; rankName: string; rankCode: string; rankOrder: number; level: string; experience: string; values: Record<string, Component> }>();
    for (const { component } of filteredComponentRows) {
      const nationalityId = component.nationalityId || catalogs.nationalities.find((item) => item.normalizedKey === catalogKey('nationality', component.metadata?.nationality))?.id || '';
      if (!nationalityId) continue;
      const level = component.metadata?.level?.trim() || catalogs.levels.find((item) => item.id === component.levelId)?.label || '—';
      const experience = component.metadata?.experience?.trim() || catalogs.experiences.find((item) => item.id === component.experienceBandId)?.label || '—';
      const key = [component.rankId, component.levelId || level.toLowerCase(), component.experienceBandId || experience.toLowerCase()].join('|');
      let row = grouped.get(key);
      if (!row) {
        const rank = ranks.find((item) => item.id === component.rankId);
        row = { key, rankId: component.rankId, rankName: component.rankName || rank?.name || '—', rankCode: component.rankCode || rank?.code || '', rankOrder: rank?.sortOrder ?? 9999, level, experience, values: {} };
        grouped.set(key, row);
      }
      row.values[nationalityId] = component;
    }
    return Array.from(grouped.values()).sort((a, b) => a.rankOrder - b.rankOrder || a.rankName.localeCompare(b.rankName) || a.level.localeCompare(b.level) || a.experience.localeCompare(b.experience));
  }, [filteredComponentRows, ranks, catalogs.nationalities, catalogs.levels, catalogs.experiences]);
  const componentFilterOptions = useMemo(() => {
    const collect = (field: 'level' | 'experience') => Array.from(new Set(
      components.map((component) => component.metadata?.[field]?.trim() || (field === 'level'
        ? catalogs.levels.find((item) => item.id === component.levelId)?.label
        : catalogs.experiences.find((item) => item.id === component.experienceBandId)?.label) || '').filter((value): value is string => value.length > 0),
    )).sort((a, b) => a.localeCompare(b));
    return { levels: collect('level'), experiences: collect('experience') };
  }, [components, catalogs.levels, catalogs.experiences]);
  const wageComponentLibrary = useMemo(() => {
    const names = new Set<string>();
    for (const component of components) {
      for (const item of component.metadata?.componentBreakdown || []) {
        const name = item.name?.trim();
        if (name) names.add(name);
      }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [components]);
  const componentPageCount = Math.max(1, Math.ceil(filteredComponentRows.length / componentPageSize));
  const currentComponentPage = Math.min(componentPage, componentPageCount);
  const paginatedComponents = useMemo(() => {
    const start = (currentComponentPage - 1) * componentPageSize;
    return filteredComponentRows.slice(start, start + componentPageSize);
  }, [filteredComponentRows, currentComponentPage, componentPageSize]);
  const componentPageNumbers = Array.from(
    { length: Math.min(5, componentPageCount) },
    (_, index) => Math.max(1, Math.min(currentComponentPage - 2, componentPageCount - 4)) + index,
  );
  const matrixPageCount = Math.max(1, Math.ceil(wageMatrixRows.length / matrixPageSize));
  const currentMatrixPage = Math.min(matrixPage, matrixPageCount);
  const paginatedMatrixRows = wageMatrixRows.slice((currentMatrixPage - 1) * matrixPageSize, currentMatrixPage * matrixPageSize);
  const matrixPageNumbers = Array.from({ length: Math.min(5, matrixPageCount) }, (_, index) => Math.max(1, Math.min(currentMatrixPage - 2, matrixPageCount - 4)) + index);

  async function runAction(action: () => Promise<unknown>, message: string) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); await refresh(); setNotice(message); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'The operation could not be completed.'); }
    finally { setBusy(false); }
  }

  async function openVersion(id: string, force = false) {
    if (!force && componentsDirty) {
      const discard = window.confirm('You have unsaved wage component rows. Discard them and open another version?');
      if (!discard) return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const detail = await api<WageVersion>(`/cba/${id}`);
      setSelected(detail);
      window.scrollTo({ top: 0, behavior: 'auto' });
      const hydratedComponents = (detail.components || []).map((component) => ({
        ...component,
        nationalityId: component.nationalityId || catalogs.nationalities.find((value) => value.normalizedKey === catalogKey('nationality', component.metadata?.nationality))?.id || null,
        levelId: component.levelId || catalogs.levels.find((value) => value.normalizedKey === catalogKey('level', component.metadata?.level))?.id || null,
        experienceBandId: component.experienceBandId || catalogs.experiences.find((value) => value.normalizedKey === catalogKey('experience', component.metadata?.experience))?.id || null,
      }));
      setComponents(hydratedComponents);
      setComponentPage(1);
      setRankSearch('');
      setRankSearchDraft('');
      setComponentLevelFilter('all');
      setComponentExperienceFilter('all');
      setSelectedNationalityIds([...new Set(hydratedComponents.map((component) => component.nationalityId || catalogs.nationalities.find((value) => value.normalizedKey === catalogKey('nationality', component.metadata?.nationality))?.id || '').filter(Boolean))]);
      setMatrixPage(1);
      setAdminWageView('compare');
      setShowReopenEditor(false);
      setReopenReason('');
      setPartnerNationality(hydratedComponents.find((component) => component.metadata?.nationality?.trim())?.metadata?.nationality?.trim() || '');
      setComponentsDirty(false);
      setImportPreview(null);
      setEditingRowIndex(null);
      setEditingRowDraft(null);
      const versionNationalityIds = [...new Set(hydratedComponents.map((component) => component.nationalityId || '').filter(Boolean))];
      setPartnerSelection(detail.assignedPartners.map((partner) => String(partner.organisationId || partner.id).trim().toLowerCase()));
      setPartnerScopeDraft(Object.fromEntries(detail.assignedPartners.map((partner) => {
        const organisationId = String(partner.organisationId || partner.id).trim().toLowerCase();
        const ids = Array.isArray(partner.nationalityIds) ? [...new Set(partner.nationalityIds.map((id) => String(id).toLowerCase()))] : null;
        const meansAll = ids === null || (versionNationalityIds.length > 0 && versionNationalityIds.every((id) => ids.includes(id)));
        return [organisationId, meansAll ? null : ids];
      })));
      setEditForm({ effectiveFrom: detail.effectiveFrom.slice(0, 10), effectiveTo: detail.effectiveTo?.slice(0, 10) || '', currency: detail.currency, reviewNotes: detail.reviewNotes || '' });
      setComponentForm((current) => ({ ...current, rankId: ranks.find((rank) => rank.isActive)?.id || current.rankId, nationalityId: catalogs.nationalities[0]?.id || '', levelId: catalogs.levels[0]?.id || '', experienceBandId: catalogs.experiences[0]?.id || '' }));
      setPdfPreview(false);
      setReviewNotes(detail.reviewNotes || '');
      setNewVersionForm({ effectiveFrom: detail.effectiveFrom.slice(0, 10), effectiveTo: '', currency: detail.currency, clonePreviousRows: true });
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to open the wage-scale version.'); }
    finally { setBusy(false); }
  }

  function navigateToVersion(id: string) {
    if (componentsDirty && !window.confirm('You have unsaved wage component rows. Discard them and open another version?')) return;
    router.push(`/cba/${id}`);
  }

  async function previewWorkbookImport() {
    if (!workbookImportFile) { setError('Choose the complete CBA Excel workbook first.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const form = new FormData();
      form.append('file', workbookImportFile);
      const preview = await api<WorkbookImportPreview>('/cba/import/preview', { method: 'POST', body: form });
      setWorkbookImportPreview(preview);
      setWorkbookImportMeta(preview.cbas.map((cba) => ({ title: cba.title, effectiveFrom: '', effectiveTo: '', currency: 'USD' })));
      setNotice(`Workbook analysed: ${preview.cbas.length} CBA agreements and ${preview.cbas.reduce((sum, cba) => sum + cba.partnerRows, 0).toLocaleString()} applicable wage rows detected.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to analyse the Excel workbook.');
    } finally { setBusy(false); }
  }

  async function commitWorkbookImport() {
    if (!workbookImportFile || !workbookImportPreview) return;
    if (workbookImportMeta.some((item) => !item.effectiveFrom || !/^\d{4}-\d{2}-\d{2}$/.test(item.effectiveFrom) || (item.effectiveTo && (!/^\d{4}-\d{2}-\d{2}$/.test(item.effectiveTo) || item.effectiveTo < item.effectiveFrom)) || !/^[A-Z]{3}$/.test(item.currency.toUpperCase()))) {
      setError('Set a valid effective-from date, optional later expiry date and three-letter currency for every CBA.');
      return;
    }
    if (!window.confirm(`Import ${workbookImportPreview.cbas.length} detected CBA agreements as new Draft versions? Existing published versions remain unchanged.`)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const form = new FormData();
      form.append('file', workbookImportFile);
      form.append('metadata', JSON.stringify(workbookImportMeta.map((item) => ({
        ...item, currency: item.currency.toUpperCase(), effectiveTo: item.effectiveTo || undefined,
      }))));
      const result = await api<{ imported: Array<{ title: string; versionId: string; versionNumber: number; rowCount: number }>; message: string }>('/cba/import/commit', { method: 'POST', body: form });
      await refresh();
      setShowWorkbookImport(false);
      setWorkbookImportFile(null);
      setWorkbookImportPreview(null);
      setWorkbookImportMeta([]);
      setNotice(result.message);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to import the CBA workbook.');
    } finally { setBusy(false); }
  }

  async function createMaster(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const created = await api<{ master: { id: string }; version: { id: string } }>('/cba/masters', { method: 'POST', body: JSON.stringify({ title: masterForm.title, agreementReference: masterForm.agreementReference, notes: masterForm.notes, effectiveFrom: masterForm.effectiveFrom, effectiveTo: masterForm.effectiveTo || undefined, currency: masterForm.currency }) });
      await refresh();
      setShowCreate(false);
      setMasterForm({ title: '', agreementReference: '', notes: '', effectiveFrom: new Date().toISOString().slice(0, 10), effectiveTo: '', currency: 'USD' });
      announceSuccessMessage('New CBA draft created successfully. Add wage rows, attach the source PDF and save your draft.');
      router.push(`/cba/${created.version.id}`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to create the CBA record.'); }
    finally { setBusy(false); }
  }

  async function saveVersion() {
    if (!selected) return;
    if (componentsDirty) { setError('Save your unsaved wage component rows before saving version details.'); return; }
    await runAction(async () => {
      await api(`/cba/versions/${selected.id}`, { method: 'PATCH', body: JSON.stringify({ effectiveFrom: editForm.effectiveFrom, effectiveTo: editForm.effectiveTo || null, currency: editForm.currency, reviewNotes: editForm.reviewNotes }) });
      await openVersion(selected.id, true);
    }, 'Wage-scale version details saved.');
  }

  function addComponent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!componentForm.rankId || !componentForm.nationalityId || !componentForm.levelId || !componentForm.experienceBandId || !componentForm.amount) return;
    if (components.length >= 3000) { setError('A wage-scale version can contain at most 3,000 rows.'); return; }
    if (!/^\d{1,12}(\.\d{1,2})?$/.test(componentForm.amount)) { setError('Enter a valid wage amount with up to two decimal places.'); return; }
    const rank = ranks.find((item) => item.id === componentForm.rankId);
    const nationality = catalogs.nationalities.find((item) => item.id === componentForm.nationalityId);
    const level = catalogs.levels.find((item) => item.id === componentForm.levelId);
    const experience = catalogs.experiences.find((item) => item.id === componentForm.experienceBandId);
    if (!rank || !nationality || !level || !experience) { setError('Choose rank, nationality, level and experience from the controlled lists.'); return; }
    const duplicate = components.some((component) => component.rankId === rank.id && (component.nationalityId || catalogs.nationalities.find((item) => item.normalizedKey === catalogKey('nationality', component.metadata?.nationality))?.id) === nationality.id && (component.levelId || catalogs.levels.find((item) => item.normalizedKey === catalogKey('level', component.metadata?.level))?.id) === level.id && (component.experienceBandId || catalogs.experiences.find((item) => item.normalizedKey === catalogKey('experience', component.metadata?.experience))?.id) === experience.id);
    if (duplicate) { setError('This rank, nationality, level and experience combination already exists. Edit the existing row instead.'); return; }
    setComponents((current) => [...current, {
      rankId: componentForm.rankId, rankCode: rank.code, rankName: rank.name,
      nationalityId: nationality.id, levelId: level.id, experienceBandId: experience.id,
      componentCode: 'TOTAL_WAGES', componentName: 'Total wages', amount: componentForm.amount, unit: componentForm.unit, sortOrder: current.length,
      metadata: { nationality: nationality.label, level: level.label, experience: experience.label, cbaBaseTotal: componentForm.amount, variableComponent: '0.00', componentBreakdown: [] },
    }]);
    setSelectedNationalityIds((current) => current.includes(nationality.id) ? current : [...current, nationality.id]);
    setComponentsDirty(true);
    setMatrixPage(1);
    setComponentPage(Math.max(1, Math.ceil((components.length + 1) / componentPageSize)));
    announceSuccessMessage('Wage row added to the draft. Save Draft to persist it.');
    setComponentForm((current) => ({ ...current, amount: '' }));
  }

  function beginEditRow(index: number, component: Component) {
    setEditingRowIndex(index);
    setEditingRowDraft({ ...component });
  }

  function saveEditedRow() {
    if (editingRowIndex === null || !editingRowDraft) return;
    const rank = ranks.find((item) => item.id === editingRowDraft.rankId);
    const nationality = catalogs.nationalities.find((item) => item.id === editingRowDraft.nationalityId);
    const level = catalogs.levels.find((item) => item.id === editingRowDraft.levelId);
    const experience = catalogs.experiences.find((item) => item.id === editingRowDraft.experienceBandId);
    if (!rank || !nationality || !level || !experience || !/^\d{1,12}(\.\d{1,2})?$/.test(editingRowDraft.amount)) {
      setError('Complete all controlled wage-row values and enter a valid amount.'); return;
    }
    const duplicate = components.some((component, index) => index !== editingRowIndex && component.rankId === rank.id && component.nationalityId === nationality.id && component.levelId === level.id && component.experienceBandId === experience.id);
    if (duplicate) { setError('Another row already uses this rank, nationality, level and experience combination.'); return; }
    const experienceIsSourceBlank = experience.label === 'Not specified (source blank)';
    const editedMetadata = { ...(editingRowDraft.metadata || {}), nationality: nationality.label, level: level.label, experience: experienceIsSourceBlank ? null : experience.label, experienceSourceBlank: experienceIsSourceBlank };
    // Keep the workbook arithmetic consistent when an admin edits the displayed total directly.
    if (editedMetadata.cbaBaseTotal !== undefined) {
      const base = Number(editedMetadata.cbaBaseTotal);
      if (Number.isFinite(base)) editedMetadata.variableComponent = (Number(editingRowDraft.amount) - base).toFixed(2);
    }
    setComponents((current) => current.map((component, index) => index !== editingRowIndex ? component : ({
      ...editingRowDraft, rankCode: rank.code, rankName: rank.name, metadata: editedMetadata,
    })));
    setComponentsDirty(true);
    setEditingRowIndex(null);
    setEditingRowDraft(null);
    announceSuccessMessage('Wage row updated in the draft. Save Draft to persist it.');
  }

  function updateAdminWageMetadata(rowIndex: number, patch: Partial<WageMetadata>) {
    setComponents((current) => current.map((component, index) => {
      if (index !== rowIndex) return component;
      const metadata = { ...(component.metadata || {}), ...patch };
      const base = Number(metadata.cbaBaseTotal ?? 0);
      const variable = Number(metadata.variableComponent ?? 0);
      const amount = Number.isFinite(base + variable) ? (base + variable).toFixed(2) : component.amount;
      return { ...component, amount, metadata };
    }));
    setComponentsDirty(true);
  }

  function updateBreakdownItem(rowIndex: number, itemIndex: number, patch: Partial<WageBreakdownItem>) {
    const component = components[rowIndex];
    const current = component?.metadata?.componentBreakdown || [];
    const next = current.map((item, index) => index === itemIndex ? { ...item, ...patch } : item);
    updateAdminWageMetadata(rowIndex, { componentBreakdown: next });
  }

  function addBreakdownItem(rowIndex: number) {
    const current = components[rowIndex]?.metadata?.componentBreakdown || [];
    updateAdminWageMetadata(rowIndex, { componentBreakdown: [...current, { name: 'New component', amount: 0 }] });
  }

  function removeBreakdownItem(rowIndex: number, itemIndex: number) {
    const current = components[rowIndex]?.metadata?.componentBreakdown || [];
    updateAdminWageMetadata(rowIndex, { componentBreakdown: current.filter((_, index) => index !== itemIndex) });
  }

  async function saveComponents() {
    if (!selected) return;
    await runAction(async () => {
      await api(`/cba/versions/${selected.id}/components`, { method: 'PUT', body: JSON.stringify({ components: components.map(({ rankId, nationalityId, levelId, experienceBandId, componentCode, componentName, amount, unit, sortOrder, metadata }) => ({ rankId, nationalityId, levelId, experienceBandId, componentCode, componentName, amount, unit, sortOrder, metadata })) }) });
      setComponentsDirty(false);
      await openVersion(selected.id, true);
    }, 'Wage components saved.');
  }

  async function saveDraftNow() {
    if (!selected || selected.status !== 'draft') return;
    setBusy(true); setError(''); setNotice('');
    try {
      if (componentsDirty) {
        await api(`/cba/versions/${selected.id}/components`, { method: 'PUT', body: JSON.stringify({ components: components.map(({ rankId, nationalityId, levelId, experienceBandId, componentCode, componentName, amount, unit, sortOrder, metadata }) => ({ rankId, nationalityId, levelId, experienceBandId, componentCode, componentName, amount, unit, sortOrder, metadata })) }) });
        setComponentsDirty(false);
      }
      await api(`/cba/versions/${selected.id}`, { method: 'PATCH', body: JSON.stringify({ effectiveFrom: editForm.effectiveFrom, effectiveTo: editForm.effectiveTo || null, currency: editForm.currency, reviewNotes: editForm.reviewNotes }) });
      await refresh();
      await openVersion(selected.id, true);
      setNotice('Draft saved successfully. It remains private until submitted, approved and published.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to save this CBA draft.');
    } finally { setBusy(false); }
  }

  async function deleteDraftNow() {
    if (!selected || selected.status !== 'draft') return;
    if (componentsDirty && !window.confirm('Discard your unsaved wage edits and continue deleting this draft?')) return;
    const confirmation = window.prompt(`To delete this draft version permanently, type exactly:\n${selected.title} v${selected.versionNumber}`);
    if (confirmation === null) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await api(`/cba/versions/${selected.id}/draft`, { method: 'DELETE', body: JSON.stringify({ confirmation }) });
      setSelected(null); setComponents([]); setComponentsDirty(false); setPartnerSelection([]); setPartnerScopeDraft({});
      await refresh();
      router.push('/cba');
      setNotice('Draft version deleted. Other versions of this CBA were not changed.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to delete this draft version.'); }
    finally { setBusy(false); }
  }

  async function deleteCompleteCba() {
    if (!selected) return;
    if (componentsDirty && !window.confirm('Discard your unsaved wage edits and continue deleting the complete CBA?')) return;
    const confirmation = window.prompt(`This permanently deletes the CBA master, all versions, wage rows and attached CBA PDFs. Type the exact CBA title to confirm:\n${selected.title}`);
    if (confirmation === null) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await api(`/cba/masters/${selected.cbaId}`, { method: 'DELETE', body: JSON.stringify({ confirmation }) });
      setSelected(null); setComponents([]); setComponentsDirty(false); setPartnerSelection([]); setPartnerScopeDraft({});
      await refresh();
      router.push('/cba');
      setNotice('Complete CBA deleted successfully. The action is recorded in the audit log.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to delete the complete CBA.'); }
    finally { setBusy(false); }
  }

  async function downloadWageReport(printAfterDownload = false) {
    if (!isWagePdfAdmin || !selected) return;
    if (!selectedNationalityIds.length) { setError('Select at least one nationality before generating the wage report.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const query = new URLSearchParams({ nationalityIds: selectedNationalityIds.join(',') });
      const response = await fetch(`${API}/cba/versions/${selected.id}/wage-report.pdf?${query.toString()}`, { credentials: 'include', cache: 'no-store' });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { message?: string | string[] };
        throw new Error(Array.isArray(body.message) ? body.message.join(', ') : body.message || `Wage report failed (${response.status}).`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      if (printAfterDownload) {
        const opened = window.open(url, '_blank');
        if (!opened) {
          const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${selected.title}-wage-report.pdf`; anchor.click();
          setNotice('Popup was blocked. The complete wage report PDF was downloaded; open it and choose Print.');
          announceSuccessMessage('Wage report PDF downloaded. Open it to print.');
        } else {
          setNotice('Complete wage table opened as a report PDF. The print dialog will open when the document is ready.');
          announceSuccessMessage('Complete wage table opened for printing.');
          let printRequested = false;
          const printWhenReady = () => { if (printRequested) return; printRequested = true; try { opened.focus(); opened.print(); } catch { /* Browser PDF viewers can own their own print UI. */ } };
          opened.addEventListener('load', printWhenReady, { once: true });
          window.setTimeout(printWhenReady, 1200);
        }
      } else {
        const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${selected.title.replace(/[^a-z0-9-_]+/gi, '-')}-v${selected.versionNumber}-wage-report.pdf`; anchor.click();
        setNotice('Complete wage table PDF downloaded successfully.');
        announceSuccessMessage('Complete wage table PDF downloaded successfully.');
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to generate the wage report PDF.'); }
    finally { setBusy(false); }
  }

  function changeNationalitySelection(nationalityId: string, checked: boolean) {
    setSelectedNationalityIds((current) => {
      const next = checked ? [...new Set([...current, nationalityId])] : current.filter((id) => id !== nationalityId);
      if (next.length === 0) {
        setError('Select at least one nationality to keep the wage table visible.');
        return current;
      }
      setComponentPage(1); setMatrixPage(1);
      return next;
    });
  }
  function selectAllNationalities() {
    setSelectedNationalityIds(nationalitiesInVersion.map((item) => item.id));
    setComponentPage(1);
    setMatrixPage(1);
  }

  function togglePartnerOrganisation(organisationId: string, checked: boolean) {
    const key = organisationId.trim().toLowerCase();
    setPartnerSelection((current) => checked ? [...new Set([...current, key])] : current.filter((id) => id !== key));
    setPartnerScopeDraft((current) => {
      if (checked) return { ...current, [key]: current[key] ?? null };
      const next = { ...current }; delete next[key]; return next;
    });
  }

  function setPartnerAllNationalities(organisationId: string, all: boolean) {
    const key = organisationId.trim().toLowerCase();
    const allIds = nationalitiesInVersion.map((item) => item.id);
    setPartnerScopeDraft((current) => ({ ...current, [key]: all ? null : (Array.isArray(current[key]) ? current[key] : [...allIds]) }));
  }

  function togglePartnerNationality(organisationId: string, nationalityId: string, checked: boolean) {
    const key = organisationId.trim().toLowerCase();
    const allIds = nationalitiesInVersion.map((item) => item.id);
    setPartnerScopeDraft((current) => {
      const existing = current[key];
      const working = Array.isArray(existing) ? existing : allIds;
      const next = checked ? [...new Set([...working, nationalityId])] : working.filter((id) => id !== nationalityId);
      if (!next.length) { setError('A partner must have at least one nationality. Choose All nationalities or select a nationality.'); return current; }
      return { ...current, [key]: next.length === allIds.length ? null : next };
    });
  }

  async function addCatalogOption(kind: 'nationality' | 'level' | 'experience') {
    const label = catalogDraft[kind].trim();
    if (!label) return;
    await runAction(async () => {
      await api(`/cba/wage-catalogs/${kind}`, { method: 'POST', body: JSON.stringify({ label }) });
      const next = await api<WageCatalogs>('/cba/wage-catalogs');
      setCatalogs(next);
      setCatalogDraft((current) => ({ ...current, [kind]: '' }));
    }, `${human(kind)} added to the controlled list.`);
  }

  async function previewComponentImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!selected || !file) return;
    const form = new FormData(); form.append('file', file);
    setBusy(true); setError(''); setNotice('');
    try {
      const preview = await api<ImportPreview>(`/cba/versions/${selected.id}/components/import-preview`, { method: 'POST', body: form });
      setImportPreview(preview);
      setNotice(`Import preview ready: ${preview.validCount} valid rows and ${preview.errorCount} rows needing attention.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to read the import file.'); }
    finally { setBusy(false); event.target.value = ''; }
  }

  function applyComponentImport() {
    if (!importPreview) return;
    const resolveLocalCatalogId = (component: Component, kind: 'nationality' | 'level' | 'experience') => {
      if (kind === 'nationality') return component.nationalityId || catalogs.nationalities.find((item) => item.normalizedKey === catalogKey(kind, component.metadata?.nationality))?.id || '';
      if (kind === 'level') return component.levelId || catalogs.levels.find((item) => item.normalizedKey === catalogKey(kind, component.metadata?.level))?.id || '';
      return component.experienceBandId || catalogs.experiences.find((item) => item.normalizedKey === catalogKey(kind, component.metadata?.experience))?.id || '';
    };
    const seen = new Set(components.map((component) => [component.rankId, resolveLocalCatalogId(component, 'nationality'), resolveLocalCatalogId(component, 'level'), resolveLocalCatalogId(component, 'experience')].join('|')));
    const additions: Component[] = [];
    let duplicates = 0;
    for (const row of importPreview.rows) {
      const key = [row.rankId, row.nationalityId, row.levelId, row.experienceBandId].join('|');
      if (seen.has(key)) { duplicates += 1; continue; }
      seen.add(key);
      additions.push({ ...row, sortOrder: components.length + additions.length });
    }
    if (components.length + additions.length > 3000) { setError(`This import would exceed the 3,000-row limit. You currently have ${components.length} rows and ${additions.length} additional unique rows.`); return; }
    setComponents((current) => [...current, ...additions]);
    if (additions.length) {
      setComponentsDirty(true);
      setSelectedNationalityIds((current) => [...new Set([...current, ...additions.map((row) => row.nationalityId || '').filter(Boolean)])]);
      setComponentPage(Math.max(1, Math.ceil((components.length + additions.length) / componentPageSize)));
      setMatrixPage(1);
      announceSuccessMessage(`${additions.length} wage rows added to the draft. Save Draft to persist them.`);
    }
    setNotice(`Added ${additions.length} rows to the draft${duplicates ? `; skipped ${duplicates} duplicate rows` : ''}. Save wage components to persist them.`);
    setImportPreview(null);
  }

  function downloadCsvTemplate() {
    const content = 'Rank,Nationality,Level,Experience,Total wages,Period\n';
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'seaspan-wage-scale-template.csv'; anchor.click(); URL.revokeObjectURL(url);
  }

  function downloadCbaRowsCsv() {
    if (!filteredComponentRows.length || !selected) return;
    const componentNames: string[] = [];
    const seen = new Set<string>();
    for (const { component } of filteredComponentRows) {
      for (const item of component.metadata?.componentBreakdown || []) {
        const name = String(item.name || '').trim();
        const key = name.toLocaleLowerCase();
        if (name && !seen.has(key)) { seen.add(key); componentNames.push(name); }
      }
    }
    const useFallback = componentNames.length === 0;
    const headers = [
      'Rank', 'Rank Code', 'Nationality', 'Level', 'Experience', 'CBA Base Total',
      ...(useFallback ? ['Wage Component', 'Component Amount'] : componentNames),
      'Variable Component', 'Total Wages', 'Unit', 'Currency', 'Period', 'Source Workbook', 'Source Date Note', 'Status',
    ];
    const quote = (raw: unknown) => {
      let value = String(raw ?? '');
      if (/^[=+\-@\t\r]/.test(value)) value = `'${value}`;
      return `"${value.replace(/"/g, '""')}"`;
    };
    const output = [headers, ...filteredComponentRows.map(({ component }) => {
      const rank = ranks.find((item) => item.id === component.rankId);
      const nationality = component.metadata?.nationality?.trim()
        || catalogs.nationalities.find((item) => item.id === component.nationalityId)?.label || '';
      const level = component.metadata?.level?.trim()
        || catalogs.levels.find((item) => item.id === component.levelId)?.label || '';
      const experience = component.metadata?.experience?.trim()
        || catalogs.experiences.find((item) => item.id === component.experienceBandId)?.label || '';
      const breakdown = new Map((component.metadata?.componentBreakdown || []).map((item) => [item.name.trim().toLocaleLowerCase(), item.amount]));
      const baseTotal = component.metadata?.cbaBaseTotal ?? '';
      const missingBreakdown = componentNames.some((name) => !breakdown.has(name.toLocaleLowerCase()));
      const status = baseTotal === '' || (componentNames.length > 0 && missingBreakdown) ? 'Incomplete' : 'Complete';
      return [
        component.rankName || rank?.name || '', rank?.code || component.rankCode || '', nationality, level, experience, baseTotal,
        ...(useFallback ? [component.componentName || '', component.amount] : componentNames.map((name) => breakdown.get(name.toLocaleLowerCase()) ?? '')),
        component.metadata?.variableComponent ?? '', component.amount, component.unit || '', selected.currency || 'USD',
        component.metadata?.period || component.unit || '', component.metadata?.sourceWorkbook || '', component.metadata?.sourceDateNote || '', status,
      ];
    })];
    const csv = '\uFEFF' + output.map((row) => row.map(quote).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${selected.title.replace(/[^a-z0-9-_]+/gi, '-')}-v${selected.versionNumber}-full-cba-table.csv`;
    document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
    announceSuccessMessage(`${filteredComponentRows.length} CBA rows with their component breakdown exported to CSV.`);
  }

  async function downloadFullCbaPdf() {
    if (!selected || !isWagePdfAdmin) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch(`${API}/cba/versions/${selected.id}/cba-table.pdf`, { credentials: 'include', cache: 'no-store' });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { message?: string | string[] };
        throw new Error(Array.isArray(body.message) ? body.message.join(', ') : body.message || `CBA table PDF failed (${response.status}).`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${selected.title.replace(/[^a-z0-9-_]+/gi, '-')}-v${selected.versionNumber}-full-cba-table.pdf`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      announceSuccessMessage('Full CBA component table PDF generated.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to generate the full CBA table PDF.');
    } finally { setBusy(false); }
  }

  async function addRank(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction(async () => {
      const created = await api<Rank>('/cba/ranks', { method: 'POST', body: JSON.stringify({ code: rankForm.code, name: rankForm.name, sortOrder: Number(rankForm.sortOrder) || 0 }) });
      setRanks((current) => [...current, created].sort((a, b) => a.sortOrder - b.sortOrder));
      setComponentForm((current) => ({ ...current, rankId: created.id }));
      setRankForm({ code: '', name: '', sortOrder: '0' });
      setShowRank(false);
    }, 'Crew rank created.');
  }

  async function saveRank(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rankEditId) return;
    if (componentsDirty) { setError('Save your unsaved wage component rows before refreshing this wage-scale version.'); return; }
    await runAction(async () => {
      await api(`/cba/ranks/${rankEditId}`, { method: 'PATCH', body: JSON.stringify({ code: rankEdit.code, name: rankEdit.name, sortOrder: Number(rankEdit.sortOrder) || 0 }) });
      setRankEditId('');
      setRanks(await api<Rank[]>('/cba/ranks'));
      if (selected) await openVersion(selected.id, true);
    }, 'Crew rank updated.');
  }

  async function toggleRank(rank: Rank) {
    await runAction(async () => {
      await api(`/cba/ranks/${rank.id}/status`, { method: 'PATCH', body: JSON.stringify({ isActive: !rank.isActive }) });
      setRanks(await api<Rank[]>('/cba/ranks'));
    }, `Rank ${rank.isActive ? 'deactivated' : 'activated'}.`);
  }

  async function createNextVersion() {
    if (!selected) return;
    if (componentsDirty) { setError('Save your unsaved wage component rows before creating another version.'); return; }
    await runAction(async () => {
      const version = await api<{ id: string }>(`/cba/masters/${selected.cbaId}/versions`, { method: 'POST', body: JSON.stringify({ effectiveFrom: newVersionForm.effectiveFrom, effectiveTo: newVersionForm.effectiveTo || undefined, currency: newVersionForm.currency, ...(newVersionForm.clonePreviousRows ? { cloneFromVersionId: selected.id } : {}) }) });
      setShowNewVersion(false);
      router.push(`/cba/${version.id}`);
    }, 'New draft version created.');
  }

  async function reopenSelectedVersionForEditing() {
    if (!selected) return;
    const reason = reopenReason.trim();
    if (reason.length < 20) {
      setError('Enter an editing reason of at least 20 characters.');
      return;
    }
    const versionId = selected.id;
    setBusy(true); setError(''); setNotice('');
    try {
      await api(`/cba/versions/${versionId}/reopen-for-editing`, {
        method: 'POST',
        body: JSON.stringify({ reviewNotes: reason }),
      });
      setShowReopenEditor(false);
      setReopenReason('');
      setComponentsDirty(false);
      await refresh();
      await openVersion(versionId, true);
      setNotice('This existing version is now a draft and can be edited. Partners will not see it again until it is reviewed, approved and republished.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to reopen this version for editing.');
    } finally { setBusy(false); }
  }

  async function uploadPdf(event: ChangeEvent<HTMLInputElement>) {
    if (!selected || !event.target.files?.[0]) return;
    if (componentsDirty) { setError('Save your unsaved wage component rows before uploading or replacing the PDF.'); event.target.value = ''; return; }
    const form = new FormData(); form.append('file', event.target.files[0]);
    await runAction(async () => {
      await api(`/cba/versions/${selected.id}/upload`, { method: 'POST', body: form });
      await openVersion(selected.id);
    }, 'CBA PDF uploaded.');
    event.target.value = '';
  }

  async function saveAccess() {
    if (!selected) return;
    if (componentsDirty) { setError('Save your unsaved wage component rows before changing partner access.'); return; }
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const selectedIds = [...new Set(partnerSelection.map((id) => String(id).trim().toLowerCase()))];
    if (selectedIds.some((id) => !uuidPattern.test(id))) {
      setError('A Manning Partner selection has an invalid organisation ID. Click Refresh partners, then select the organisation again.');
      try { await refresh(); } catch { /* retain the actionable validation message */ }
      return;
    }
    await runAction(async () => {
      const allNationalityIds = nationalitiesInVersion.map((item) => item.id);
      await api(`/cba/versions/${selected.id}/access`, { method: 'PUT', body: JSON.stringify({ partnerScopes: selectedIds.map((organisationId) => {
        const scope = partnerScopeDraft[organisationId];
        const selectedIdsForPartner = Array.isArray(scope) ? [...new Set(scope)] : null;
        const coversAll = selectedIdsForPartner === null || (allNationalityIds.length > 0 && allNationalityIds.every((id) => selectedIdsForPartner.includes(id)));
        return { organisationId, nationalityIds: coversAll ? null : selectedIdsForPartner };
      }) }) });
      await openVersion(selected.id);
    }, selected.status === 'published'
      ? 'Partner access settings saved. Assigned users can view this published wage scale now; ask them to refresh their CBA register.'
      : 'Partner access settings saved. Partners will see this wage scale only after its version is approved and published.');
  }


  async function revokePartnerAccess(organisationId: string, organisationName: string) {
    if (!selected) return;
    if (componentsDirty) {
      setError('Save your unsaved wage component rows before changing partner access.');
      return;
    }
    const versionId = selected.id;
    const confirmed = window.confirm(`Revoke ${organisationName}'s access to ${selected.title} version ${selected.versionNumber}?${selected.status === 'published' ? '\n\nThe partner will lose access immediately.' : ''}`);
    if (!confirmed) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api<{ alreadyRevoked?: boolean }>(`/cba/versions/${versionId}/access/${organisationId}`, { method: 'DELETE' });
      await refresh();
      await openVersion(versionId, true);
      setNotice(result.alreadyRevoked
        ? `${organisationName} already had no active access to this CBA version.`
        : `${organisationName}'s access has been revoked${selected.status === 'published' ? ' immediately' : ''}. The revocation is recorded in the audit history.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to revoke this Manning Partner access.');
    } finally { setBusy(false); }
  }


  async function workflow(action: 'submit' | 'approve' | 'reject' | 'publish' | 'archive') {
    if (!selected) return;
    if (componentsDirty && action === 'submit') { setError('Save your wage component rows before submitting this version for review.'); return; }
    const labels = {
      submit: 'Submit this wage scale for review?',
      approve: 'Approve this wage scale?',
      reject: 'Return this wage scale to Draft with your reviewer notes?',
      publish: 'Publish this wage scale to the selected Manning Partners?',
      archive: 'Archive this published wage scale?',
    };
    if (action === 'reject' && !reviewNotes.trim()) { setError('Add reviewer notes before returning this wage scale to Draft.'); return; }
    if (action === 'approve' && needsAdminMakerCheckerOverride && reviewNotes.trim().length < 20) { setError('Admin maker-checker override requires a reason of at least 20 characters. Explain why an independent approver is unavailable.'); return; }
    const confirmation = action === 'approve' && needsAdminMakerCheckerOverride
      ? 'You created, submitted or last edited this version. Approve using the audited Admin maker-checker override? Your reason will be recorded.'
      : labels[action];
    if (!window.confirm(confirmation)) return;
    const pastTense: Record<typeof action, string> = {
      submit: 'submitted for review', approve: needsAdminMakerCheckerOverride ? 'approved using the Admin maker-checker override' : 'approved', reject: 'returned to Draft', publish: 'published', archive: 'archived',
    };
    await runAction(async () => {
      await api(`/cba/versions/${selected.id}/${action}`, { method: 'POST', body: JSON.stringify({ reviewNotes }) });
      await openVersion(selected.id, true);
    }, `Wage-scale version ${pastTense[action]}.`);
  }

  if (loading || redirecting || (initialVersionId && !selected && !error)) return <main className={`cba-shell${initialVersionId ? ' is-cba-detail-route' : ''}`}><div className="cba-loading">{initialVersionId ? 'Loading CBA details…' : 'Loading CBA register…'}</div></main>;

  if (!isInternal && me) {
    return (
      <main className="partner-scale-shell">
        {selected ? <>
          <header className="partner-scale-filebar">
            <div className="partner-scale-filename">{selected.title} version {selected.versionNumber}</div>
            <button type="button" className="partner-scale-close" onClick={() => { setPartnerNationality(''); router.push('/cba'); }}>×</button>
          </header>
          <div className="partner-scale-content">
            <div className="partner-nationality-tabs" role="tablist" aria-label="Filter wage scale by nationality">
              {partnerNationalities.map((nationality) => <button type="button" role="tab" aria-selected={activePartnerNationality === nationality} className={activePartnerNationality === nationality ? 'active' : ''} key={nationality} onClick={() => setPartnerNationality(nationality)}>{nationality}</button>)}
            </div>
            <div className="partner-scale-confidential"><strong>Confidential.</strong> Your email is embedded in this scale and your access is logged.</div>
            <article className="partner-scale-sheet">
              <h1>{selected.title}</h1>
              <p className="partner-scale-meta">{activePartnerNationality === 'All nationalities' ? 'All nationalities' : activePartnerNationality}, {Array.from(new Set(partnerDisplayComponents.map((component) => (component.unit || 'monthly').replace(/-/g, ' ').replace(/^\w/, (letter) => letter.toUpperCase())))).join(', ') || 'Monthly'}, {selected.currency}. Effective {selected.effectiveFrom.slice(0, 10)} to {selected.effectiveTo ? selected.effectiveTo.slice(0, 10) : 'further notice'}. Current, version {selected.versionNumber}.</p>
              {partnerDisplayBaseTotals.length > 0 && <section className="partner-base-total-panel" aria-labelledby="partner-base-total-heading">
                <div className="partner-base-total-heading"><div><h2 id="partner-base-total-heading">Base Total</h2><p>Mandatory Base Total component for your permitted nationality. Missing or blank amounts display as 0.00.</p></div><span>{partnerDisplayBaseTotals.length} Rank + Level rows</span></div>
                <div className="partner-scale-table-wrap"><table className="partner-scale-table partner-base-total-table"><thead><tr><th>Rank</th><th>Level</th><th>Base Total</th></tr></thead><tbody>{partnerDisplayBaseTotals.map((item) => <tr key={item.id}><td>{item.rankName || '—'}</td><td>{item.levelLabel || '—'}</td><td className="partner-scale-amount">{money(String(item.baseTotal ?? '0'), item.currency || selected.currency)}</td></tr>)}</tbody></table></div>
              </section>}
              <div className="partner-scale-table-wrap">
                <table className="partner-scale-table">
                  <thead><tr><th>Rank</th><th>Level</th><th>Experience</th><th>Total wages</th></tr></thead>
                  <tbody>
                    {partnerDisplayComponents.map((component, index) => (
                      <tr key={component.id || `${component.rankId}-${component.sortOrder}-${index}`}>
                        <td>{component.rankName || '—'}</td>
                        <td>{component.metadata?.level || '—'}</td>
                        <td>{component.metadata?.experience || '—'}</td>
                        <td className="partner-scale-amount">{Number(component.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {partnerDisplayComponents.length === 0 && <div className="partner-scale-empty">No wage rows are available for this nationality.</div>}
              </div>
              <div className="partner-scale-footnote">SEASPAN CONFIDENTIAL · {me.email} · Access logged</div>
            </article>
          </div>
        </> : <>
          <header className="partner-scale-list-header"><div><div className="partner-scale-brand"><SeaspanLogo className="partner-scale-brand-logo" priority/><span>MANNING PARTNER PORTAL</span></div><h1>Available wage scales</h1><p>Published agreements assigned to your organisation.</p></div><div className="partner-scale-user">{me.fullName}<span>{me.email}</span></div></header>
          {error && <div className="cba-alert error"><strong>Unable to load wage scales</strong><span>{error}</span></div>}
          <div className="partner-scale-list-tools"><input aria-label="Search wage scales" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search CBA wage scales"/><button type="button" onClick={() => void refresh()}>Refresh</button></div>
          <section className="partner-scale-card-list">
            {filteredRows.map((row) => <article className="partner-scale-card" key={row.id}><div><strong>{row.title}</strong><span>Version {row.versionNumber} · {row.currency}</span><small>Effective {row.effectiveFrom.slice(0, 10)} · {row.effectiveTo ? `to ${row.effectiveTo.slice(0, 10)}` : 'Further notice'}</small></div><button type="button" onClick={() => navigateToVersion(row.id)}>View wage scale →</button></article>)}
            {filteredRows.length === 0 && <div className="partner-scale-empty-list"><strong>No CBA wage scales are currently visible</strong><span>{visibilityStatus?.message || 'Checking your organisation’s CBA permissions… If this message remains, refresh or contact Seaspan administration.'}</span>{visibilityStatus?.organisation && <small>Organisation: {visibilityStatus.organisation.name} · {visibilityStatus.organisation.id}</small>}{visibilityStatus?.summary && <small>Assigned: {visibilityStatus.summary.assignedVersions} · Published and visible: {visibilityStatus.summary.visibleVersions} · Awaiting publication: {visibilityStatus.summary.awaitingPublication}</small>}</div>}
          </section>
          <div className="partner-scale-account-footer">Signed in as {me.fullName} · {me.organisation}</div>
        </>}
        {pdfPreview && selected?.document && <SeaspanPdfViewer documentUrl={`/cba/${selected.id}/document`} title={selected.title} filename={selected.document.filename} user={me} initialPage={1} onClose={() => setPdfPreview(false)}/>}
      </main>
    );
  }

  return (
    <main className={`cba-shell${isInternal && initialVersionId ? ' has-workspace-sidebar' : ''}${selected || initialVersionId ? ' has-selected-version' : ''}${initialVersionId ? ' is-cba-detail-route' : ''}`}>
      {isInternal && initialVersionId && <WorkspaceSidebar active="cba" roles={me?.roles || []}/> }
      <header className="cba-topbar">
        <Link href="/dashboard" className="cba-brand" onClick={confirmDiscardForNavigation}><SeaspanLogo className="cba-brand-logo" priority /><span className="cba-brand-caption">Manning Partner Portal</span></Link>
        <div className="cba-top-actions">
          {initialVersionId ? <span className="workspace-topbar-notification" aria-hidden="true"><LineIcon name="bell" size={20}/><i/></span> : <Link href="/dashboard" onClick={confirmDiscardForNavigation}>Partner workspace</Link>}
          {me && <div className="workspace-user-chip"><span className="workspace-user-avatar">{me.fullName.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</span><span><strong>{me.fullName}</strong><small>{me.roles.map(human).join(' · ')}</small></span></div>}
        </div>
      </header>
      <div className="cba-container">
        <div className="cba-breadcrumb"><Link href="/dashboard" onClick={confirmDiscardForNavigation}>Workspace</Link><span>/</span>{selected ? <><Link href="/cba" onClick={confirmDiscardForNavigation}>CBA Wage Scales</Link><span>/</span><strong>CBA Details</strong></> : <strong>CBA Wage Scale Register</strong>}</div>
        <div className="cba-page-heading">
          <div><div className="cba-eyebrow">CENTRAL AGREEMENT REGISTER</div><h1>CBA Wage Scales</h1><p>Maintain, review and securely publish approved collective bargaining agreement wage scales.</p></div>
          <div className="cba-heading-actions">{canEdit && <button className="cba-secondary" onClick={() => { if (componentsDirty && !window.confirm('You have unsaved wage component rows. Discard them and open workbook import?')) return; setComponentsDirty(false); setSelected(null); setShowCreate(false); setShowWorkbookImport((current) => !current); }}>⇧ Import Excel</button>}<Link className="cba-secondary" href="/admin" onClick={confirmDiscardForNavigation}>Administration</Link>{canEdit && <button className="cba-primary" onClick={() => { if (componentsDirty && !window.confirm('You have unsaved wage component rows. Discard them and start a new CBA?')) return; setComponentsDirty(false); setSelected(null); setShowWorkbookImport(false); setShowCreate((current) => !current); }}>＋ New CBA</button>}</div>
        </div>

        {error && <div className="cba-alert error"><strong>Unable to complete action</strong><span>{error}</span><button onClick={() => setError('')}>×</button></div>}
        {notice && <div className="cba-alert success"><strong>Success</strong><span>{notice}</span><button onClick={() => setNotice('')}>×</button></div>}

        {showWorkbookImport && canEdit && <section className="cba-panel cba-create-panel cba-excel-import-panel">
          <div className="cba-panel-title"><div><h2>Import CBA wage workbook</h2><p>Upload the complete Excel source, review every detected agreement and confirm its effective dates and currency. All imported records are Draft versions.</p></div><button className="cba-close" onClick={() => { setShowWorkbookImport(false); setWorkbookImportPreview(null); setWorkbookImportMeta([]); }}>×</button></div>
          <div className="cba-excel-upload-row"><label className="cba-field"><span>Complete CBA workbook (.xlsx) *</span><input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy} onChange={(event) => { setWorkbookImportFile(event.target.files?.[0] || null); setWorkbookImportPreview(null); setWorkbookImportMeta([]); }}/></label><button type="button" className="cba-primary" disabled={busy || !workbookImportFile} onClick={() => void previewWorkbookImport()}>{busy ? 'Analysing…' : 'Analyse workbook'}</button></div>
          <div className="cba-import-rules"><strong>Workbook import rules</strong><p>Total wages are calculated from the CBA base total plus the nationality-specific variable component. Sea Service criteria are preserved as experience text. Blank nationality cells are skipped, while explicit zero values are retained. Workbook-specific exceptions are shown before import.</p></div>
          {workbookImportPreview && <>
            <div className="cba-import-summary"><span><strong>{workbookImportPreview.cbas.length}</strong> CBAs detected</span><span><strong>{workbookImportPreview.rankLevelCount}</strong> rank / level combinations</span><span><strong>{workbookImportPreview.nationalities.length}</strong> nationalities</span><span><strong>{workbookImportPreview.cbas.reduce((sum, item) => sum + item.partnerRows, 0).toLocaleString()}</strong> applicable wage rows</span></div>
            <div className="cba-table-wrap"><table className="cba-table"><thead><tr><th>AGREEMENT</th><th>WAGE ROWS</th><th>COMPONENT ROWS</th><th>EFFECTIVE FROM *</th><th>EFFECTIVE TO</th><th>CURRENCY *</th></tr></thead><tbody>{workbookImportMeta.map((meta, index) => { const detected = workbookImportPreview.cbas.find((item) => item.title === meta.title)!; return <tr key={meta.title}><td><strong>{meta.title}</strong>{detected.warnings.length > 0 && <small className="cba-import-warning">{detected.warnings.length} data warning(s)</small>}</td><td>{detected.partnerRows.toLocaleString()}</td><td>{detected.componentRows}</td><td><input aria-label={`${meta.title} effective from`} type="date" required value={meta.effectiveFrom} onChange={(event) => setWorkbookImportMeta((current) => current.map((item, i) => i === index ? { ...item, effectiveFrom: event.target.value } : item))}/></td><td><input aria-label={`${meta.title} effective to`} type="date" min={meta.effectiveFrom || undefined} value={meta.effectiveTo} onChange={(event) => setWorkbookImportMeta((current) => current.map((item, i) => i === index ? { ...item, effectiveTo: event.target.value } : item))}/></td><td><input aria-label={`${meta.title} currency`} maxLength={3} value={meta.currency} onChange={(event) => setWorkbookImportMeta((current) => current.map((item, i) => i === index ? { ...item, currency: event.target.value.toUpperCase() } : item))}/></td></tr>; })}</tbody></table></div>
            {workbookImportPreview.rules.length > 0 && <div className="cba-import-rules"><strong>Calculation and interpretation rules</strong>{workbookImportPreview.rules.map((rule, index) => <p key={index}>• {rule}</p>)}</div>}
            {workbookImportPreview.warnings.length > 0 && <div className="cba-alert warning"><strong>Workbook warnings</strong><span>{workbookImportPreview.warnings.join(' ')}</span></div>}
            {workbookImportPreview.cbas.some((item) => item.warnings.length > 0) && <div className="cba-import-warning-list"><strong>Agreement-specific data exceptions retained for review</strong>{workbookImportPreview.cbas.flatMap((item) => item.warnings.map((warning) => `${item.title}: ${warning}`)).slice(0, 30).map((warning, index) => <p key={index}>• {warning}</p>)}</div>}
            <div className="cba-component-actions"><button type="button" className="cba-secondary" disabled={busy} onClick={() => { setWorkbookImportPreview(null); setWorkbookImportMeta([]); }}>Clear preview</button><button type="button" className="cba-primary" disabled={busy || workbookImportMeta.some((item) => !item.effectiveFrom || !/^\d{4}-\d{2}-\d{2}$/.test(item.effectiveFrom) || (item.effectiveTo && item.effectiveTo < item.effectiveFrom) || !/^[A-Z]{3}$/.test(item.currency))} onClick={() => void commitWorkbookImport()}>{busy ? 'Importing…' : 'Import all as Draft versions →'}</button></div>
          </>}
        </section>}

        {!initialVersionId && showCreate && canEdit && <section className="cba-panel cba-create-panel">
          <div className="cba-panel-title"><div><h2>Create CBA master record</h2><p>A master record starts with its first draft wage-scale version.</p></div><button className="cba-close" onClick={() => setShowCreate(false)}>×</button></div>
          <form className="cba-form-grid" onSubmit={createMaster}>
            <label className="cba-field cba-span-2"><span>CBA / Agreement name *</span><input required maxLength={220} value={masterForm.title} onChange={(event) => setMasterForm({ ...masterForm, title: event.target.value })} placeholder="e.g. Example Maritime Officers CBA"/></label>
            <label className="cba-field"><span>Agreement reference</span><input maxLength={120} value={masterForm.agreementReference} onChange={(event) => setMasterForm({ ...masterForm, agreementReference: event.target.value })} placeholder="CBA-2026-001"/></label>
            <label className="cba-field"><span>Currency *</span><select value={masterForm.currency} onChange={(event) => setMasterForm({ ...masterForm, currency: event.target.value })}><option>USD</option><option>EUR</option><option>GBP</option><option>INR</option><option>SGD</option><option>AED</option><option>PHP</option></select></label>
            <label className="cba-field"><span>Effective from *</span><input type="date" required value={masterForm.effectiveFrom} onChange={(event) => setMasterForm({ ...masterForm, effectiveFrom: event.target.value })}/></label>
            <label className="cba-field"><span>Effective to</span><input type="date" min={masterForm.effectiveFrom} value={masterForm.effectiveTo} onChange={(event) => setMasterForm({ ...masterForm, effectiveTo: event.target.value })}/></label>
            <label className="cba-field cba-span-2"><span>Notes</span><textarea rows={2} maxLength={4000} value={masterForm.notes} onChange={(event) => setMasterForm({ ...masterForm, notes: event.target.value })} placeholder="Internal notes about this agreement"/></label>
            <div className="cba-form-footer cba-span-2"><span>Initial status: <b>Draft</b></span><button className="cba-primary" disabled={busy}>Create master & first draft →</button></div>
          </form>
        </section>}

        {!initialVersionId && <section className="cba-summary-grid">
          <Summary label="CBA VERSIONS" value={rows.length} detail="Register records"/>
          <Summary label="IN REVIEW" value={rows.filter((row) => row.status === 'in_review').length} detail="Awaiting approval"/>
          <Summary label="PUBLISHED" value={rows.filter((row) => row.status === 'published').length} detail="Available by partner access"/>
          <Summary label="DRAFTS" value={rows.filter((row) => row.status === 'draft').length} detail="Work in progress"/>
        </section>}

        {!initialVersionId && <section className="cba-panel cba-register-panel">
          <div className="cba-panel-title"><div><h2>Central CBA register</h2><p>{isInternal ? 'All agreement versions and their approval status.' : 'Published wage scales made available to your organisation.'}</p></div><span className="cba-count">{filteredRows.length} records</span></div>
          <div className="cba-toolbar"><label className="cba-search"><span>⌕</span><input value={search} onChange={(event) => { setSearch(event.target.value); setRegisterPage(1); }} placeholder="Search agreement, reference or partner"/></label>{isInternal && <select className="cba-filter" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setRegisterPage(1); }}><option value="all">All statuses</option><option value="draft">Draft</option><option value="in_review">In review</option><option value="approved">Approved</option><option value="published">Published</option><option value="archived">Archived</option></select>}</div>
          <div className="cba-table-wrap"><table className="cba-table"><thead><tr><th>AGREEMENT</th><th>VERSION</th><th>VALIDITY</th><th>CURRENCY</th><th>STATUS</th><th>PARTNER ACCESS</th><th>DOCUMENT</th><th/></tr></thead><tbody>
            {paginatedRows.map((row) => <tr key={row.id} className={selected?.id === row.id ? 'selected' : ''}>
              <td><strong>{row.title}</strong><small>{row.agreementReference || 'No reference'}</small></td><td>v{row.versionNumber}</td><td>{dateLabel(row.effectiveFrom)}<small>to {dateLabel(row.effectiveTo)}</small></td><td>{row.currency}</td><td><Status value={row.status}/></td><td>{isInternal ? (row.assignedPartners.length ? <span className="cba-partner-count">{row.assignedPartners.length} partner{row.assignedPartners.length === 1 ? '' : 's'}</span> : <span className="cba-muted">Not assigned</span>) : <span className="cba-partner-count">Available to you</span>}</td><td>{row.document ? <span className="cba-file-indicator">PDF · {bytes(row.document.size)}</span> : <span className="cba-muted">No PDF</span>}</td><td><button className="cba-row-button" onClick={() => navigateToVersion(row.id)}>{isInternal ? 'Manage →' : 'View →'}</button></td>
            </tr>)}
          </tbody></table>{filteredRows.length === 0 && <div className="cba-empty"><span>▤</span><strong>No wage-scale records found</strong><p>{isInternal ? 'Create a CBA master record to begin maintaining wage scales.' : 'Your organisation has not been assigned any published wage scales.'}</p></div>}</div>
          <ClientPagination className="cba-register-pagination" page={currentRegisterPage} pageSize={registerPageSize} total={filteredRows.length} onPageChange={setRegisterPage} onPageSizeChange={setRegisterPageSize} pageSizeOptions={[10, 25, 50]} label="CBA register pages" />
        </section>}

        {selected && <section className="cba-detail-section">
          <div className="cba-detail-heading">
            <div className="cba-detail-heading-copy">
              <div className="cba-detail-title-row"><h1>{selected.title}</h1><Status value={selected.status}/></div>
              <p>{selected.agreementReference || selected.cbaId} <span>•</span> Version v{selected.versionNumber} <span>•</span> Valid: {dateLabel(selected.effectiveFrom)} – {dateLabel(selected.effectiveTo)} <span>•</span> Currency: {selected.currency}</p>
            </div>
            <div className="cba-detail-actions">
              {selected.canViewSourceDocument !== false && <button className="cba-secondary" disabled={!selected.document} onClick={() => setPdfPreview(true)}>↓ View source PDF</button>}
              <button className="cba-primary" onClick={() => document.getElementById('cba-version-details')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>View CBA Details</button>
              <AdminOnlyWagePdfAction roles={roles}><button className="cba-secondary" disabled={busy || components.length === 0} onClick={() => void downloadWageReport(false)}>↓ Wage report PDF</button>
              <button className="cba-secondary" disabled={busy || components.length === 0} onClick={() => void downloadWageReport(true)}>Print wage table</button></AdminOnlyWagePdfAction>
              {(me?.roles.includes('super_admin') || me?.roles.includes('seaspan_admin')) && <button className="cba-secondary danger" disabled={busy} onClick={() => void deleteCompleteCba()}>Delete complete CBA</button>}
              <details className="cba-detail-more-actions"><summary>More</summary><div>
                {canReopenExistingVersion && <button type="button" onClick={() => setShowReopenEditor((value) => !value)}>Unlock existing version</button>}
                {canEdit && <button type="button" onClick={() => setShowNewVersion((value) => !value)}>Create new version</button>}
                {(me?.roles.includes('super_admin') || me?.roles.includes('seaspan_admin')) && <button type="button" className="danger" onClick={() => void deleteCompleteCba()}>Delete complete CBA</button>}
                <Link href="/cba" onClick={confirmDiscardForNavigation}>Back to register</Link>
              </div></details>
            </div>
          </div>
          {selected.status === 'draft' && canEdit && <div className="cba-draft-action-bar"><div><strong>Draft actions</strong><span>Save your wage and agreement changes, or remove this draft version.</span></div><div><button type="button" className="cba-primary" disabled={busy} onClick={() => void saveDraftNow()}>Save draft</button>{(me?.roles.includes('super_admin') || me?.roles.includes('seaspan_admin')) && <button type="button" className="cba-secondary danger" disabled={busy} onClick={() => void deleteDraftNow()}>Delete draft version</button>}</div></div>}
          <div className="cba-detail-summary-grid">
            <article><span className="cba-summary-icon">▤</span><div><small>CBA TYPE</small><strong>{selected.title.toLocaleLowerCase().includes('fleet') ? 'Fleet CBA' : 'Collective CBA'}</strong></div></article>
            <article><span className="cba-summary-icon">♙</span><div><small>NATIONALITY</small><strong>{partnerNationalities.filter((value) => value !== 'All nationalities').length === 1 ? partnerNationalities.find((value) => value !== 'All nationalities') : `${partnerNationalities.filter((value) => value !== 'All nationalities').length || 'All'} nationalities`}</strong></div></article>
            <article><span className="cba-summary-icon">▦</span><div><small>EFFECTIVE PERIOD</small><strong>{dateLabel(selected.effectiveFrom)} – {dateLabel(selected.effectiveTo)}</strong></div></article>
            <article><span className="cba-summary-icon">▱</span><div><small>TOTAL RANKS</small><strong>{new Set(components.map((component) => component.rankId)).size}</strong></div></article>
            <article><span className="cba-summary-icon">▦</span><div><small>WAGE COMPONENTS</small><strong>{wageComponentLibrary.length}</strong></div></article>
          </div>
          <nav className="cba-editor-tabs" aria-label="CBA version sections">
            <a href="#cba-wage-components" className="active">Wage Components</a>
            <a href="#cba-version-details">CBA Information</a>
            <a href="#cba-source-document">Documents</a>
            {isInternal && <details className="cba-editor-more-tabs"><summary>More</summary><div><a href="#cba-partner-access">Partner Access</a><a href="#cba-approval-history">Approval History</a></div></details>}
          </nav>

          {showReopenEditor && canReopenExistingVersion && <section className="cba-panel cba-reopen-panel">
            <div className="cba-panel-title"><div><h3>Unlock this existing version for editing</h3><p>This edits version {selected.versionNumber} in place; it does not create a new version.</p></div><button type="button" className="cba-close" onClick={() => setShowReopenEditor(false)}>×</button></div>
            <div className="cba-reopen-warning"><strong>Partner access will be temporarily suspended.</strong><span>If this version is published, reopening it changes its status to Draft. Its existing partner assignments are retained, but partners will not see the changed wages until the version is resubmitted, approved and published again.</span></div>
            <label className="cba-field cba-reopen-reason"><span>Reason for reopening (minimum 20 characters)</span><textarea rows={3} maxLength={4000} value={reopenReason} onChange={(event) => setReopenReason(event.target.value)} placeholder="Explain the wage component correction and why this existing version must be reopened…"/></label>
            <div className="cba-panel-footer"><button type="button" className="cba-secondary" onClick={() => setShowReopenEditor(false)}>Cancel</button><button type="button" className="cba-primary" disabled={busy || reopenReason.trim().length < 20} onClick={() => void reopenSelectedVersionForEditing()}>Reopen existing version for editing</button></div>
          </section>}
          {selected.status === 'draft' && selected.reviewNotes?.startsWith('REOPENED FOR EDITING:') && <div className="cba-alert warning"><strong>Existing version reopened</strong><span>Changes will not be visible to partners until this version is resubmitted, approved and published.</span></div>}

          {showNewVersion && canEdit && <section className="cba-panel cba-new-version-panel"><div className="cba-panel-title"><div><h3>Create a new version</h3><p>Existing versions remain unchanged for historical reference.</p></div><button className="cba-close" onClick={() => setShowNewVersion(false)}>×</button></div><div className="cba-new-version-form"><label className="cba-field"><span>Effective from</span><input type="date" value={newVersionForm.effectiveFrom} onChange={(event) => setNewVersionForm({ ...newVersionForm, effectiveFrom: event.target.value })}/></label><label className="cba-field"><span>Effective to</span><input type="date" min={newVersionForm.effectiveFrom} value={newVersionForm.effectiveTo} onChange={(event) => setNewVersionForm({ ...newVersionForm, effectiveTo: event.target.value })}/></label><label className="cba-field"><span>Currency</span><select value={newVersionForm.currency} onChange={(event) => setNewVersionForm({ ...newVersionForm, currency: event.target.value })}><option>USD</option><option>EUR</option><option>GBP</option><option>INR</option><option>SGD</option><option>AED</option><option>PHP</option></select></label><label className="cba-inline-check"><input type="checkbox" checked={newVersionForm.clonePreviousRows} onChange={(event) => setNewVersionForm({ ...newVersionForm, clonePreviousRows: event.target.checked })}/> Clone wage rows from version {selected.versionNumber}</label><button className="cba-primary" disabled={busy} onClick={() => void createNextVersion()}>Create draft version</button></div></section>}

          <div className="cba-workflow-track"><WorkflowStep label="Draft" active={['draft','in_review','approved','published'].includes(selected.status)} current={selected.status === 'draft'}/><WorkflowStep label="Review" active={['in_review','approved','published'].includes(selected.status)} current={selected.status === 'in_review'}/><WorkflowStep label="Approved" active={['approved','published'].includes(selected.status)} current={selected.status === 'approved'}/><WorkflowStep label="Published" active={selected.status === 'published'} current={selected.status === 'published'}/></div>

          <div className="cba-editor-work-grid">
          <section className="cba-panel cba-components-panel" id="cba-wage-components">
            <div className="cba-panel-title cba-wage-panel-heading"><div><h3>Wage Components</h3><p>Compare nationality totals or inspect individual wage rows and source component breakdowns.</p></div><div className="cba-wage-heading-actions">{isInternal && <div className="cba-wage-view-switch" role="group" aria-label="Wage table view"><button type="button" className={adminWageView === 'compare' ? 'active' : ''} onClick={() => { setAdminWageView('compare'); setMatrixPage(1); }}>Compare nationalities</button><button type="button" className={adminWageView === 'rows' ? 'active' : ''} onClick={() => { setAdminWageView('rows'); setComponentPage(1); }}>Detailed rows</button></div>}<AdminOnlyWagePdfAction roles={roles}><button type="button" className="cba-secondary" disabled={busy || components.length === 0} onClick={() => void downloadWageReport(false)}>↓ Download wage PDF</button><button type="button" className="cba-secondary" disabled={busy || components.length === 0} onClick={() => void downloadWageReport(true)}>▣ Print wages</button><button type="button" className="cba-secondary" disabled={busy || components.length === 0} onClick={() => void downloadFullCbaPdf()}>▤ Download full CBA PDF</button></AdminOnlyWagePdfAction></div></div>
            {componentsDirty && <div className="cba-alert warning" role="status"><strong>Unsaved wage components</strong><span>Your wage rows have changed locally. Save wage components before saving details, uploading a PDF, changing partner access or submitting for review.</span></div>}
            <div className="cba-import-toolbar">
              <label className="cba-secondary cba-import-file">Import CSV / Excel<input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy || !canEditComponents} onChange={previewComponentImport}/></label>
              <button type="button" className="cba-secondary" onClick={downloadCsvTemplate}>Download import template</button>
              <button type="button" className="cba-secondary" onClick={downloadCbaRowsCsv} disabled={filteredComponentRows.length === 0 || !selected}>Export current CBA CSV ({filteredComponentRows.length})</button>
              <span>CSV / XLSX · Export follows the current rank, nationality, level and experience filters.</span>
            </div>
            {importPreview && <div className="cba-import-preview"><div className="cba-panel-title"><div><strong>Import preview: {importPreview.filename}</strong><p>{importPreview.validCount} valid rows · {importPreview.errorCount} rows need attention</p></div><button type="button" className="cba-link-action" onClick={() => setImportPreview(null)}>Dismiss</button></div>{importPreview.errors.length > 0 && <div className="cba-import-errors">{importPreview.errors.slice(0, 30).map((item) => <div key={`${item.row}-${item.message}`}>Row {item.row}: {item.message}</div>)}</div>}{importPreview.rows.length > 0 && <div className="cba-import-sample-wrap"><table className="cba-import-sample"><thead><tr><th>Source row</th><th>Rank</th><th>Nationality</th><th>Level</th><th>Experience</th><th>Total wages</th></tr></thead><tbody>{importPreview.rows.slice(0, 15).map((row, index) => <tr key={`${row.sourceRow || index}-${index}`}><td>{row.sourceRow || index + 2}</td><td>{row.rankName || row.rankCode || '—'}</td><td>{row.metadata?.nationality || '—'}</td><td>{row.metadata?.level || '—'}</td><td>{row.metadata?.experience || '—'}</td><td>{money(row.amount, selected.currency)}</td></tr>)}</tbody></table>{importPreview.rows.length > 15 && <small>Showing first 15 of {importPreview.rows.length} valid rows.</small>}</div>}<div className="cba-import-actions"><button type="button" className="cba-primary small" disabled={!importPreview.validCount || busy} onClick={applyComponentImport}>Add {importPreview.validCount} valid rows to draft</button><button type="button" className="cba-secondary small" onClick={() => setImportPreview(null)}>Cancel import</button></div></div>}
            {isInternal && components.length > 0 && <form className="cba-wage-filter-toolbar" onSubmit={(event) => { event.preventDefault(); setRankSearch(rankSearchDraft); setComponentPage(1); setMatrixPage(1); }}>
              <label className="cba-rank-search"><span aria-hidden="true">⌕</span><input aria-label="Search wage rows by rank" value={rankSearchDraft} disabled={editingRowIndex !== null} onChange={(event) => setRankSearchDraft(event.target.value)} placeholder="Search by rank (e.g. Master, Chief Engineer)"/><button type="button" disabled={!rankSearchDraft || editingRowIndex !== null} onClick={() => { setRankSearchDraft(''); setRankSearch(''); setComponentPage(1); }} aria-label="Clear rank search">×</button></label>
              <label className="cba-wage-filter-field"><span>Level</span><select value={componentLevelFilter} disabled={editingRowIndex !== null} onChange={(event) => { setComponentLevelFilter(event.target.value); setComponentPage(1); setMatrixPage(1); }}><option value="all">All levels</option>{componentFilterOptions.levels.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
              <label className="cba-wage-filter-field"><span>Experience</span><select value={componentExperienceFilter} disabled={editingRowIndex !== null} onChange={(event) => { setComponentExperienceFilter(event.target.value); setComponentPage(1); setMatrixPage(1); }}><option value="all">All experience</option>{componentFilterOptions.experiences.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
              <button className="cba-primary cba-filter-search-button" type="submit" disabled={editingRowIndex !== null}>⌕ Search</button>
              <button className="cba-secondary cba-filter-reset-button" type="button" disabled={editingRowIndex !== null} onClick={() => { setRankSearch(''); setRankSearchDraft(''); setComponentLevelFilter('all'); setComponentExperienceFilter('all'); setComponentPage(1); setMatrixPage(1); }}>Reset</button>
            </form>}
            {isInternal && components.length > 0 && <section className="cba-nationality-filter" aria-label="Choose nationalities for wage comparison"><div className="cba-nationality-filter-heading"><div><strong>Nationalities to include</strong><small>Select which nationality wage columns appear in the comparison table and report.</small></div><button type="button" className="cba-link-action" onClick={selectAllNationalities} disabled={selectedNationalityIds.length === nationalitiesInVersion.length}>Select all</button></div><div className="cba-nationality-filter-options">{nationalitiesInVersion.map((nationality) => <label key={nationality.id}><input type="checkbox" checked={selectedNationalityIds.includes(nationality.id)} onChange={(event) => changeNationalitySelection(nationality.id, event.target.checked)}/><span>{nationality.label}</span></label>)}</div><div className="cba-nationality-filter-foot">{selectedNationalities.length} of {nationalitiesInVersion.length} nationalities selected · Report includes the selected columns.</div></section>}
            {isInternal && adminWageView === 'compare' ? <>
              <div className="cba-table-wrap cba-wage-matrix-wrap"><table className="cba-table cba-wage-matrix"><thead><tr><th>RANK</th><th>LEVEL</th><th>EXPERIENCE</th>{selectedNationalities.map((nationality) => <th key={nationality.id} className="cba-matrix-nationality">{nationality.label.toUpperCase()}<small>{selected.currency}</small></th>)}</tr></thead><tbody>{paginatedMatrixRows.map((row) => <tr key={row.key}><td><strong>{row.rankName}</strong></td><td>{row.level}</td><td>{row.experience}</td>{selectedNationalities.map((nationality) => <td key={nationality.id} className="cba-amount">{row.values[nationality.id] ? money(row.values[nationality.id].amount, selected.currency) : '—'}</td>)}</tr>)}</tbody></table>{wageMatrixRows.length === 0 && <div className="cba-empty compact"><strong>No wage combinations match these filters</strong><p>Select additional nationalities or reset the rank, level and experience filters.</p></div>}</div>
              {wageMatrixRows.length > 0 && <div className="cba-component-pagination cba-matrix-pagination"><label className="cba-component-page-size"><span>Rows per page</span><select value={matrixPageSize} onChange={(event) => { setMatrixPageSize(Number(event.target.value)); setMatrixPage(1); }}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option></select></label><span className="cba-component-page-summary">Showing {(currentMatrixPage - 1) * matrixPageSize + 1}–{Math.min(currentMatrixPage * matrixPageSize, wageMatrixRows.length)} of {wageMatrixRows.length} rank / level / experience combinations</span><div className="cba-component-page-controls"><button type="button" disabled={currentMatrixPage <= 1} onClick={() => setMatrixPage((page) => Math.max(1, page - 1))}>Previous</button>{matrixPageNumbers.map((page) => <button type="button" key={page} className={page === currentMatrixPage ? 'active' : ''} aria-current={page === currentMatrixPage ? 'page' : undefined} onClick={() => setMatrixPage(page)}>{page}</button>)}<button type="button" disabled={currentMatrixPage >= matrixPageCount} onClick={() => setMatrixPage((page) => Math.min(matrixPageCount, page + 1))}>Next</button></div></div>}
            </> : <>
            <div className="cba-table-wrap cba-components-table-wrap"><table className={`cba-table cba-components-table${canEditComponents ? ' is-editable' : ''}`}><colgroup><col className="wage-col-rank"/><col className="wage-col-nationality"/><col className="wage-col-level"/><col className="wage-col-experience"/><col className="wage-col-total"/><col className="wage-col-period"/>{canEditComponents && <col className="wage-col-actions"/>}{isInternal && <col className="wage-col-details"/>}</colgroup><thead><tr><th>RANK</th><th>NATIONALITY</th><th>LEVEL</th><th>EXPERIENCE</th><th>TOTAL WAGES</th><th>PERIOD</th>{canEditComponents && <th>ACTIONS</th>}{isInternal && <th>COMPONENT DETAILS</th>}</tr></thead><tbody>{paginatedComponents.map(({ component, index }) => {
              const editing = editingRowIndex === index ? editingRowDraft : null;
              const breakdown = component.metadata?.componentBreakdown || [];
              const expanded = expandedComponentIndex === index;
              const canEditBreakdown = canEditComponents;
              return <Fragment key={`${component.id || 'new'}-${index}`}>
                <tr>
                  {editing ? <>
                    <td><select value={editing.rankId} onChange={(event) => { const rank = ranks.find((item) => item.id === event.target.value); setEditingRowDraft({ ...editing, rankId: event.target.value, rankCode: rank?.code, rankName: rank?.name }); }}>{ranks.filter((rank) => rank.isActive).map((rank) => <option key={rank.id} value={rank.id}>{rank.name}</option>)}</select></td>
                    <td><select value={editing.nationalityId || ''} onChange={(event) => setEditingRowDraft({ ...editing, nationalityId: event.target.value })}><option value="">Select</option>{catalogs.nationalities.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></td>
                    <td><select value={editing.levelId || ''} onChange={(event) => setEditingRowDraft({ ...editing, levelId: event.target.value })}><option value="">Select</option>{catalogs.levels.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></td>
                    <td><select value={editing.experienceBandId || ''} onChange={(event) => setEditingRowDraft({ ...editing, experienceBandId: event.target.value })}><option value="">Select</option>{catalogs.experiences.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></td>
                    <td><input className="cba-row-amount-input" value={editing.amount} inputMode="decimal" onChange={(event) => setEditingRowDraft({ ...editing, amount: event.target.value })}/></td>
                    <td><select value={editing.unit || 'monthly'} onChange={(event) => setEditingRowDraft({ ...editing, unit: event.target.value })}><option value="monthly">Monthly</option><option value="daily">Daily</option><option value="hourly">Hourly</option><option value="one-time">One-time</option><option value="per-day">Per day</option></select></td>
                    <td><button type="button" className="cba-link-action" onClick={saveEditedRow}>Apply</button><button type="button" className="cba-link-action" onClick={() => { setEditingRowIndex(null); setEditingRowDraft(null); }}>Cancel</button></td>
                  </> : <>
                    <td><strong>{component.rankName || ranks.find((rank) => rank.id === component.rankId)?.name || '—'}</strong></td><td>{component.metadata?.nationality || '—'}</td><td>{component.metadata?.level || '—'}</td><td>{component.metadata?.experience || '—'}</td><td className="cba-amount">{money(component.amount, selected.currency)}</td><td>{component.unit || '—'}</td>
                    {canEditComponents && <td><button type="button" className="cba-link-action" onClick={() => beginEditRow(index, component)}>Edit</button><button type="button" className="cba-remove" onClick={() => { setComponents((current) => current.filter((_, rowIndex) => rowIndex !== index)); setComponentsDirty(true); }} aria-label="Remove wage component">×</button></td>}
                  </>}
                  {isInternal && <td><button type="button" className="cba-link-action" onClick={() => setExpandedComponentIndex(expanded ? null : index)}>{expanded ? 'Hide breakdown' : `View ${breakdown.length} components`}</button></td>}
                </tr>
                {isInternal && expanded && <tr className="cba-component-breakdown-row"><td colSpan={6 + (canEdit && selected.status === 'draft' ? 1 : 0) + 1}>
                  <div className="cba-component-breakdown">
                    <div className="cba-component-breakdown-heading"><strong>Source CBA component breakdown</strong><span>{component.metadata?.sourceMappingAvailable === false ? 'No matching base-rank mapping in the workbook; base total was imported as 0.' : 'Source values from CBA_Components and CBA_Mapping.'}</span></div>
                    <div className="cba-component-breakdown-totals">
                      <label>CBA base total ({selected.currency})<input type="number" step="0.01" min="0" value={String(component.metadata?.cbaBaseTotal ?? 0)} disabled={!canEditBreakdown} onChange={(event) => updateAdminWageMetadata(index, { cbaBaseTotal: event.target.value })}/></label>
                      <label>Variable component ({selected.currency})<input type="number" step="0.01" value={String(component.metadata?.variableComponent ?? 0)} disabled={!canEditBreakdown} onChange={(event) => updateAdminWageMetadata(index, { variableComponent: event.target.value })}/></label>
                      <div><span>Total wages</span><strong>{money(component.amount, selected.currency)}</strong><small>Calculated as CBA base total + variable component.</small></div>
                    </div>
                    {breakdown.length > 0 ? <table className="cba-breakdown-table"><thead><tr><th>WAGE COMPONENT</th><th>AMOUNT ({selected.currency})</th>{canEditBreakdown && <th />}</tr></thead><tbody>{breakdown.map((item, itemIndex) => <tr key={`breakdown-${component.id || index}-${itemIndex}`}><td>{canEditBreakdown ? <input aria-label={`Wage component name row ${index + 1} item ${itemIndex + 1}`} value={item.name} onChange={(event) => updateBreakdownItem(index, itemIndex, { name: event.target.value })}/> : item.name}</td><td>{canEditBreakdown ? <input aria-label={`Wage component amount row ${index + 1} item ${itemIndex + 1}`} type="number" step="0.01" value={String(item.amount)} onChange={(event) => updateBreakdownItem(index, itemIndex, { amount: event.target.value })}/> : money(String(item.amount), selected.currency)}</td>{canEditBreakdown && <td><button type="button" className="cba-remove" onClick={() => removeBreakdownItem(index, itemIndex)} aria-label="Remove wage component">×</button></td>}</tr>)}</tbody></table> : <div className="cba-muted">This rank has no individual component breakdown in the source workbook.</div>}
                    {canEditBreakdown && <button type="button" className="cba-secondary small" onClick={() => addBreakdownItem(index)}>＋ Add wage component</button>}
                    <p className="cba-source-note">Workbook: {String(component.metadata?.sourceWorkbook || 'Manual entry')} · Source mapping: {component.metadata?.sourceMappingAvailable === false ? 'not available for this rank' : 'available'}{component.metadata?.sourceDateNote ? ` · ${component.metadata.sourceDateNote}` : ''}</p>
                  </div>
                </td></tr>}
              </Fragment>;
            })}</tbody></table>{filteredComponentRows.length > 0 && <div className="cba-component-pagination">
              <label className="cba-component-page-size"><span>Rows per page</span><select disabled={editingRowIndex !== null} value={componentPageSize} onChange={(event) => { setComponentPageSize(Number(event.target.value)); setComponentPage(1); }}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option></select></label>
              <span className="cba-component-page-summary">Showing {(currentComponentPage - 1) * componentPageSize + 1}–{Math.min(currentComponentPage * componentPageSize, filteredComponentRows.length)} of {filteredComponentRows.length} wage rows</span>
              <div className="cba-component-page-controls">
                <button type="button" disabled={currentComponentPage <= 1 || editingRowIndex !== null} onClick={() => setComponentPage((page) => Math.max(1, page - 1))}>Previous</button>
                {componentPageNumbers.map((page) => <button type="button" key={page} className={page === currentComponentPage ? 'active' : ''} aria-current={page === currentComponentPage ? 'page' : undefined} disabled={editingRowIndex !== null} onClick={() => setComponentPage(page)}>{page}</button>)}
                <button type="button" disabled={currentComponentPage >= componentPageCount || editingRowIndex !== null} onClick={() => setComponentPage((page) => Math.min(componentPageCount, page + 1))}>Next</button>
              </div>
            </div>}{components.length > 0 && filteredComponentRows.length === 0 && <div className="cba-empty compact cba-rank-search-empty"><strong>No wage rows match this rank</strong><p>Try a different rank name or rank code, or clear the search to show all wage rows.</p><button type="button" className="cba-secondary small" onClick={() => { setRankSearch(''); setRankSearchDraft(''); setComponentPage(1); setMatrixPage(1); }}>Clear rank search</button></div>}{components.length === 0 && <div className="cba-empty compact"><strong>No wage-scale rows added</strong><p>Add a row or import a CSV/XLSX file for each rank, nationality, level and experience band.</p></div>}</div>
            </>}
            {canEditComponents && <><form className="cba-component-form" onSubmit={addComponent}>
              <label className="cba-field"><span>Rank</span><select required value={componentForm.rankId} onChange={(event) => setComponentForm({ ...componentForm, rankId: event.target.value })}><option value="">Select rank</option>{ranks.filter((rank) => rank.isActive).map((rank) => <option key={rank.id} value={rank.id}>{rank.name} ({rank.code})</option>)}</select></label>
              <label className="cba-field"><span>Nationality</span><select required value={componentForm.nationalityId} onChange={(event) => setComponentForm({ ...componentForm, nationalityId: event.target.value })}><option value="">Select nationality</option>{catalogs.nationalities.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
              <label className="cba-field"><span>Level</span><select required value={componentForm.levelId} onChange={(event) => setComponentForm({ ...componentForm, levelId: event.target.value })}><option value="">Select level</option>{catalogs.levels.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
              <label className="cba-field"><span>Experience</span><select required value={componentForm.experienceBandId} onChange={(event) => setComponentForm({ ...componentForm, experienceBandId: event.target.value })}><option value="">Select experience</option>{catalogs.experiences.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
              <label className="cba-field"><span>Total wages ({selected.currency})</span><input required inputMode="decimal" pattern="\\d+(\\.\\d{1,2})?" value={componentForm.amount} onChange={(event) => setComponentForm({ ...componentForm, amount: event.target.value })} placeholder="9560.00"/></label>
              <label className="cba-field"><span>Period</span><select value={componentForm.unit} onChange={(event) => setComponentForm({ ...componentForm, unit: event.target.value })}><option value="monthly">Monthly</option><option value="daily">Daily</option><option value="hourly">Hourly</option><option value="one-time">One-time</option><option value="per-day">Per day</option></select></label>
              <button className="cba-secondary cba-add-component">＋ Add row</button>
            </form>
            {canPublish && <details className="cba-catalog-manager" id="cba-component-library-details"><summary>Manage controlled nationality, level and experience lists</summary><div className="cba-catalog-manager-grid">
              <label className="cba-field"><span>Add nationality</span><div><input value={catalogDraft.nationality} onChange={(event) => setCatalogDraft({ ...catalogDraft, nationality: event.target.value })} placeholder="e.g. Bangladeshi"/><button type="button" className="cba-secondary small" disabled={busy || !catalogDraft.nationality.trim()} onClick={() => void addCatalogOption('nationality')}>Add</button></div></label>
              <label className="cba-field"><span>Add level</span><div><input value={catalogDraft.level} onChange={(event) => setCatalogDraft({ ...catalogDraft, level: event.target.value })} placeholder="e.g. LVL 8"/><button type="button" className="cba-secondary small" disabled={busy || !catalogDraft.level.trim()} onClick={() => void addCatalogOption('level')}>Add</button></div></label>
              <label className="cba-field"><span>Add experience band</span><div><input value={catalogDraft.experience} onChange={(event) => setCatalogDraft({ ...catalogDraft, experience: event.target.value })} placeholder="e.g. 36 to 48 months"/><button type="button" className="cba-secondary small" disabled={busy || !catalogDraft.experience.trim()} onClick={() => void addCatalogOption('experience')}>Add</button></div></label>
            </div></details>}
            <p className="cba-import-save-hint">Imported and edited rows are held in this draft until you select <strong>Save wage components</strong>.</p><div className="cba-component-actions"><button className="cba-secondary" onClick={() => setShowRank((value) => !value)}>{showRank ? 'Close rank manager' : '＋ Manage rank list'}</button><button className="cba-primary" disabled={busy || !componentsDirty || editingRowIndex !== null} onClick={saveComponents}>Save wage components</button></div>
            {showRank && <><form className="cba-rank-form" onSubmit={addRank}><strong>Add crew rank</strong><input required maxLength={40} value={rankForm.code} onChange={(event) => setRankForm({ ...rankForm, code: event.target.value })} placeholder="Rank code (e.g. C/E)"/><input required maxLength={120} value={rankForm.name} onChange={(event) => setRankForm({ ...rankForm, name: event.target.value })} placeholder="Rank name (e.g. Chief Engineer)"/><input type="number" value={rankForm.sortOrder} onChange={(event) => setRankForm({ ...rankForm, sortOrder: event.target.value })} placeholder="Sort order"/><button className="cba-primary small" disabled={busy}>Save rank</button></form><div className="cba-rank-list">{ranks.map((rank) => <div className="cba-rank-item" key={rank.id}>{rankEditId === rank.id ? <form onSubmit={saveRank}><input value={rankEdit.code} onChange={(event) => setRankEdit({ ...rankEdit, code: event.target.value })}/><input value={rankEdit.name} onChange={(event) => setRankEdit({ ...rankEdit, name: event.target.value })}/><input type="number" value={rankEdit.sortOrder} onChange={(event) => setRankEdit({ ...rankEdit, sortOrder: event.target.value })}/><button className="cba-link-action">Save</button><button type="button" className="cba-link-action" onClick={() => setRankEditId('')}>Cancel</button></form> : <><span><strong>{rank.name}</strong><small>{rank.code} · Order {rank.sortOrder} · {rank.isActive ? 'Active' : 'Inactive'}</small></span><button className="cba-link-action" onClick={() => { setRankEditId(rank.id); setRankEdit({ code: rank.code, name: rank.name, sortOrder: String(rank.sortOrder) }); }}>Edit</button><button className="cba-link-action" onClick={() => void toggleRank(rank)}>{rank.isActive ? 'Deactivate' : 'Activate'}</button></>}</div>)}</div></>}</>}
          </section>
          <aside className="cba-editor-side-column">
            <section className="cba-panel cba-library-panel" id="cba-component-library">
              <div className="cba-panel-title"><div><h3>Wage Component Library</h3><p>Source components represented in this agreement's wage rows.</p></div><span className="cba-count">{wageComponentLibrary.length}</span></div>
              {wageComponentLibrary.length ? <ul className="cba-library-list">{wageComponentLibrary.map((name) => <li key={name}><span>{name}</span><small>Source component</small></li>)}</ul> : <div className="cba-library-empty"><span className="cba-library-icon">▱</span><strong>No components found</strong><p>Component breakdown details will appear here when they are available in the source workbook.</p></div>}
              {canPublish && <a className="cba-library-manage" href="#cba-component-library-details">Manage controlled lists →</a>}
            </section>
            <section className="cba-panel cba-library-help"><strong>Wage scale controls</strong><p>Use rank search, nationality, level and experience filters to find a wage row. Select View components to inspect its source breakdown.</p><div><span>Currency</span><b>{selected.currency}</b></div><div><span>Wage rows</span><b>{components.length.toLocaleString()}</b></div></section>
          </aside>
          </div>

          <div className="cba-detail-grid">
            <section className="cba-panel" id="cba-version-details">
              <div className="cba-panel-title"><div><h3>Version information</h3><p>Validity and commercial currency</p></div></div>
              <div className="cba-detail-fields">
                <label className="cba-field"><span>Effective from</span><input type="date" disabled={!canEdit || selected.status !== 'draft'} value={editForm.effectiveFrom} onChange={(event) => setEditForm({ ...editForm, effectiveFrom: event.target.value })}/></label>
                <label className="cba-field"><span>Effective to</span><input type="date" min={editForm.effectiveFrom} disabled={!canEdit || selected.status !== 'draft'} value={editForm.effectiveTo} onChange={(event) => setEditForm({ ...editForm, effectiveTo: event.target.value })}/></label>
                <label className="cba-field"><span>Currency</span><select disabled={!canEdit || selected.status !== 'draft'} value={editForm.currency} onChange={(event) => setEditForm({ ...editForm, currency: event.target.value })}><option>USD</option><option>EUR</option><option>GBP</option><option>INR</option><option>SGD</option><option>AED</option><option>PHP</option></select></label>
              </div>
              {canEdit && selected.status === 'draft' && <div className="cba-panel-footer"><button className="cba-primary small" disabled={busy} onClick={saveVersion}>Save version details</button></div>}
              {selected.reviewNotes && <div className="cba-review-note"><strong>Review note</strong><p>{selected.reviewNotes}</p></div>}
            </section>
            <section className="cba-panel" id="cba-source-document">
              <div className="cba-panel-title"><div><h3>Original CBA document</h3><p>Private PDF attachment</p></div><span className="cba-file-indicator">PDF</span></div>
              {selected.document ? <div className="cba-document-row"><div className="cba-file-icon">PDF</div><div><strong>{selected.document.filename}</strong><small>{bytes(selected.document.size)} · Stored in private portal storage · personalised watermark applied to every page</small></div><button className="cba-secondary" onClick={() => setPdfPreview(true)}>Open secure PDF viewer</button></div> : <div className="cba-no-document">No PDF has been attached to this version.</div>}
              {canEdit && selected.status === 'draft' && <label className="cba-upload"><span>＋ Attach / replace PDF</span><small>PDF only · maximum 20 MB</small><input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={uploadPdf}/></label>}
            </section>
          </div>

          {isInternal && <section className="cba-panel cba-access-panel" id="cba-partner-access"><div className="cba-panel-title"><div><h3>Manning Partner access</h3><p>Assign each organisation to all nationalities or restrict it to a selected nationality scope. This scope applies to partner admins and partner users in that organisation.</p></div><span className="cba-count">{partnerSelection.length} selected</span></div>
            {selected.status !== 'published' && <div className="cba-alert warning"><strong>Not visible to partners yet</strong><span>Saving partner access records the assignment. The selected Manning Partners will see this version only after it has been approved and published.</span></div>}
            <div className="cba-assigned-access"><div className="cba-assigned-access-heading"><strong>Currently assigned partners</strong><span>{selected.assignedPartners.length} active assignment(s)</span></div>
              {selected.assignedPartners.length > 0 ? <div className="cba-assigned-access-list">{selected.assignedPartners.map((partner) => { const organisationId = String(partner.organisationId || partner.id).trim().toLowerCase(); const scopeLabel = Array.isArray(partner.nationalityIds) ? partner.nationalityIds.map((id) => nationalitiesInVersion.find((item) => item.id === id)?.label || 'Unknown nationality').join(', ') : 'All nationalities'; return <div className="cba-assigned-access-row" key={organisationId}><span><strong>{partner.name}</strong><small>{scopeLabel} · {selected.status === 'published' ? 'Published access active' : 'Assigned; visibility starts after publication'}</small></span><button type="button" className="cba-revoke-access" disabled={!canEdit || busy || !['draft','approved','published'].includes(selected.status)} onClick={() => void revokePartnerAccess(organisationId, partner.name)}>Revoke access</button></div>; })}</div> : <div className="cba-assigned-access-empty">No partners currently have an active access assignment for this version.</div>}
            </div>
            <div className="cba-access-divider"><strong>Manage partner assignments</strong><span>Select organisations and set the nationalities visible to all users in each selected organisation.</span></div>
            <div className="cba-partner-list cba-partner-scope-list">{partners.map((partner) => { const organisationId = partner.id.trim().toLowerCase(); const assigned = partnerSelection.includes(organisationId); const scope = partnerScopeDraft[organisationId] ?? null; const allNationalities = scope === null; return <article className="cba-partner-scope-card" key={partner.id}>
              <label className="cba-partner-option"><input type="checkbox" disabled={!canEdit || !['draft','approved','published'].includes(selected.status)} checked={assigned} onChange={(event) => togglePartnerOrganisation(organisationId, event.target.checked)}/><span><strong>{partner.name}</strong><small>Organisation-level scope applies to partner_admin and partner_user roles.</small></span></label>
              {assigned && <div className="cba-partner-nationality-scope"><label className="cba-scope-all-option"><input type="checkbox" disabled={!canEdit || !['draft','approved','published'].includes(selected.status) || nationalitiesInVersion.length === 0} checked={allNationalities} onChange={(event) => setPartnerAllNationalities(organisationId, event.target.checked)}/><strong>All nationalities</strong></label>
                {!allNationalities && <div className="cba-scope-nationality-options">{nationalitiesInVersion.map((nationality) => <label key={nationality.id}><input type="checkbox" disabled={!canEdit || !['draft','approved','published'].includes(selected.status)} checked={Array.isArray(scope) && scope.includes(nationality.id)} onChange={(event) => togglePartnerNationality(organisationId, nationality.id, event.target.checked)}/><span>{nationality.label}</span></label>)}{nationalitiesInVersion.length === 0 && <small>Add wage rows before choosing a nationality-specific scope.</small>}</div>}
              </div>}
            </article>; })}{partners.length === 0 && <div className="cba-muted">No active Manning Partner organisations are configured.</div>}</div>
            {canEdit && ['draft','approved','published'].includes(selected.status) && <div className="cba-panel-footer"><button className="cba-primary small" disabled={busy} onClick={saveAccess}>Save partner access</button></div>}
          </section>}

          {isInternal && <section className="cba-panel cba-workflow-panel" id="cba-approval-history"><div className="cba-panel-title"><div><h3>Approval & publishing workflow</h3><p>Draft → Review → Approved → Published</p></div><Status value={selected.status}/></div>
            {selected.status === 'in_review' && needsAdminMakerCheckerOverride && <div className="cba-review-note"><strong>ADMIN APPROVAL EXCEPTION</strong><p>You are recorded as the creator, submitter or last editor. As a Super Admin / Seaspan Admin, you can proceed using an audited exception. Enter a reason of at least 20 characters; it will be stored with the approval and audit trail.</p></div>}
            <label className="cba-field"><span>{needsAdminMakerCheckerOverride ? 'Admin maker-checker override reason (required, 20+ characters)' : 'Reviewer / approval / rejection notes'}</span><textarea rows={2} maxLength={4000} value={reviewNotes} onChange={(event) => setReviewNotes(event.target.value)} placeholder={needsAdminMakerCheckerOverride ? 'Explain why an independent approver is unavailable…' : 'Add review comments or approval notes'} disabled={!(selected.status === 'in_review' && canApprove && !makerCheckerBlocksCurrentUser)}/></label>
            <div className="cba-workflow-actions">
              {selected.status === 'draft' && canEdit && <button className="cba-primary" disabled={busy || componentsDirty || components.length === 0 || !selected.document} onClick={() => void workflow('submit')}>Submit for review →</button>}
              {selected.status === 'in_review' && canApprove && !makerCheckerBlocksCurrentUser && <><button className="cba-primary" disabled={busy || (needsAdminMakerCheckerOverride && reviewNotes.trim().length < 20)} onClick={() => void workflow('approve')}>{needsAdminMakerCheckerOverride ? 'Approve with Admin override ✓' : 'Approve wage scale ✓'}</button><button className="cba-secondary danger" disabled={busy || !reviewNotes.trim()} onClick={() => void workflow('reject')}>Return to Draft with notes</button></>}
              {selected.status === 'approved' && canPublish && <button className="cba-primary" disabled={busy || partnerSelection.length === 0} onClick={() => void workflow('publish')}>Publish to selected partners →</button>}
              {selected.status === 'published' && canPublish && <button className="cba-secondary danger" disabled={busy} onClick={() => void workflow('archive')}>Archive published version</button>}
              {selected.status === 'in_review' && makerCheckerBlocksCurrentUser && <span className="cba-workflow-hint">You are recorded as the creator, submitter or last editor. A different authorised approver must approve this version.</span>}
              {selected.status === 'in_review' && !currentUserIsMaker && <span className="cba-workflow-hint">Awaiting an authorised approver.</span>}
              {selected.status === 'approved' && <span className="cba-workflow-hint">Approved. Assign partner access and publish when ready.</span>}
              {selected.status === 'published' && <span className="cba-workflow-hint">Published wage scale. Partner visibility is controlled by the access list above.</span>}
            </div>
          </section>}
        </section>}

        {initialVersionId && !selected && error && <section className="cba-panel cba-route-error"><strong>Unable to open this CBA version</strong><p>{error}</p><Link className="cba-primary" href="/cba">Back to CBA register</Link></section>}
        <footer className="cba-footer"><span>SEASPAN MANNING PARTNER PORTAL</span><span>Confidential · Access controlled</span></footer>
      </div>
      {pdfPreview && selected?.document && me && <SeaspanPdfViewer
        documentUrl={`/cba/${selected.id}/document`}
        title={selected.title}
        filename={selected.document.filename}
        user={me}
        initialPage={1}
        onClose={() => setPdfPreview(false)}
      />}
    </main>
  );
}

function Summary({ label, value, detail }: { label: string; value: number; detail: string }) {
  return <article className="cba-summary"><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}
function Status({ value }: { value: string }) {
  return <span className={`cba-status ${value}`}>{human(value)}</span>;
}
function WorkflowStep({ label, active, current }: { label: string; active: boolean; current: boolean }) {
  return <div className={`cba-step ${active ? 'active' : ''} ${current ? 'current' : ''}`}><span>{active ? '✓' : '○'}</span><strong>{label}</strong></div>;
}

