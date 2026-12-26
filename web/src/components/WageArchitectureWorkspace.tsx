'use client';

import React, { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import WorkspaceSidebar from '@/components/WorkspaceSidebar';
import WorkspaceTopbar from '@/components/WorkspaceTopbar';
import { announceSuccessMessage } from '@/lib/success-toast';
import { hasWagePdfAdminRole } from '@/lib/wage-pdf-permissions';
import AdminOnlyWagePdfAction from '@/components/AdminOnlyWagePdfAction';
import ExcelTableScrollButtons from '@/components/ExcelTableScrollButtons';
import { getHorizontalScrollState } from '@/lib/excel-table-scroll';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
type AnyRow = Record<string, any>;
type PartnerOption = { id?: string; organisationId?: string; name: string };
type Tab = 'master' | 'ranks' | 'nationalities' | 'cbas' | 'wage-scale' | 'reports' | 'backup';
type CbaEditorTab = 'schedule' | 'details' | 'components' | 'access' | 'versions';
type ExcelGridColumn = { id: string; label: string; width: number; minWidth?: number; alwaysVisible?: boolean };
type ExcelGridColumnPreference = { hidden?: boolean; width?: number };
type ExcelGridPreferences = Record<string, Record<string, ExcelGridColumnPreference>>;
type ExcelColumnResize = { tableId: string; columnId: string; startX: number; startWidth: number; minWidth: number };
type ExcelRowResize = { tableId: string; rowId: string; startY: number; startHeight: number };

async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && init?.body instanceof FormData;
  const method = String(init?.method || 'GET').toUpperCase();
  const cache: RequestCache = method === 'GET' || method === 'HEAD' ? 'no-cache' : 'no-store';
  const response = await fetch(`${API}${path}`, { ...init, credentials: 'include', cache, headers: { ...(isForm ? {} : { 'Content-Type': 'application/json' }), ...(init?.headers || {}) } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = Array.isArray(body?.message) ? body.message.join(', ') : (typeof body?.message === 'object' ? body.message?.message : body?.message);
    const error = new Error(message || `Request failed (${response.status}).`);
    (error as AnyRow).payload = body;
    throw error;
  }
  return body as T;
}
const json = (value: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(value) });
const put = (value: unknown): RequestInit => ({ method: 'PUT', body: JSON.stringify(value) });
const patch = (value: unknown): RequestInit => ({ method: 'PATCH', body: JSON.stringify(value) });
const money = (value: unknown, currency = 'USD') => {
  if (value === null || value === undefined || value === '') return '—';
  const amount = Number(value);
  if (!Number.isFinite(amount)) return String(value);
  try { return new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount); }
  catch { return `${currency} ${amount.toFixed(2)}`; }
};
const dateOnly = (date: Date) => date.toISOString().slice(0, 10);
const effectiveNationalityWage = (row: AnyRow, nationalityId: string) => {
  if (row.availability?.[nationalityId] === false) return '';
  const base = Number(row.baseWage ?? 0);
  const adjustment = Number(row.adjustments?.[nationalityId] ?? 0);
  return (Math.round((base + adjustment + Number.EPSILON) * 100) / 100).toFixed(2);
};
const signedAdjustmentLabel = (value: unknown, currency = 'USD') => {
  const amount = Number(value ?? 0);
  return `Adjustment ${amount >= 0 ? '+' : '−'}${money(Math.abs(amount), currency)}`;
};
function nationalityKey(value: string) {
  const key = value.trim().toLocaleLowerCase('en').replace(/[^a-z0-9]+/g, ' ').trim();
  const aliases: Record<string, string> = { indian: 'india', philippines: 'philippines', filipino: 'philippines', chinese: 'china', prc: 'china', ukrainian: 'ukraine', ukr: 'ukraine', ethiopian: 'ethiopia', romanian: 'romania', croatian: 'croatia', bulgarian: 'bulgaria' };
  return aliases[key] || key;
}
function orgKey(value: unknown) { return String(value || '').trim().toLocaleLowerCase('en'); }
function partnerWageScaleTitle(value: unknown) {
  const title = String(value || '')
    .replace(/\bCBA\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*[-–—·|]\s*$/, '')
    .trim();
  return title || 'Wage Scale';
}
function normalisePartnerOptions(rows: AnyRow[]): PartnerOption[] {
  return rows.flatMap((row) => {
    const organisationId = String(row.organisationId || row.id || '').trim();
    const name = String(row.name || row.organisationName || '').trim();
    if (!organisationId || !name) return [];
    return [{ id: String(row.id || organisationId), organisationId, name }];
  });
}
function buildRankLevelMasterRows(payload: AnyRow) {
  const totals = new Map<string, string>();
  const standardTotals = new Map<string, string>();
  for (const item of payload.masterControlBaseTotals || []) totals.set(`${item.rankLevelId}|${item.nationalityId}`, item.baseTotal === null || item.baseTotal === undefined || item.baseTotal === '' ? '0' : String(item.baseTotal));
  for (const item of payload.masterControlStandardBaseTotals || []) standardTotals.set(String(item.rankLevelId), item.baseTotal === null || item.baseTotal === undefined || item.baseTotal === '' ? '0' : String(item.baseTotal));
  return (payload.rankLevels || []).map((level: AnyRow) => ({
    ...level,
    originalDescription: level.description ?? '',
    description: level.description ?? '',
    standardBaseTotal: standardTotals.get(String(level.id)) ?? '0',
    baseTotals: Object.fromEntries((payload.nationalities || []).map((nationality: AnyRow) => [nationality.id, totals.get(`${level.id}|${nationality.id}`) ?? '0'])),
  }));
}

export default function WageArchitectureWorkspace() {
  const router = useRouter();
  const [me, setMe] = useState<AnyRow | null>(null);
  const [data, setData] = useState<AnyRow | null>(null);
  const [tab, setTab] = useState<Tab>('wage-scale');
  const [loading, setLoading] = useState(true);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsLoaded, setVersionsLoaded] = useState(false);
  const [masterGridLoading, setMasterGridLoading] = useState(false);
  const [masterGridKey, setMasterGridKey] = useState('__unloaded__');
  const [detailLoading, setDetailLoading] = useState(false);
  const [matrixLoading, setMatrixLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selectedVersionId, setSelectedVersionId] = useState('');
  const [previewPartnerOrgId, setPreviewPartnerOrgId] = useState('');
  const [detail, setDetail] = useState<AnyRow | null>(null);
  const [partners, setPartners] = useState<PartnerOption[]>([]);
  const [matrix, setMatrix] = useState<AnyRow | null>(null);
  const [selectedNationalities, setSelectedNationalities] = useState<string[] | null>(null); // null = all, [] = none
  const [masterNationalityFilter, setMasterNationalityFilter] = useState<string[] | null>(null); // null = all, [] = none
  const [cbaRegisterNationalityFilter, setCbaRegisterNationalityFilter] = useState<string[] | null>(null); // null = all, [] = none
  const [masterSearch, setMasterSearch] = useState('');
  const [cbaSearch, setCbaSearch] = useState('');
  const [wageSearch, setWageSearch] = useState('');
  const [cbaStatusFilter, setCbaStatusFilter] = useState('all');
  const [selectedRanks, setSelectedRanks] = useState<string[] | null>(null); // null = all, [] = none
  const [selectedLevels, setSelectedLevels] = useState<string[] | null>(null); // null = all, [] = none
  const [selectedExperiences, setSelectedExperiences] = useState<string[]>([]);
  const [excelColumnPreferences, setExcelColumnPreferences] = useState<ExcelGridPreferences>({});
  const masterControlScrollRef = useRef<HTMLDivElement | null>(null);
  const [masterControlScrollState, setMasterControlScrollState] = useState(() => getHorizontalScrollState(null));
  const refreshMasterControlScrollState = useCallback(() => {
    const next = getHorizontalScrollState(masterControlScrollRef.current);
    setMasterControlScrollState((current) => current.hasOverflow === next.hasOverflow
      && current.canScrollLeft === next.canScrollLeft
      && current.canScrollRight === next.canScrollRight
      && current.maxScrollLeft === next.maxScrollLeft ? current : next);
  }, []);
  const [excelColumnResize, setExcelColumnResize] = useState<ExcelColumnResize | null>(null);
  const [excelRowHeights, setExcelRowHeights] = useState<Record<string, Record<string, number>>>({});
  const [excelRowResize, setExcelRowResize] = useState<ExcelRowResize | null>(null);
  const [editing, setEditing] = useState(false);
  const [cbaEditorTab, setCbaEditorTab] = useState<CbaEditorTab>('schedule');
  const [componentInsertAfterCode, setComponentInsertAfterCode] = useState('');
  const [rankSearch, setRankSearch] = useState('');
  const [expandedRankId, setExpandedRankId] = useState<string | null>(null);
  const [rankAddOpen, setRankAddOpen] = useState(false);
  const [nationalityAddOpen, setNationalityAddOpen] = useState(false);
  const [reportNationalityId, setReportNationalityId] = useState('');
  const [reportBusyId, setReportBusyId] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [newCba, setNewCba] = useState({ title: '', agreementReference: '', flag: '', notes: '', effectiveFrom: dateOnly(new Date()), effectiveTo: '', currency: 'USD', nationalityIds: [] as string[], cloneFromVersionId: '', copyMode: 'components' as 'components' | 'values' });
  const [componentNamesText, setComponentNamesText] = useState('Basic, Fixed OT');
  const [componentNameDraft, setComponentNameDraft] = useState('');
  const [componentStartingValueDraft, setComponentStartingValueDraft] = useState('');
  const [baseTotalAddOpen, setBaseTotalAddOpen] = useState(false);
  const [baseTotalAddDraft, setBaseTotalAddDraft] = useState({ rankLevelId: '', nationalityId: '', baseTotal: '' });
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<AnyRow | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importSheetName, setImportSheetName] = useState('');
  const [importForm, setImportForm] = useState({ title: '', agreementReference: '', effectiveFrom: dateOnly(new Date()), effectiveTo: '', currency: 'USD', nationalityIds: [] as string[] });
  const [partnerScopes, setPartnerScopes] = useState<Record<string, { all: boolean; ids: string[]; componentsAll: boolean; componentIds: string[] }>>({});
  const [rankDraft, setRankDraft] = useState({ code: '', name: '', sortOrder: '0' });
  const [nationalityDraft, setNationalityDraft] = useState('');
  const [nationalityCodeDraft, setNationalityCodeDraft] = useState('');
  const [nationalityBaseCopySource, setNationalityBaseCopySource] = useState('');
  const [catalogDraft, setCatalogDraft] = useState({ level: '', experience: '' });
  const [newMasterRow, setNewMasterRow] = useState({ rankId: '', levelId: '', experience: '', baseWage: '0', currency: 'USD' });
  const [masterRows, setMasterRows] = useState<AnyRow[]>([]);
  const [rankLevelMasterRows, setRankLevelMasterRows] = useState<AnyRow[]>([]);
  const [masterDirtyNationalityKeys, setMasterDirtyNationalityKeys] = useState<Set<string>>(() => new Set());
  const [masterDirtyStandardKeys, setMasterDirtyStandardKeys] = useState<Set<string>>(() => new Set());
  const [rankLevelAddDrafts, setRankLevelAddDrafts] = useState<Record<string, string>>({});
  const [cbaDisplayNationalityId, setCbaDisplayNationalityId] = useState('');
  const [nationalityWageDrafts, setNationalityWageDrafts] = useState<Record<string, string>>({});
  const [masterImportOpen, setMasterImportOpen] = useState(false);
  const [masterImportFile, setMasterImportFile] = useState<File | null>(null);
  const [masterImportPreview, setMasterImportPreview] = useState<AnyRow | null>(null);
  const [masterImportMappings, setMasterImportMappings] = useState<Record<string, string>>({});
  const [masterImportBaseNationality, setMasterImportBaseNationality] = useState('');
  const [muiSampleOpen, setMuiSampleOpen] = useState(false);
  const [muiSamplePreview, setMuiSamplePreview] = useState<AnyRow | null>(null);
  const [masterControlHistoryOpen, setMasterControlHistoryOpen] = useState(false);
  const [masterControlHistoryLoading, setMasterControlHistoryLoading] = useState(false);
  const [masterControlHistory, setMasterControlHistory] = useState<AnyRow[]>([]);
  const [masterControlHistorySnapshot, setMasterControlHistorySnapshot] = useState<AnyRow | null>(null);
  const [masterControlCompareFromId, setMasterControlCompareFromId] = useState('');
  const [masterControlCompareToId, setMasterControlCompareToId] = useState('');
  const [masterControlComparison, setMasterControlComparison] = useState<AnyRow | null>(null);
  const [masterControlComparisonLoading, setMasterControlComparisonLoading] = useState(false);
  const [masterControlChangedOnly, setMasterControlChangedOnly] = useState(true);
  const [cbaVersionHistory, setCbaVersionHistory] = useState<AnyRow | null>(null);
  const [cbaVersionHistoryLoading, setCbaVersionHistoryLoading] = useState(false);
  const [cbaVersionHistoryOpen, setCbaVersionHistoryOpen] = useState(false);
  const [compareFromVersionId, setCompareFromVersionId] = useState('');
  const [compareToVersionId, setCompareToVersionId] = useState('');
  const [cbaVersionComparison, setCbaVersionComparison] = useState<AnyRow | null>(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonFilters, setComparisonFilters] = useState({ rank: '', level: '', component: '', nationality: '' });
  const [changedValuesOnly, setChangedValuesOnly] = useState(true);
  const [collapsedChangeGroups, setCollapsedChangeGroups] = useState<Record<string, boolean>>({});
  const [registerEdit, setRegisterEdit] = useState<{ kind: 'rank' | 'nationality'; id: string; name: string; code?: string; sortOrder: string } | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{ kind: 'draft' | 'master' | 'master-version'; id: string; text: string; expected: string } | null>(null);
  const [versionSourceDraft, setVersionSourceDraft] = useState<AnyRow | null>(null);
  const [versionEffectiveFromDraft, setVersionEffectiveFromDraft] = useState(dateOnly(new Date()));
  const [versionEffectiveToDraft, setVersionEffectiveToDraft] = useState('');

  const internal = Boolean(data?.internal);
  // Partner-facing terminology applies to real Partner sessions and Admin's read-only Partner preview only.
  const partnerWageScaleView = !internal || Boolean(previewPartnerOrgId);
  const canManage = Boolean(data?.canManage);
  const canApprove = Boolean(data?.canApprove);
  const canPublish = Boolean(data?.canPublish);
  const canAdminister = hasWagePdfAdminRole(me?.roles);
  const versions = data?.versions || [];

  useEffect(() => {
    if (!excelColumnResize) return;
    const handleMove = (event: globalThis.MouseEvent) => {
      const nextWidth = Math.max(excelColumnResize.minWidth, Math.min(760, Math.round(excelColumnResize.startWidth + event.clientX - excelColumnResize.startX)));
      setExcelColumnPreferences((current) => ({
        ...current,
        [excelColumnResize.tableId]: {
          ...(current[excelColumnResize.tableId] || {}),
          [excelColumnResize.columnId]: { ...(current[excelColumnResize.tableId]?.[excelColumnResize.columnId] || {}), width: nextWidth },
        },
      }));
    };
    const handleUp = () => setExcelColumnResize(null);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    document.body.classList.add('wage-column-resizing');
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      document.body.classList.remove('wage-column-resizing');
    };
  }, [excelColumnResize]);
  useEffect(() => {
    if (!excelRowResize) return;
    const handleMove = (event: globalThis.MouseEvent) => {
      const nextHeight = Math.max(34, Math.min(240, Math.round(excelRowResize.startHeight + event.clientY - excelRowResize.startY)));
      setExcelRowHeights((current) => ({
        ...current,
        [excelRowResize.tableId]: { ...(current[excelRowResize.tableId] || {}), [excelRowResize.rowId]: nextHeight },
      }));
    };
    const handleUp = () => setExcelRowResize(null);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    document.body.classList.add('wage-row-resizing');
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      document.body.classList.remove('wage-row-resizing');
    };
  }, [excelRowResize]);
  const previewPartner = partners.find((item) => orgKey(item.organisationId || item.id) === orgKey(previewPartnerOrgId));
  function navigateTab(nextTab: Tab) {
    if ((!internal || previewPartnerOrgId) && nextTab !== 'wage-scale') return;
    setTab(nextTab);
    setEditing(false);
    setError('');
    router.replace(`/wage-scale?tab=${nextTab}`, { scroll: false });
  }
  function selectSidebarModule(nextTab: Tab) {
    if ((!internal || previewPartnerOrgId) && nextTab !== 'wage-scale') return;
    setTab(nextTab);
    setEditing(false);
    setError('');
  }

  function changePreviewPartner(organisationId: string) {
    setPreviewPartnerOrgId(organisationId);
    setCbaEditorTab('schedule');
    setDetail(null);
    setSelectedNationalities(null);
    setSelectedRanks([]);
    setSelectedLevels([]);
    setSelectedExperiences([]);
    setEditing(false);
    setTab('wage-scale');
    router.replace('/wage-scale?tab=wage-scale', { scroll: false });
    const latestPublished = new Map<string, AnyRow>();
    for (const version of versions.filter((item: AnyRow) => item.status === 'published')) {
      const prior = latestPublished.get(String(version.cbaId));
      if (!prior || Number(version.versionNumber) > Number(prior.versionNumber)) latestPublished.set(String(version.cbaId), version);
    }
    const next = organisationId ? [...latestPublished.values()].filter((version: AnyRow) => {
      const grant = (version.assignedPartners || []).find((item: AnyRow) => orgKey(item.organisationId || item.id) === orgKey(organisationId));
      return Boolean(grant) && (!Array.isArray(grant?.nationalityIds) || grant.nationalityIds.length > 0);
    }).sort((a: AnyRow, b: AnyRow) => Number(b.versionNumber) - Number(a.versionNumber))[0] : versions[0];
    setEditing(Boolean(next?.id));
    setSelectedVersionId(next?.id || '');
  }

  function exitPartnerPreview() {
    setPreviewPartnerOrgId('');
    const firstAdminVersion = versions.find((item: AnyRow) => item.status === 'published') || versions[0];
    setEditing(Boolean(firstAdminVersion?.id));
    setCbaEditorTab('schedule');
    setDetail(null);
    setSelectedVersionId(firstAdminVersion?.id || '');
    setTab('cbas');
    router.replace('/wage-scale?tab=cbas', { scroll: false });
  }
  const versionsForCurrentView = (() => {
    if (!previewPartnerOrgId) return versions;
    // Mirror real Partner visibility: find the newest published version per CBA first,
    // then check whether the selected Partner has access to that version. Never fall
    // back to an older assigned version when a newer version is not assigned.
    const latest = new Map<string, AnyRow>();
    for (const version of versions.filter((item: AnyRow) => item.status === 'published')) {
      const key = String(version.cbaId);
      const prior = latest.get(key);
      if (!prior || Number(version.versionNumber) > Number(prior.versionNumber)) latest.set(key, version);
    }
    return Array.from(latest.values()).filter((version: AnyRow) => {
      const grant = (version.assignedPartners || []).find((item: AnyRow) => orgKey(item.organisationId || item.id) === orgKey(previewPartnerOrgId));
      return Boolean(grant) && (!Array.isArray(grant?.nationalityIds) || grant.nationalityIds.length > 0);
    }).sort((a: AnyRow, b: AnyRow) => String(a.title).localeCompare(String(b.title)));
  })();
  const selectedVersion = versionsForCurrentView.find((item: AnyRow) => item.id === selectedVersionId) || versionsForCurrentView[0];
  const previewGrant = selectedVersion?.assignedPartners?.find((grant: AnyRow) => orgKey(grant.organisationId || grant.id) === orgKey(previewPartnerOrgId));
  const previewNationalityIds = previewPartnerOrgId && selectedVersion
    ? (Array.isArray(previewGrant?.nationalityIds) ? selectedVersion.nationalityIds.filter((id: string) => previewGrant.nationalityIds.includes(id)) : selectedVersion.nationalityIds || [])
    : [];
  const previewComponentIds = previewPartnerOrgId && Array.isArray(previewGrant?.componentIds) ? previewGrant.componentIds : null;
  const viewDetail = previewPartnerOrgId && detail ? {
    ...detail,
    components: (detail.components || []).filter((component: AnyRow) => !previewComponentIds || previewComponentIds.includes(component.id)),
    nationalities: (detail.nationalities || []).filter((nationality: AnyRow) => previewNationalityIds.includes(nationality.id)),
    nationalityIds: (detail.nationalityIds || []).filter((id: string) => previewNationalityIds.includes(id)),
    rankLevels: (detail.rankLevels || []).map((level: AnyRow) => ({
      ...level,
      amounts: Object.fromEntries((detail.components || []).filter((component: AnyRow) => !previewComponentIds || previewComponentIds.includes(component.id)).map((component: AnyRow) => [component.code, level.amounts?.[component.code] ?? null])),
      baseTotals: Object.fromEntries(Object.entries(level.baseTotals || {}).filter(([id]: [string, any]) => previewNationalityIds.includes(id))),
    })),
  } : detail;
  const canManageView = canManage && !previewPartnerOrgId;
  const canApproveView = canApprove && !previewPartnerOrgId;
  const canPublishView = canPublish && !previewPartnerOrgId;
  const canAdministerView = canAdminister && !previewPartnerOrgId;
  const canSeeSupplementaryView = (viewDetail?.components || []).some((component: AnyRow) => component.isSystemLocked && component.code === 'SUPPLEMENTARY_ALLOWANCE');
  const cbaCoverageNationalities: AnyRow[] = internal && !previewPartnerOrgId
    ? (data?.nationalities || []).filter((item: AnyRow) => item.isActive)
    : (viewDetail?.nationalities || []);
  const activeNationalities = (data?.nationalities || []).filter((item: AnyRow) => item.isActive);
  const masterVisibleNationalities = masterNationalityFilter === null
    ? activeNationalities
    : activeNationalities.filter((item: AnyRow) => masterNationalityFilter.includes(item.id));
  const filteredMasterRows = rankLevelMasterRows.filter((row: AnyRow) => row.isActive && (data?.ranks || []).some((rank: AnyRow) => rank.isActive && rank.id === row.rankId)
    && (!masterSearch.trim() || `${row.rankName || ''} ${row.levelLabel || ''} ${row.description || ''}`.toLocaleLowerCase().includes(masterSearch.trim().toLocaleLowerCase())));
  const allComparisonChanges: AnyRow[] = cbaVersionComparison?.changes || [];
  const visibleComparisonChanges = allComparisonChanges.filter((item: AnyRow) =>
    (!changedValuesOnly || item.changed)
    && (!comparisonFilters.rank || String(item.rankName).toLowerCase() === comparisonFilters.rank.toLowerCase())
    && (!comparisonFilters.level || String(item.level).toLowerCase() === comparisonFilters.level.toLowerCase())
    && (!comparisonFilters.component || String(item.component).toLowerCase() === comparisonFilters.component.toLowerCase())
    && (!comparisonFilters.nationality || String(item.nationality || '').toLowerCase() === comparisonFilters.nationality.toLowerCase())
  );
  const comparisonGroups = (() => {
    const groups = new Map<string, { key: string; rankName: string; level: string; rows: AnyRow[] }>();
    for (const item of visibleComparisonChanges) {
      const key = `${item.rankId}|${item.levelId || item.level}`;
      const prior = groups.get(key) || { key, rankName: item.rankName, level: item.level, rows: [] as AnyRow[] };
      prior.rows.push(item);
      groups.set(key, prior);
    }
    return [...groups.values()];
  })();

  const getExcelColumnPreference = (tableId: string, column: ExcelGridColumn) => {
    const preference = excelColumnPreferences[tableId]?.[column.id] || {};
    return { hidden: column.alwaysVisible ? false : Boolean(preference.hidden), width: Math.max(column.minWidth || 76, Math.min(760, Number(preference.width) || column.width)) };
  };
  const getExcelColumnStyle = (tableId: string, column: ExcelGridColumn): React.CSSProperties => {
    const preference = getExcelColumnPreference(tableId, column);
    return { width: `${preference.width}px`, minWidth: `${preference.width}px`, maxWidth: `${preference.width}px`, display: preference.hidden ? 'none' : undefined };
  };
  const getExcelRowStyle = (tableId: string, rowId: string): React.CSSProperties => {
    const height = excelRowHeights[tableId]?.[rowId];
    return height ? { height: `${height}px`, ['--wage-row-height' as any]: `${height}px` } : {};
  };
  const getExcelRowCellStyle = (tableId: string, rowId: string, columnStyle: React.CSSProperties): React.CSSProperties => {
    const height = excelRowHeights[tableId]?.[rowId];
    return height ? { ...columnStyle, height: `${height}px`, maxHeight: `${height}px` } : columnStyle;
  };
  const getExcelRowContentStyle = (tableId: string, rowId: string): React.CSSProperties => {
    const height = excelRowHeights[tableId]?.[rowId];
    return height ? { height: `${Math.max(18, height - 12)}px`, maxHeight: `${Math.max(18, height - 12)}px`, overflow: 'auto' } : {};
  };
  const startExcelColumnResize = (event: React.MouseEvent<HTMLSpanElement>, tableId: string, column: ExcelGridColumn) => {
    event.preventDefault();
    event.stopPropagation();
    const preference = getExcelColumnPreference(tableId, column);
    setExcelColumnResize({ tableId, columnId: column.id, startX: event.clientX, startWidth: preference.width, minWidth: column.minWidth || 76 });
  };
  const startExcelRowResize = (event: React.MouseEvent<HTMLButtonElement>, tableId: string, rowId: string) => {
    event.preventDefault();
    event.stopPropagation();
    const row = event.currentTarget.closest('tr');
    const startHeight = excelRowHeights[tableId]?.[rowId] || Math.round(row?.getBoundingClientRect().height || 48);
    setExcelRowResize({ tableId, rowId, startY: event.clientY, startHeight });
  };
  const toggleExcelColumn = (tableId: string, column: ExcelGridColumn, visible: boolean) => {
    if (column.alwaysVisible) return;
    setExcelColumnPreferences((current) => ({
      ...current,
      [tableId]: { ...(current[tableId] || {}), [column.id]: { ...(current[tableId]?.[column.id] || {}), hidden: !visible } },
    }));
  };
  const setExcelColumnWidth = (tableId: string, column: ExcelGridColumn, width: number) => {
    const nextWidth = Math.max(column.minWidth || 76, Math.min(760, Number(width) || column.width));
    setExcelColumnPreferences((current) => ({
      ...current,
      [tableId]: { ...(current[tableId] || {}), [column.id]: { ...(current[tableId]?.[column.id] || {}), width: nextWidth } },
    }));
  };
  const autoFitExcelColumn = (event: React.MouseEvent<HTMLSpanElement>, tableId: string, column: ExcelGridColumn) => {
    event.preventDefault();
    event.stopPropagation();
    const header = event.currentTarget.closest('th');
    const table = header?.closest('table');
    if (!header || !table) return;
    const columnIndex = header.cellIndex;
    const measured = [...table.rows].reduce((max, row) => {
      const cell = row.cells[columnIndex];
      if (!cell || cell.hidden || getComputedStyle(cell).display === 'none') return max;
      const childrenWidth = [...cell.children].reduce((childMax, child) => Math.max(childMax, (child as HTMLElement).scrollWidth || 0), 0);
      return Math.max(max, cell.scrollWidth, childrenWidth);
    }, 0);
    setExcelColumnWidth(tableId, column, Math.ceil(measured + 28));
  };
  const getExcelTableWidth = (tableId: string, columns: ExcelGridColumn[]) => columns.reduce((sum, column) => {
    const preference = getExcelColumnPreference(tableId, column);
    return sum + (preference.hidden ? 0 : preference.width);
  }, 0);
  const resetExcelColumns = (tableId: string) => {
    setExcelColumnPreferences((current) => { const next = { ...current }; delete next[tableId]; return next; });
    setExcelRowHeights((current) => { const next = { ...current }; delete next[tableId]; return next; });
  };
  const renderExcelColumnManager = (tableId: string, columns: ExcelGridColumn[]) => <details className="wage-excel-column-manager">
    <summary><span className="wage-excel-manager-icon">▦</span> Columns <small>{columns.filter((column) => !getExcelColumnPreference(tableId, column).hidden).length} visible</small></summary>
    <div className="wage-excel-column-menu">
      <div className="wage-excel-column-menu-heading"><strong>Column visibility and width</strong><button type="button" onClick={() => resetExcelColumns(tableId)}>Reset layout</button></div>
      {columns.map((column) => {
        const preference = getExcelColumnPreference(tableId, column);
        return <div className="wage-excel-column-option" key={column.id}>
          <label><input type="checkbox" checked={!preference.hidden} disabled={Boolean(column.alwaysVisible)} onChange={(event) => toggleExcelColumn(tableId, column, event.target.checked)}/><span>{column.label}{column.alwaysVisible ? ' · always visible' : ''}</span></label>
          <input aria-label={`${column.label} column width in pixels`} type="number" min={column.minWidth || 76} max={760} step={10} value={preference.width} onChange={(event) => setExcelColumnWidth(tableId, column, Number(event.target.value))}/>
          <small>px</small>
        </div>;
      })}
      <p>Drag a header’s right edge to resize. Double-click the edge to auto-fit. Drag the bottom edge of a row’s first cell to resize its height.</p>
    </div>
  </details>;
  const renderExcelResizeHandle = (tableId: string, column: ExcelGridColumn) => <span className="wage-excel-resize-handle" role="separator" aria-orientation="vertical" aria-label={`Resize ${column.label} column`} title={`Drag to resize ${column.label}; double-click to auto-fit`} onMouseDown={(event) => startExcelColumnResize(event, tableId, column)} onDoubleClick={(event) => autoFitExcelColumn(event, tableId, column)} onClick={(event) => event.stopPropagation()}/>;
  const renderExcelRowResizeHandle = (tableId: string, rowId: string) => <button
    type="button"
    className="wage-excel-row-resize-handle"
    role="separator"
    aria-orientation="horizontal"
    aria-label="Resize row height"
    aria-valuemin={34}
    aria-valuemax={240}
    aria-valuenow={excelRowHeights[tableId]?.[rowId] || undefined}
    title="Drag the blue row edge to adjust height; use arrow keys when focused"
    onMouseDown={(event) => startExcelRowResize(event, tableId, rowId)}
    onKeyDown={(event) => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault();
      const row = event.currentTarget.closest('tr');
      const currentHeight = excelRowHeights[tableId]?.[rowId] || Math.round(row?.getBoundingClientRect().height || 48);
      const nextHeight = Math.max(34, Math.min(240, currentHeight + (event.key === 'ArrowDown' ? 8 : -8)));
      setExcelRowHeights((current) => ({ ...current, [tableId]: { ...(current[tableId] || {}), [rowId]: nextHeight } }));
    }}
  />;
  const selectAllNationalityIds = (items: AnyRow[]) => items.map((item) => String(item.id));
  const toggleNationalitySelection = (current: string[] | null, setter: (value: string[] | null) => void, nationalityId: string, items: AnyRow[]) => {
    const allIds = selectAllNationalityIds(items);
    const selected = current === null ? allIds : current;
    const next = selected.includes(nationalityId) ? selected.filter((id) => id !== nationalityId) : [...selected, nationalityId];
    setter(next.length === allIds.length ? null : next);
  };
  const renderSearchControl = (label: string, value: string, onChange: (value: string) => void, resultCount: number, placeholder: string) => <div className="wage-search-control">
    <label><span className="wage-search-icon" aria-hidden="true">⌕</span><input type="search" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder}/>{value && <button type="button" aria-label={`Clear ${label}`} onClick={() => onChange('')}>×</button>}</label>
    <small>{resultCount} {resultCount === 1 ? 'result' : 'results'}</small>
  </div>;
  const previewCbaNationalityIds = previewPartnerOrgId
    ? new Set(versionsForCurrentView.flatMap((version: AnyRow) => {
        const grant = (version.assignedPartners || []).find((item: AnyRow) => orgKey(item.organisationId || item.id) === orgKey(previewPartnerOrgId));
        return Array.isArray(grant?.nationalityIds)
          ? (version.nationalityIds || []).filter((id: string) => grant.nationalityIds.includes(id))
          : (version.nationalityIds || []);
      }))
    : new Set<string>();
  const filterNationalities: AnyRow[] = internal
    ? (previewPartnerOrgId ? activeNationalities.filter((item: AnyRow) => previewNationalityIds.includes(item.id)) : activeNationalities)
    : activeNationalities.filter((item: AnyRow) => (selectedVersion?.allowedNationalityIds || selectedVersion?.nationalityIds || []).includes(item.id));
  const cbaRegisterFilterNationalities: AnyRow[] = previewPartnerOrgId
    ? activeNationalities.filter((item: AnyRow) => previewCbaNationalityIds.has(item.id))
    : activeNationalities;
  const latestMasterControllerCbaVersionId = [...versionsForCurrentView]
    .filter((version: AnyRow) => version.isMasterControllerCba)
    .sort((a: AnyRow, b: AnyRow) => Number(b.versionNumber) - Number(a.versionNumber))[0]?.id;
  const cbaRegisterVersions = (versionsForCurrentView as AnyRow[])
    .filter((version) => !version.isMasterControllerCba || String(version.id) === String(latestMasterControllerCbaVersionId))
    .map((version) => {
      if (!previewPartnerOrgId) return version;
      const grant = (version.assignedPartners || []).find((item: AnyRow) => orgKey(item.organisationId || item.id) === orgKey(previewPartnerOrgId));
      const permitted = Array.isArray(grant?.nationalityIds)
        ? (version.nationalityIds || []).filter((id: string) => grant.nationalityIds.includes(id))
        : (version.nationalityIds || []);
      return { ...version, nationalityIds: permitted };
    })
    .filter((version) => (cbaStatusFilter === 'all' || version.status === cbaStatusFilter)
      && (cbaRegisterNationalityFilter === null || cbaRegisterNationalityFilter.some((id: string) => (version.nationalityIds || []).includes(id))));
  const filteredCbaRegisterVersions = cbaRegisterVersions.filter((version: AnyRow) => {
    if (!cbaSearch.trim()) return true;
    const nationalityNames = (version.nationalityIds || []).map((id: string) => (data?.nationalities || []).find((item: AnyRow) => item.id === id)?.label || '').join(' ');
    const haystack = `${version.title || ''} ${version.agreementReference || ''} ${version.flag || ''} ${nationalityNames} ${version.status || ''}`;
    return haystack.toLocaleLowerCase().includes(cbaSearch.trim().toLocaleLowerCase());
  });
  const activeRanks = (data?.ranks || []).filter((item: AnyRow) => item.isActive);
  const filteredMatrixRows = (matrix?.rows || []).filter((row: AnyRow) => !wageSearch.trim() || `${row.rankName || ''} ${row.level || ''} ${row.description || ''}`.toLocaleLowerCase().includes(wageSearch.trim().toLocaleLowerCase()));
  const importSheets: AnyRow[] = importPreview?.sheets || [];
  const selectedImportSheet = importSheets.find((sheet: AnyRow) => sheet.sheetName === importSheetName) || importSheets[0];
  const masterImportSheets: AnyRow[] = masterImportPreview?.sheets || [];

  // Reload only the compact catalogue. Existing version data and the currently
  // loaded Master Control grid remain in client state until their own data changes.
  const refreshCatalogue = useCallback(async () => {
    const payload = await api<AnyRow>('/cba/architecture/catalogue');
    setData((current) => ({ ...(current || {}), ...payload }));
    setRankLevelMasterRows((currentRows) => {
      const currentById = new Map(currentRows.map((row) => [String(row.id), row]));
      return (payload.rankLevels || []).map((row: AnyRow) => {
        const prior = currentById.get(String(row.id));
        return {
          ...row,
          originalDescription: row.description ?? '',
          description: row.description ?? '',
          baseTotals: prior?.baseTotals || {},
          standardBaseTotal: prior?.standardBaseTotal ?? '',
        };
      });
    });
    setMasterGridKey('__unloaded__');
    return payload;
  }, []);

  // The CBA version list is fetched only for CBA Register, Total Wages and Reports.
  const refreshVersions = useCallback(async () => {
    const payload = await api<AnyRow>('/cba/architecture/versions');
    setData((current) => ({ ...(current || {}), ...payload }));
    setVersionsLoaded(true);
    return payload;
  }, []);

  // Explicit refresh for the visible Master Control nationality selection only.
  const refreshMasterControlGrid = useCallback(async (requestedIds?: string[]) => {
    const activeIds = (data?.nationalities || []).filter((item: AnyRow) => item.isActive).map((item: AnyRow) => String(item.id));
    const ids = requestedIds ?? (masterNationalityFilter === null ? activeIds : masterNationalityFilter.filter((id) => activeIds.includes(id)));
    const key = [...ids].sort().join(',');
    const payload = await api<AnyRow>(`/cba/architecture/master-control/grid?nationalityIds=${encodeURIComponent(ids.join(','))}`);
    setData((current) => ({ ...(current || {}), ...payload }));
    setRankLevelMasterRows(buildRankLevelMasterRows({ ...(data || {}), ...payload }));
    setMasterGridKey(key);
    return payload;
  }, [data, masterNationalityFilter]);

  const loadVersion = useCallback(async (versionId: string) => {
    if (!versionId) { setDetail(null); setMatrix(null); return; }
    const payload = await api<AnyRow>(`/cba/architecture/versions/${versionId}`);
    setDetail(payload);
    const previewAccess = previewPartnerOrgId ? (payload.assignedPartners || []).find((item: AnyRow) => orgKey(item.organisationId || item.id) === orgKey(previewPartnerOrgId)) : null;
          const previewAllowedIds = previewPartnerOrgId
            ? (Array.isArray(previewAccess?.nationalityIds) ? (payload.nationalityIds || []).filter((id: string) => previewAccess.nationalityIds.includes(id)) : (payload.nationalityIds || []))
            : (payload.nationalityIds || []);
          setCbaDisplayNationalityId(previewAllowedIds[0] || '');
    const partnerRows: AnyRow[] = internal ? await api('/cba/partners') : [];
    const partnerMap: Record<string, { all: boolean; ids: string[]; componentsAll: boolean; componentIds: string[] }> = {};
    for (const partner of partnerRows) {
      const partnerId = orgKey(partner.organisationId || partner.id);
      const assigned = (payload.assignedPartners || []).find((item: AnyRow) => orgKey(item.organisationId || item.id) === partnerId);
      partnerMap[partnerId] = assigned
        ? { all: !Array.isArray(assigned.nationalityIds), ids: assigned.nationalityIds || [], componentsAll: !Array.isArray(assigned.componentIds), componentIds: assigned.componentIds || [] }
        : { all: false, ids: [], componentsAll: true, componentIds: [] };
    }
    setPartnerScopes(partnerMap);
  }, [internal]);

  const loadMatrix = useCallback(async (versionId: string, natIds: string[] | null = selectedNationalities, rankIds: string[] | null = selectedRanks, levelKeys: string[] | null = selectedLevels, expIds = selectedExperiences) => {
    if (!versionId) { setMatrix(null); return; }
    if (natIds !== null && natIds.length === 0) { setMatrix({ rows: [], nationalities: [], ranks: matrix?.ranks || data?.ranks || [], levels: matrix?.levels || data?.levels || [], version: selectedVersion || null }); return; }
    const params = new URLSearchParams();
    if (natIds?.length) params.set('nationalityIds', natIds.join(','));
    if (rankIds !== null) params.set('rankIds', rankIds.join(',') || '__none__');
    if (levelKeys !== null) params.set('levelKeys', levelKeys.join(',') || '__none__');
    if (expIds.length) params.set('experienceIds', expIds.join(','));
    setMatrix(await api(`/cba/architecture/versions/${versionId}/wage-scale?${params.toString()}`));
  }, [selectedNationalities, selectedRanks, selectedLevels, selectedExperiences]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const current = await api<AnyRow>('/auth/me');
        if (!current.roles?.some((role: string) => ['super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver', 'partner_admin', 'partner_user'].includes(role))) {
          router.replace('/dashboard'); return;
        }
        if (!active) return;
        setMe(current);
        const roleNames = current.roles || [];
        const isInternalUser = roleNames.some((role: string) => ['super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver'].includes(role));
        const requestedTab = new URLSearchParams(window.location.search).get('tab') as Tab | null;
        const allowedTabs: Tab[] = isInternalUser ? ['master', 'ranks', 'nationalities', 'cbas', 'wage-scale', 'reports', 'backup'] : ['wage-scale'];
        const initialTab: Tab = requestedTab && allowedTabs.includes(requestedTab) ? requestedTab : (isInternalUser ? 'cbas' : 'wage-scale');
        if (!isInternalUser && requestedTab !== 'wage-scale') router.replace('/wage-scale?tab=wage-scale', { scroll: false });
        const payload = await api<AnyRow>('/cba/architecture/catalogue');
        if (!active) return;
        setData(payload);
        setRankLevelMasterRows(buildRankLevelMasterRows({ ...payload, masterControlBaseTotals: [], masterControlStandardBaseTotals: [] }));
        if (isInternalUser) {
          const partnerList = await api<AnyRow[]>('/cba/partners');
          if (active) setPartners(normalisePartnerOptions(partnerList));
        }
        if (!active) return;
        setTab(initialTab);
        setEditing(false);
        setCbaEditorTab('schedule');
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : 'Unable to load Wage Scale.';
        if (/sign in|session/i.test(message)) router.replace('/'); else if (active) setError(message);
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (!selectedVersionId || !data || tab !== 'cbas' || !editing) {
      setDetail(null);
      setDetailLoading(false);
      return;
    }
    let active = true;
    setDetail(null);
    setDetailLoading(true);
    void (async () => {
      try {
        const payload = await api<AnyRow>(`/cba/architecture/versions/${selectedVersionId}`);
        if (!active) return;
        setDetail(payload);
        const previewAccess = previewPartnerOrgId ? (payload.assignedPartners || []).find((item: AnyRow) => orgKey(item.organisationId || item.id) === orgKey(previewPartnerOrgId)) : null;
        const previewAllowedIds = previewPartnerOrgId
          ? (Array.isArray(previewAccess?.nationalityIds) ? (payload.nationalityIds || []).filter((id: string) => previewAccess.nationalityIds.includes(id)) : (payload.nationalityIds || []))
          : (payload.nationalityIds || []);
        setCbaDisplayNationalityId(previewAllowedIds[0] || '');
        const partnerRows: AnyRow[] = internal ? await api<AnyRow[]>('/cba/partners') : [];
        if (!active) return;
        if (internal) setPartners(normalisePartnerOptions(partnerRows));
        const scopes: Record<string, { all: boolean; ids: string[]; componentsAll: boolean; componentIds: string[] }> = {};
        for (const partner of partnerRows) {
          const partnerId = orgKey(partner.organisationId || partner.id);
          const assigned = (payload.assignedPartners || []).find((item: AnyRow) => orgKey(item.organisationId || item.id) === partnerId);
          scopes[partnerId] = assigned
            ? { all: !Array.isArray(assigned.nationalityIds), ids: assigned.nationalityIds || [], componentsAll: !Array.isArray(assigned.componentIds), componentIds: assigned.componentIds || [] }
            : { all: false, ids: [], componentsAll: true, componentIds: [] };
        }
        setPartnerScopes(scopes);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : 'Unable to load CBA version.');
      } finally {
        if (active) setDetailLoading(false);
      }
    })();
    return () => { active = false; };
  }, [selectedVersionId, data?.nationalities, previewPartnerOrgId, internal, tab, editing]);

  useEffect(() => {
    if (!selectedVersionId || !data || tab !== 'wage-scale') {
      setMatrixLoading(false);
      return;
    }
    let active = true;
    setMatrixLoading(true);
    void (async () => {
      try {
        const params = new URLSearchParams();
        const allowedMatrixNationalities = previewPartnerOrgId ? previewNationalityIds : [];
        if (previewPartnerOrgId && !allowedMatrixNationalities.length) {
          if (active) setMatrix({ rows: [], nationalities: [], ranks: [], levels: [], version: selectedVersion || null });
          return;
        }
        if (selectedNationalities !== null && selectedNationalities.length === 0) {
          if (active) setMatrix({ rows: [], nationalities: [], ranks: matrix?.ranks || data?.ranks || [], levels: matrix?.levels || data?.levels || [], version: selectedVersion || null });
          return;
        }
        const matrixNationalitySelection = selectedNationalities !== null
          ? (previewPartnerOrgId ? selectedNationalities.filter((id: string) => allowedMatrixNationalities.includes(id)) : selectedNationalities)
          : allowedMatrixNationalities;
        if (previewPartnerOrgId && selectedNationalities !== null && !matrixNationalitySelection.length) {
          if (active) setMatrix({ rows: [], nationalities: [], ranks: [], levels: [], version: selectedVersion || null });
          return;
        }
        if (matrixNationalitySelection.length) params.set('nationalityIds', matrixNationalitySelection.join(','));
        if (selectedRanks !== null) params.set('rankIds', selectedRanks.join(',') || '__none__');
        if (selectedLevels !== null) params.set('levelKeys', selectedLevels.join(',') || '__none__');
        if (selectedExperiences.length) params.set('experienceIds', selectedExperiences.join(','));
        const result = await api<AnyRow>(`/cba/architecture/versions/${selectedVersionId}/wage-scale?${params.toString()}`);
        if (active) setMatrix(result);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : 'Unable to calculate wage scale.');
      } finally {
        if (active) setMatrixLoading(false);
      }
    })();
    return () => { active = false; };
  }, [selectedVersionId, selectedNationalities, selectedRanks, selectedLevels, selectedExperiences, data, previewPartnerOrgId, previewNationalityIds.join('|'), tab]);

  // Load version cards only when a version-driven tab is entered. Re-opening a
  // tab reuses the cached list until a mutation explicitly refreshes that list.
  useEffect(() => {
    if (!data || !['cbas', 'wage-scale', 'reports'].includes(tab) || versionsLoaded) return;
    let active = true;
    setVersionsLoading(true);
    void (async () => {
      try {
        const payload = await api<AnyRow>('/cba/architecture/versions');
        if (!active) return;
        setData((current) => ({ ...(current || {}), ...payload }));
        const initialVersion = (payload.versions || []).find((version: AnyRow) => version.status === 'published') || payload.versions?.[0];
        setSelectedVersionId((current) => current && payload.versions?.some((item: AnyRow) => String(item.id) === String(current)) ? current : (initialVersion?.id || ''));
        if (tab === 'cbas') setEditing((current) => current || Boolean(initialVersion?.id));
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : 'Unable to load CBA versions.');
      } finally {
        if (active) { setVersionsLoaded(true); setVersionsLoading(false); }
      }
    })();
    return () => { active = false; };
  }, [tab, data, versionsLoaded]);

  // Master Control data is requested only when its tab is active and only for
  // the currently selected nationality columns.
  const activeMasterNationalityIds = (data?.nationalities || []).filter((item: AnyRow) => item.isActive).map((item: AnyRow) => String(item.id));
  const requestedMasterNationalityIds = masterNationalityFilter === null
    ? activeMasterNationalityIds
    : masterNationalityFilter.filter((id) => activeMasterNationalityIds.includes(id));
  const masterGridRequestKey = [...requestedMasterNationalityIds].sort().join(',');
  useEffect(() => {
    if (!data || !internal || tab !== 'master' || masterGridKey === masterGridRequestKey) return;
    let active = true;
    setMasterGridLoading(true);
    void (async () => {
      try {
        const payload = await api<AnyRow>(`/cba/architecture/master-control/grid?nationalityIds=${encodeURIComponent(requestedMasterNationalityIds.join(','))}`);
        if (!active) return;
        setData((current) => ({ ...(current || {}), ...payload }));
        const refreshedRows = buildRankLevelMasterRows({ ...(data || {}), ...payload });
        // Preserve edits that have not been saved when the Admin changes the
        // nationality filter and the grid fetches a narrower set of columns.
        setRankLevelMasterRows((currentRows) => {
          const currentById = new Map(currentRows.map((row: AnyRow) => [String(row.id), row]));
          return refreshedRows.map((freshRow: AnyRow) => {
            const currentRow = currentById.get(String(freshRow.id));
            if (!currentRow) return freshRow;
            const baseTotals = { ...(freshRow.baseTotals || {}) };
            for (const dirtyKey of masterDirtyNationalityKeys) {
              const [dirtyRankLevelId, nationalityId] = dirtyKey.split('|');
              if (dirtyRankLevelId === String(freshRow.id)) baseTotals[nationalityId] = currentRow.baseTotals?.[nationalityId] ?? '0';
            }
            return {
              ...freshRow,
              baseTotals,
              ...(masterDirtyStandardKeys.has(String(freshRow.id)) ? { standardBaseTotal: currentRow.standardBaseTotal ?? '0' } : {}),
            };
          });
        });
        setMasterGridKey(masterGridRequestKey);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : 'Unable to load Master Control rows.');
      } finally {
        if (active) setMasterGridLoading(false);
      }
    })();
    return () => { active = false; };
  }, [tab, internal, data?.internal, masterGridKey, masterGridRequestKey, masterDirtyNationalityKeys, masterDirtyStandardKeys]);

  const mutate = async (work: () => Promise<unknown>, success: string | ((result: unknown) => string), after?: (result?: unknown) => Promise<unknown>) => {
    setBusy(true); setError('');
    try {
      const result = await work();
      if (after) await after(result);
      announceSuccessMessage(typeof success === 'function' ? success(result) : success);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'The action could not be completed.'); }
    finally { setBusy(false); }
  };

  const updateRankLevelMasterField = (rankLevelId: string, field: string, value: any) => {
    setRankLevelMasterRows((rows) => rows.map((row) => row.id === rankLevelId ? { ...row, [field]: value } : row));
  };

  const updateRankLevelBaseTotal = (rankLevelId: string, nationalityId: string, value: string) => {
    setRankLevelMasterRows((rows) => rows.map((row) => row.id === rankLevelId
      ? { ...row, baseTotals: { ...(row.baseTotals || {}), [nationalityId]: value } } : row));
    setMasterDirtyNationalityKeys((current) => new Set(current).add(`${rankLevelId}|${nationalityId}`));
  };
  const updateRankLevelStandardBaseTotal = (rankLevelId: string, value: string) => {
    setRankLevelMasterRows((rows) => rows.map((row) => row.id === rankLevelId ? { ...row, standardBaseTotal: value } : row));
    setMasterDirtyStandardKeys((current) => new Set(current).add(String(rankLevelId)));
  };

  const saveRankLevelMasterControl = async () => {
    // Persist only edited cells. This keeps a single-cell edit small even when
    // the workspace contains hundreds of Rank-Level / Nationality combinations.
    const dirtyNationalityKeys = [...masterDirtyNationalityKeys];
    const dirtyStandardKeys = [...masterDirtyStandardKeys];
    if (!dirtyNationalityKeys.length && !dirtyStandardKeys.length) {
      announceSuccessMessage('Master Control is already up to date.');
      return;
    }

    const dirtyRows = new Map<string, Record<string, string | number | null>>();
    for (const key of dirtyNationalityKeys) {
      const [rankLevelId, nationalityId] = key.split('|');
      const row = rankLevelMasterRows.find((item) => String(item.id) === rankLevelId);
      if (!row || !activeNationalities.some((item: AnyRow) => String(item.id) === nationalityId)) continue;
      const values = dirtyRows.get(rankLevelId) || {};
      const raw = row.baseTotals?.[nationalityId];
      values[nationalityId] = raw === '' || raw === null || raw === undefined ? '0' : raw;
      dirtyRows.set(rankLevelId, values);
    }
    const baseRows = [...dirtyRows.entries()].map(([rankLevelId, values]) => ({ rankLevelId, values }));
    const standardRows = dirtyStandardKeys.flatMap((rankLevelId) => {
      const row = rankLevelMasterRows.find((item) => String(item.id) === rankLevelId);
      if (!row) return [];
      const raw = row.standardBaseTotal;
      return [{ rankLevelId, baseTotal: raw === '' || raw === null || raw === undefined ? '0' : raw }];
    });
    if (!baseRows.length && !standardRows.length) {
      setMasterDirtyNationalityKeys(new Set());
      setMasterDirtyStandardKeys(new Set());
      return;
    }

    const invalid = baseRows.some((row) => Object.values(row.values).some((value: any) => !Number.isFinite(Number(value)) || Number(value) < 0))
      || standardRows.some((row) => !Number.isFinite(Number(row.baseTotal)) || Number(row.baseTotal) < 0);
    if (invalid) { setError('Enter valid non-negative Base Total amounts. Empty cells are saved as 0.00.'); return; }

    await mutate(
      () => api<AnyRow>('/cba/architecture/base-totals', put({ rows: baseRows, standardRows })),
      (response) => {
        const result = response as AnyRow;
        const drafts = Array.isArray(result?.ordinaryCbaDrafts) ? result.ordinaryCbaDrafts as AnyRow[] : [];
        const created = drafts.filter((item) => item.created).length;
        const refreshed = drafts.filter((item) => !item.created).length;
        return `Master Control saved. ${Number(result?.savedCount || 0).toLocaleString()} value(s) updated. ${created} new CBA Draft(s) created${refreshed ? ` and ${refreshed} existing Draft(s) refreshed` : ''}. Published CBA versions remain unchanged; review and publish the Draft(s) to make the updates partner-visible.`;
      },
      async (response) => {
        const result = response as AnyRow;
        const updatedByLevel = new Map<string, AnyRow[]>();
        for (const item of result.updatedRows || []) {
          const key = String(item.rankLevelId);
          const rows = updatedByLevel.get(key) || [];
          rows.push(item);
          updatedByLevel.set(key, rows);
        }
        // Keep the map value typed as AnyRow: inferring Map from a mapped tuple
        // can widen the value to {} and make standard.baseTotal fail in Next's build.
        const standardByLevel = new Map<string, AnyRow>();
        for (const item of (result.updatedStandardRows || []) as AnyRow[]) {
          standardByLevel.set(String(item.rankLevelId), item);
        }
        setRankLevelMasterRows((current) => current.map((row) => {
          const baseTotals = { ...(row.baseTotals || {}) };
          for (const item of updatedByLevel.get(String(row.id)) || []) baseTotals[String(item.nationalityId)] = item.baseTotal ?? '0.00';
          const standard = standardByLevel.get(String(row.id));
          return { ...row, baseTotals, ...(standard ? { standardBaseTotal: standard.baseTotal ?? '0.00' } : {}) };
        }));
        // Inputs are disabled during the save, so all submitted dirty keys can
        // be cleared safely once the server has committed the canonical rows.
        setMasterDirtyNationalityKeys((current) => new Set([...current].filter((key) => !dirtyNationalityKeys.includes(key))));
        setMasterDirtyStandardKeys((current) => new Set([...current].filter((key) => !dirtyStandardKeys.includes(key))));
        setData((current) => current ? {
          ...current,
          currentMasterControlVersion: result.masterControlVersion
            ? { ...(current.currentMasterControlVersion || {}), ...result.masterControlVersion }
            : current.currentMasterControlVersion,
        } : current);
        // Keep Master Controller selection aligned with the new immutable
        // snapshot. Ordinary CBA versions are not live-refreshed: the server
        // creates/refreshes a Draft and the user reviews it before publication.
        if (selectedVersion?.isMasterControllerCba && result.masterControllerCba?.id) {
          setSelectedVersionId(String(result.masterControllerCba.id));
        }
        // Refresh only the small version-card list on its next visit; the grid
        // remains patched in-place and is not re-downloaded after a save.
        setVersionsLoaded(false);
      },
    );
  };

  const addRankLevel = async (rankId: string, isSingleEntry = false) => {
    const levelLabel = String(rankLevelAddDrafts[rankId] || '').trim();
    if (!isSingleEntry && !levelLabel) { setError('Enter a Level name, or use Add single entry for ranks without levels.'); return; }
    await mutate(() => api(`/cba/architecture/ranks/${rankId}/levels`, json({ levelLabel: isSingleEntry ? null : levelLabel, isSingleEntry, displayOrder: (rankLevelMasterRows.filter((row) => row.rankId === rankId).length) })), isSingleEntry ? 'Single-entry rank created.' : 'Rank Level created and made available in Master Control and every CBA.', async () => {
      await refreshCatalogue(); setRankLevelAddDrafts((current) => ({ ...current, [rankId]: '' }));
    });
  };

  const saveRankLevelDescription = async (row: AnyRow) => {
    await mutate(() => api(`/cba/architecture/rank-levels/${row.id}`, patch({ description: row.description ?? '' })), 'Shared Rank-Level description updated across Rank Register, Master Control and all CBAs.', async () => refreshCatalogue());
  };
  const saveRankLevelLabel = async (row: AnyRow) => {
    if (row.isSingleEntry) return;
    await mutate(() => api(`/cba/architecture/rank-levels/${row.id}`, patch({ levelLabel: row.levelLabel ?? '' })), 'Level name updated across Master Control and every CBA.', async () => refreshCatalogue());
  };

  const reorderRank = async (rankId: string, direction: -1 | 1) => {
    const ordered = [...(data?.ranks || [])].sort((a: AnyRow, b: AnyRow) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0) || String(a.name).localeCompare(String(b.name)));
    const index = ordered.findIndex((rank: AnyRow) => rank.id === rankId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ordered.length) return;
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    await mutate(() => api('/cba/ranks/reorder', put({ rankIds: ordered.map((rank: AnyRow) => rank.id) })), 'Rank display order updated.', async () => refreshCatalogue());
  };

  const reorderRankLevel = async (rankLevelId: string, direction: -1 | 1) => {
    const row = rankLevelMasterRows.find((item: AnyRow) => item.id === rankLevelId);
    if (!row) return;
    const siblings = rankLevelMasterRows.filter((item: AnyRow) => item.rankId === row.rankId).sort((a: AnyRow, b: AnyRow) => Number(a.displayOrder || 0) - Number(b.displayOrder || 0));
    const index = siblings.findIndex((item: AnyRow) => item.id === rankLevelId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= siblings.length) return;
    [siblings[index], siblings[target]] = [siblings[target], siblings[index]];
    await mutate(async () => {
      for (let order = 0; order < siblings.length; order += 1) {
        await api(`/cba/architecture/rank-levels/${siblings[order].id}`, patch({ displayOrder: order }));
      }
    }, 'Rank-Level order updated in Master Control and every CBA.', async () => refreshCatalogue());
  };

  const setRankLevelActive = async (row: AnyRow, isActive: boolean) => {
    await mutate(() => api(`/cba/architecture/rank-levels/${row.id}`, patch({ isActive })), isActive ? 'Rank Level activated.' : 'Rank Level deactivated. Historical values have been retained.', async () => refreshCatalogue());
  };

  const removeRankLevel = async (row: AnyRow) => {
    if (!window.confirm(`Delete ${row.rankName} · ${row.levelLabel || 'Single entry'}? Used Rank-Level records cannot be deleted.`)) return;
    await mutate(() => api(`/cba/architecture/rank-levels/${row.id}`, { method: 'DELETE' }), 'Unused Rank-Level deleted.', async () => refreshCatalogue());
  };

  const addBaseTotalToDraft = () => {
    const { rankLevelId, nationalityId, baseTotal } = baseTotalAddDraft;
    if (!rankLevelId || !nationalityId || baseTotal.trim() === '' || !Number.isFinite(Number(baseTotal)) || Number(baseTotal) < 0) {
      setError('Choose a Rank-Level and nationality, then enter a valid Base Total. Use 0 only when zero is the actual amount.'); return;
    }
    updateRankLevelBaseTotal(rankLevelId, nationalityId, Number(baseTotal).toFixed(2));
    setBaseTotalAddOpen(false);
    setError('');
    announceSuccessMessage('Base Total added to the Master Control draft. Click Save Master Control to persist it.');
  };

  const exportMasterControlCsv = () => {
    const columns = masterVisibleNationalities;
    const quote = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const rows = [['Rank', 'Level', 'Description', 'BASE (TOTAL)', ...columns.map((item: AnyRow) => item.label)]];
    rankLevelMasterRows.filter((row: AnyRow) => row.isActive && activeRanks.some((rank: AnyRow) => rank.id === row.rankId)).forEach((row: AnyRow) => rows.push([row.rankName, row.isSingleEntry ? '' : row.levelLabel, row.description || '', row.standardBaseTotal ?? '', ...columns.map((item: AnyRow) => row.baseTotals?.[item.id] ?? '')]));
    const csv = '\ufeff' + rows.map((row) => row.map(quote).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'Master-Control-Base-Totals.csv'; document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    announceSuccessMessage('Visible Master Control nationality columns exported to CSV.');
  };

  const reportVersions = reportNationalityId
    ? versions.filter((version: AnyRow) => (version.nationalityIds || []).includes(reportNationalityId))
    : versions;

  const downloadReportFile = async (version: AnyRow, format: 'csv' | 'pdf', reportKind: 'cba' | 'wage') => {
    if (format === 'pdf' && !canAdminister) return;
    const assignedNationalityIds: string[] = version.nationalityIds || [];
    if (reportNationalityId && !assignedNationalityIds.includes(reportNationalityId)) {
      setError('The selected report nationality is not assigned to this CBA version. Choose a matching version or clear the nationality filter.');
      return;
    }
    const nationalityId = reportNationalityId || assignedNationalityIds[0];
    if (!nationalityId) { setError('This CBA version has no linked nationality for reporting.'); return; }
    setReportBusyId(`${version.id}:${reportKind}:${format}`); setError('');
    try {
      const path = reportKind === 'cba'
        ? `/cba/architecture/versions/${version.id}/cba-table.${format}?nationalityIds=${encodeURIComponent(nationalityId)}`
        : `/cba/architecture/versions/${version.id}/wage-report.pdf?nationalityIds=${encodeURIComponent(nationalityId)}`;
      const response = await fetch(`${API}${path}`, { credentials: 'include', cache: 'no-cache' });
      if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.message || 'Unable to generate report.'); }
      const blob = await response.blob(); const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `${String(version.title || 'CBA').replace(/[^a-z0-9-_]+/gi, '-')}-v${version.versionNumber}-${reportKind}.${format}`; document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      announceSuccessMessage(`${reportKind === 'cba' ? 'Full CBA' : 'Total Wage'} ${format.toUpperCase()} report generated.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to generate report.'); }
    finally { setReportBusyId(''); }
  };

  const downloadWorkspaceBackup = async () => {
    setBusy(true); setError('');
    try {
      const snapshot = await api<AnyRow>('/cba/architecture');
      const fullVersions = await Promise.all((snapshot.versions || []).map(async (version: AnyRow) => {
        try { return await api(`/cba/architecture/versions/${version.id}`); }
        catch { return { ...version, detailUnavailable: true }; }
      }));
      const backup = { schemaVersion: 2, exportedAt: new Date().toISOString(), portalVersion: '0.7.9.79', catalogue: { ranks: snapshot.ranks || [], rankLevels: snapshot.rankLevels || [], nationalities: snapshot.nationalities || [] }, masterControlBaseTotals: snapshot.masterControlBaseTotals || [], cbaVersions: fullVersions, initialLoad: snapshot.initialLoad || null };
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `seaspan-wage-configuration-backup-${dateOnly(new Date())}.json`; document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      announceSuccessMessage('Wage configuration backup downloaded.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to create a backup.'); }
    finally { setBusy(false); }
  };

  const saveMaster = async () => {
    const hasInvalidNationalityWage = masterRows.some((row) => activeNationalities.some((nationality: AnyRow) => {
      const draft = nationalityWageDrafts[`${row.id}|${nationality.id}`];
      return draft !== undefined && draft.trim() !== '' && (!Number.isFinite(Number(draft)) || Number(draft) < 0);
    }));
    if (hasInvalidNationalityWage) { setError('Enter a valid non-negative wage or leave a nationality wage blank to mark it unavailable.'); return; }
    const rates = masterRows.map((row) => ({
      rankId: row.rankId, levelId: row.levelId, experience: String(row.experience || '').trim(),
      experienceBandId: row.experienceBandId || undefined,
      baseWage: String(row.baseWage), currency: row.currency || 'USD', isActive: row.isActive !== false,
      adjustments: activeNationalities.map((nationality: AnyRow) => {
        const draft = nationalityWageDrafts[`${row.id}|${nationality.id}`];
        const isAvailable = draft === undefined ? row.availability?.[nationality.id] !== false : draft.trim() !== '';
        const adjustment = !isAvailable ? String(row.adjustments?.[nationality.id] ?? '0') : draft === undefined ? String(row.adjustments?.[nationality.id] ?? '0') : (Number(draft) - Number(row.baseWage || 0)).toFixed(2);
        return { nationalityId: nationality.id, adjustment, isAvailable };
      }),
    }));
    await mutate(() => api('/cba/architecture/master-control', put({ rates })), 'Master Control rates saved. ', async () => refreshMasterControlGrid());
  };

  const updateNationalityBaseWage = (rowId: string, nationalityId: string, enteredWage: string) => {
    setNationalityWageDrafts((drafts) => ({ ...drafts, [`${rowId}|${nationalityId}`]: enteredWage }));
  };

  const addMasterRow = () => {
    const experience = newMasterRow.experience.trim().replace(/\s+/g, ' ');
    if (!newMasterRow.rankId || !newMasterRow.levelId || !experience) { setError('Select a Rank and Level, then enter an Experience / Description.'); return; }
    if (masterRows.some((row) => row.rankId === newMasterRow.rankId && row.levelId === newMasterRow.levelId && String(row.experience || '').trim().toLowerCase() === experience.toLowerCase())) { setError('This Rank + Level + Experience combination already exists.'); return; }
    const rank = data?.ranks.find((item: AnyRow) => item.id === newMasterRow.rankId);
    const level = data?.levels.find((item: AnyRow) => item.id === newMasterRow.levelId);
    setMasterRows((rows) => [...rows, { id: `new-${Date.now()}`, rankId: newMasterRow.rankId, rankName: rank?.name || '', levelId: newMasterRow.levelId, level: level?.label || '', experience, baseWage: newMasterRow.baseWage, currency: newMasterRow.currency, isActive: true, adjustments: Object.fromEntries(activeNationalities.map((item: AnyRow) => [item.id, '0'])), availability: Object.fromEntries(activeNationalities.map((item: AnyRow) => [item.id, true])) }]);
  };

  const previewMasterControlWorkbook = async () => {
    if (!masterImportFile) { setError('Choose an Excel workbook first.'); return; }
    setBusy(true); setError('');
    try {
      const form = new FormData(); form.append('file', masterImportFile);
      const preview = await api<AnyRow>('/cba/architecture/master-control/import/preview', { method: 'POST', body: form });
      setMasterImportPreview(preview);
      const nextMappings: Record<string, string> = {};
      if (preview.format === 'nationality-sheets') {
        for (const sheet of (preview.sheets || [])) {
          const match = activeNationalities.find((nationality: AnyRow) => nationalityKey(nationality.label) === nationalityKey(sheet.suggestedNationality));
          if (match) nextMappings[sheet.sheetName] = match.id;
        }
      }
      setMasterImportMappings(nextMappings);
      const base = activeNationalities.find((nationality: AnyRow) => nationalityKey(nationality.label) === 'india') || activeNationalities.find((nationality: AnyRow) => Object.values(nextMappings).includes(nationality.id));
      setMasterImportBaseNationality(base?.id || '');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to preview the Master Control workbook.'); }
    finally { setBusy(false); }
  };

  const commitMasterControlWorkbook = async () => {
    if (!masterImportFile || !masterImportPreview) return;
    if (masterImportPreview.format === 'nationality-sheets') {
      const mapped = Object.values(masterImportMappings).filter(Boolean);
      if (!mapped.length) { setError('Assign at least one worksheet to a nationality.'); return; }
    }
    setBusy(true); setError('');
    try {
      const form = new FormData(); form.append('file', masterImportFile);
      form.append('metadata', JSON.stringify({ autoCreateRanks: false, baseNationalityId: masterImportBaseNationality || undefined, sheetMappings: masterImportMappings }));
      const result = await api<AnyRow>('/cba/architecture/master-control/import/commit', { method: 'POST', body: form });
      announceSuccessMessage(result.message || `${result.importedCount} Master Control rows imported.`);
      setMasterImportOpen(false); setMasterImportFile(null); setMasterImportPreview(null); setMasterImportMappings({});
      await refreshMasterControlGrid();
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to import Master Control workbook.'); }
    finally { setBusy(false); }
  };

  const openMuiSampleImport = async () => {
    setMuiSampleOpen(true);
    setMuiSamplePreview(null);
    setError('');
    setBusy(true);
    try {
      const preview = await api<AnyRow>('/cba/architecture/initial-load/preview');
      setMuiSamplePreview(preview);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to read the bundled MUI sample workbook data.');
    } finally { setBusy(false); }
  };

  const importFullMuiSample = async () => {
    setBusy(true); setError('');
    try {
      const result = await api<AnyRow>('/cba/architecture/initial-load/import', json({}));
      setMuiSampleOpen(false);
      setMuiSamplePreview(null);
      const [catalogue, payload] = await Promise.all([refreshCatalogue(), refreshVersions()]);
      const importedVersion = (payload.versions || []).find((version: AnyRow) => String(version.title || '').includes('Singapore Flag'))
        || (payload.versions || []).find((version: AnyRow) => String(version.title || '').includes('Filipino Officers CBA'));
      if (importedVersion) setSelectedVersionId(importedVersion.id);
      setSelectedNationalities(null); setSelectedRanks([]); setSelectedLevels([]);
      setTab('wage-scale');
      announceSuccessMessage(`Initial load completed: ${result.insertedRankLevels} Rank-Level entries, ${result.insertedBaseTotals} Base Totals, ${result.importedCbas} CBA drafts and ${result.importedComponents} fixed components. Existing Base Totals preserved: ${result.skippedBaseTotals}.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to import the complete MUI sample.'); }
    finally { setBusy(false); }
  };

  const openEditor = async (versionId: string) => {
    if (selectedVersionId !== versionId) {
      setDetail(null);
      setDetailLoading(Boolean(versionId));
    }
    setSelectedVersionId(versionId);
    setCbaEditorTab('schedule');
    setEditing(true);
    setTab('cbas');
  };

  const runCbaVersionComparison = async (fromId: string, toId: string) => {
    if (!toId) return;
    setComparisonLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ toVersionId: toId });
      if (fromId) params.set('fromVersionId', fromId);
      const comparison = await api<AnyRow>(`/cba/architecture/version-comparison?${params.toString()}`);
      setCbaVersionComparison(comparison);
      setCollapsedChangeGroups({});
    } catch (caught) {
      setCbaVersionComparison(null);
      setError(caught instanceof Error ? caught.message : 'Unable to compare CBA versions.');
    } finally { setComparisonLoading(false); }
  };

  const loadCbaVersionHistory = async (cbaId: string, preferredVersionId?: string) => {
    if (!cbaId) return;
    setCbaVersionHistoryOpen(true);
    setCbaVersionHistoryLoading(true);
    setCbaVersionComparison(null);
    setComparisonFilters({ rank: '', level: '', component: '', nationality: '' });
    setChangedValuesOnly(true);
    setError('');
    try {
      const history = await api<AnyRow>(`/cba/architecture/cbas/${cbaId}/version-history`);
      const rows: AnyRow[] = history.versions || [];
      setCbaVersionHistory(history);
      const sorted = [...rows].sort((a, b) => Number(a.versionNumber) - Number(b.versionNumber));
      const target = sorted.find((item) => String(item.id) === String(preferredVersionId)) || sorted[sorted.length - 1];
      const targetIndex = target ? sorted.findIndex((item) => String(item.id) === String(target.id)) : -1;
      const from = targetIndex > 0 ? sorted[targetIndex - 1] : null;
      setCompareToVersionId(target?.id || '');
      setCompareFromVersionId(from?.id || '');
      if (target?.id) await runCbaVersionComparison(from?.id || '', target.id);
    } catch (caught) {
      setCbaVersionHistory(null);
      setError(caught instanceof Error ? caught.message : 'Unable to load CBA version history.');
    } finally { setCbaVersionHistoryLoading(false); }
  };

  const compareHistoryVersion = async (targetVersionId: string) => {
    const rows: AnyRow[] = cbaVersionHistory?.versions || [];
    const sorted = [...rows].sort((a, b) => Number(a.versionNumber) - Number(b.versionNumber));
    const index = sorted.findIndex((item) => String(item.id) === String(targetVersionId));
    const from = index > 0 ? sorted[index - 1] : null;
    setCompareFromVersionId(from?.id || '');
    setCompareToVersionId(targetVersionId);
    await runCbaVersionComparison(from?.id || '', targetVersionId);
  };

  const downloadCbaVersionComparison = async (format: 'csv' | 'pdf') => {
    if ((format === 'pdf' && !canAdminister) || !compareToVersionId || !cbaVersionComparison || cbaVersionComparison.initialVersion) return;
    setBusy(true);
    setError('');
    try {
      const params = new URLSearchParams({ toVersionId: compareToVersionId, changedValuesOnly: String(changedValuesOnly) });
      if (compareFromVersionId) params.set('fromVersionId', compareFromVersionId);
      if (comparisonFilters.rank) params.set('rank', comparisonFilters.rank);
      if (comparisonFilters.level) params.set('level', comparisonFilters.level);
      if (comparisonFilters.component) params.set('component', comparisonFilters.component);
      if (comparisonFilters.nationality) params.set('nationality', comparisonFilters.nationality);
      const endpoint = `/cba/architecture/version-comparison.${format}?${params.toString()}`;
      const response = await fetch(`${API}${endpoint}`, { credentials: 'include', cache: 'no-cache' });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || `Unable to download comparison (${response.status}).`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `CBA-Version-Comparison.${format}`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      announceSuccessMessage(`Version comparison ${format.toUpperCase()} exported.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to export version comparison.'); }
    finally { setBusy(false); }
  };

  const openMasterControlHistory = async () => {
    setMasterControlHistoryOpen(true);
    setMasterControlHistoryLoading(true);
    setMasterControlHistorySnapshot(null);
    setMasterControlComparison(null);
    setError('');
    try {
      const history = await api<AnyRow[]>('/cba/architecture/master-control/versions');
      const rows = Array.isArray(history) ? history : [];
      setMasterControlHistory(rows);
      setMasterControlCompareToId(rows[0]?.id || '');
      setMasterControlCompareFromId(rows[1]?.id || '');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to load Master Control version history.');
    } finally {
      setMasterControlHistoryLoading(false);
    }
  };

  const previewMasterControlVersion = async (versionId: string) => {
    setMasterControlHistoryLoading(true);
    setError('');
    try {
      const snapshot = await api<AnyRow>(`/cba/architecture/master-control/versions/${versionId}`);
      setMasterControlHistorySnapshot(snapshot);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to load this Master Control snapshot.');
    } finally {
      setMasterControlHistoryLoading(false);
    }
  };

  const runMasterControlVersionComparison = async (fromVersionId: string, toVersionId: string) => {
    if (!fromVersionId || !toVersionId) {
      setError('Select both a From version and a To version before comparing.');
      return;
    }
    setMasterControlComparisonLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ fromVersionId, toVersionId });
      const comparison = await api<AnyRow>(`/cba/architecture/master-control/version-comparison?${params.toString()}`);
      setMasterControlComparison(comparison);
      setMasterControlHistorySnapshot(null);
    } catch (caught) {
      setMasterControlComparison(null);
      setError(caught instanceof Error ? caught.message : 'Unable to compare Master Control versions.');
    } finally {
      setMasterControlComparisonLoading(false);
    }
  };

  const compareMasterControlVersionWithPrevious = async (versionId: string) => {
    const index = masterControlHistory.findIndex((item: AnyRow) => String(item.id) === String(versionId));
    const older = masterControlHistory[index + 1];
    const target = masterControlHistory[index];
    if (!older || !target) {
      setError('The first Master Control version has no earlier snapshot to compare.');
      return;
    }
    setMasterControlCompareFromId(older.id);
    setMasterControlCompareToId(target.id);
    await runMasterControlVersionComparison(older.id, target.id);
  };

  const requestDeleteMasterControlVersion = (version: AnyRow) => {
    if (!version?.id || !version.canDelete || !canAdministerView) return;
    setDeleteConfirm({ kind: 'master-version', id: version.id, text: '', expected: `DELETE MC v${version.versionNumber}` });
  };

  const openMasterControllerCba = async () => {
    setBusy(true);
    setError('');
    try {
      let refreshed = await refreshVersions();
      let version = [...(refreshed?.versions || [])].filter((item: AnyRow) => item.isMasterControllerCba)
        .sort((a: AnyRow, b: AnyRow) => Number(b.versionNumber) - Number(a.versionNumber))[0];
      if (!version) {
        await api('/cba/architecture/master-control/controller-cba/sync', json({}));
        refreshed = await refreshVersions();
        version = (refreshed?.versions || []).find((item: AnyRow) => item.isMasterControllerCba);
      }
      if (!version?.id) throw new Error('Master Controller CBA is not available yet. Save Master Control or run Sync to create it.');
      await openEditor(String(version.id));
      setCbaEditorTab('access');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to open Master Controller CBA.');
    } finally {
      setBusy(false);
    }
  };

  const createCba = async (event: FormEvent) => {
    event.preventDefault();
    const componentNames = [...new Set(componentNamesText.split(/[;,\n]+/).map((name) => name.trim()).filter(Boolean))];
    if (!newCba.cloneFromVersionId && !componentNames.length) { setError('Enter at least one fixed wage component or choose a source CBA to copy.'); return; }
    if (componentNames.length > 24) { setError('A CBA can contain at most 24 fixed components.'); return; }
    if (componentNames.some((name) => name.toLowerCase() === 'supplementary allowance')) { setError('Supplementary Allowance is a locked system component and is added automatically.'); return; }
    await mutate(async () => {
      const created = await api<AnyRow>('/cba/architecture/cbas', json({ ...newCba, effectiveTo: newCba.effectiveTo || undefined, componentNames: newCba.cloneFromVersionId ? undefined : componentNames, cloneFromVersionId: newCba.cloneFromVersionId || undefined }));
      const createdDetail = await api<AnyRow>(`/cba/architecture/versions/${created.versionId}`);
      setSelectedVersionId(created.versionId); setDetail(createdDetail); setCbaDisplayNationalityId(createdDetail.nationalities?.[0]?.id || newCba.nationalityIds[0] || ''); setCbaEditorTab('schedule'); setEditing(true); setTab('cbas'); setCreateOpen(false);
      await refreshVersions();
    }, 'CBA draft created successfully.');
  };

  const previewArchitectureWorkbook = async () => {
    if (!importFile) { setError('Choose an Excel .xlsx workbook before previewing.'); return; }
    await mutate(async () => {
      const body = new FormData();
      body.append('file', importFile);
      const preview = await api<AnyRow>('/cba/architecture/import/preview', { method: 'POST', body });
      setImportPreview(preview);
      const firstSheet: AnyRow | undefined = preview.sheets?.[0];
      setImportSheetName(firstSheet?.sheetName || '');
      const hints = (firstSheet?.suggestedNationalities || []).map((label: string) =>
        activeNationalities.find((item: AnyRow) => nationalityKey(item.label) === nationalityKey(label))?.id,
      ).filter(Boolean);
      setImportForm((current) => ({
        ...current,
        title: firstSheet?.titleSuggestion || current.title || importFile.name.replace(/\.xlsx?$/i, ''),
        currency: firstSheet?.currencySuggestion || 'USD',
        nationalityIds: hints,
      }));
    }, 'Excel workbook preview generated.');
  };

  const changeImportSheet = (sheetName: string) => {
    setImportSheetName(sheetName);
    const sheet = importSheets.find((item: AnyRow) => item.sheetName === sheetName);
    const hints = (sheet?.suggestedNationalities || []).map((label: string) =>
      activeNationalities.find((item: AnyRow) => nationalityKey(item.label) === nationalityKey(label))?.id,
    ).filter(Boolean);
    setImportForm((current) => ({
      ...current,
      title: sheet?.titleSuggestion || current.title,
      currency: sheet?.currencySuggestion || current.currency,
      nationalityIds: hints,
    }));
  };

  const commitArchitectureImport = async () => {
    if (!importFile || !selectedImportSheet) { setError('Preview an Excel workbook and select a worksheet first.'); return; }
    if (!importForm.title.trim()) { setError('Enter a CBA title for the imported wage schedule.'); return; }
    if (!importForm.nationalityIds.length) { setError('Select at least one registered nationality for this CBA.'); return; }
    if (selectedImportSheet.conflicts?.length) { setError('This worksheet has fixed component values that vary between levels. Resolve the conflicts in Excel before importing a rank-only schedule.'); return; }
    await mutate(async () => {
      const body = new FormData();
      body.append('file', importFile);
      body.append('metadata', JSON.stringify({
        sheetName: selectedImportSheet.sheetName,
        title: importForm.title.trim(),
        agreementReference: importForm.agreementReference.trim(),
        effectiveFrom: importForm.effectiveFrom,
        effectiveTo: importForm.effectiveTo || undefined,
        currency: importForm.currency.toUpperCase(),
        nationalityIds: importForm.nationalityIds,
        autoCreateRanks: false,
      }));
      const created = await api<AnyRow>('/cba/architecture/import/commit', { method: 'POST', body });
      await refreshVersions();
      setSelectedVersionId(created.versionId);
      const loaded = await api<AnyRow>(`/cba/architecture/versions/${created.versionId}`);
      setDetail(loaded);
      setEditing(true);
      setCbaEditorTab('schedule');
      setTab('cbas');
      setImportPreview(null);
      setImportOpen(false);
      setImportFile(null);
      setImportSheetName('');
    }, 'CBA imported as a draft. Review the rank amounts, nationalities and partner access before publishing.');
  };

  const saveCbaDraft = async () => {
    if (!detail) return;
    const components = (detail.components || []).filter((item: AnyRow) => !item.isSystemLocked).map((item: AnyRow, index: number) => ({ code: item.code, name: item.name, sortOrder: index }));
    const rankLevels = (detail.rankLevels || []).map((level: AnyRow) => ({
      rankLevelId: level.id,
      amounts: Object.fromEntries(components.map((component: AnyRow) => { const value = level.amounts?.[component.code]; return [component.code, value === null || value === undefined || String(value).trim() === '' ? '0.00' : value]; })),
    }));
    const payload = { title: detail.title, agreementReference: detail.agreementReference || '', flag: detail.flag || '', notes: detail.notes || '', effectiveFrom: detail.effectiveFrom, effectiveTo: detail.effectiveTo || undefined, currency: detail.currency, nationalityIds: detail.nationalityIds, components, rankLevels };
    setBusy(true); setError('');
    try {
      let saved: AnyRow;
      try {
        saved = await api(`/cba/architecture/versions/${detail.id}`, put(payload));
      } catch (caught) {
        const problem = (caught as AnyRow)?.payload?.message;
        if (problem?.code !== 'NEGATIVE_SUPPLEMENTARY_ALLOWANCE') throw caught;
        const negativeRows = Array.isArray(problem.negativeRows) ? problem.negativeRows : [];
        const sample = negativeRows.slice(0, 5).map((item: AnyRow) => `${item.rankLevelId}: Base ${item.baseTotal}, fixed ${item.fixedTotal}, Supplementary ${item.supplementaryAllowance}`).join('\n');
        const confirmed = window.confirm(`${negativeRows.length} Rank-Level / Nationality calculation(s) produce a negative Supplementary Allowance. Review the amounts before continuing.\n\n${sample}${negativeRows.length > 5 ? '\n…' : ''}\n\nSave this Draft with the warning?`);
        if (!confirmed) throw new Error('Save cancelled. Correct the fixed components or Base Total before saving.');
        saved = await api(`/cba/architecture/versions/${detail.id}`, put({ ...payload, confirmNegative: true }));
      }
      setDetail(saved);
      setData((current) => current ? ({
        ...current,
        versions: (current.versions || []).map((item: AnyRow) => String(item.id) === String(saved.id)
          ? { ...item, title: saved.title ?? item.title, agreementReference: saved.agreementReference ?? item.agreementReference, flag: saved.flag ?? item.flag, effectiveFrom: saved.effectiveFrom ?? item.effectiveFrom, effectiveTo: saved.effectiveTo ?? item.effectiveTo, currency: saved.currency ?? item.currency, nationalityIds: saved.nationalityIds ?? item.nationalityIds, status: saved.status ?? item.status }
          : item),
      }) : current);
      announceSuccessMessage('CBA Rank-Level components saved. Supplementary Allowance is calculated using this CBA version’s saved Base Total snapshot.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to save the CBA schedule.'); }
    finally { setBusy(false); }
  };

  const submitForReview = async () => {
    if (!detail) return;
    await mutate(() => api(`/cba/versions/${detail.id}/submit`, { method: 'POST', body: JSON.stringify({}) }), 'CBA submitted for review.', async () => { await refreshVersions(); await loadVersion(detail.id); });
  };
  const approve = async () => {
    if (!detail) return;
    await mutate(() => api(`/cba/versions/${detail.id}/approve`, json({ reviewNotes: 'Approved in Wage Scale workspace.' })), 'CBA approved.', async () => { await refreshVersions(); await loadVersion(detail.id); });
  };
  const publish = async () => {
    if (!detail) return;
    await mutate(
      () => api<AnyRow>(`/cba/versions/${detail.id}/publish`, { method: 'POST', body: JSON.stringify({}) }),
      (result) => {
        const published = result as AnyRow;
        if (published.partnerVisibility === 'scheduled') return `CBA published and scheduled. Partner visibility starts on ${published.partnerVisibilityStartsOn || published.effectiveFrom}.`;
        if (published.partnerVisibility === 'expired') return 'CBA published, but its effective period has ended; it will not appear in partner views.';
        return 'CBA published successfully and is effective for assigned Manning Partners.';
      },
      async () => { await refreshVersions(); await loadVersion(detail.id); setEditing(false); },
    );
  };
  const saveAccess = async () => {
    if (!detail) return;
    const partnerScopesPayload = Object.entries(partnerScopes).filter(([, scope]) => scope.all || scope.ids.length > 0).map(([organisationId, scope]) => ({ organisationId: orgKey(organisationId), nationalityIds: scope.all ? null : [...new Set(scope.ids)], componentIds: scope.componentsAll ? null : [...new Set(scope.componentIds)] }));
    await mutate(() => api(`/cba/versions/${detail.id}/access`, put({ partnerScopes: partnerScopesPayload })), 'Manning Partner nationality and wage component access updated.', async () => loadVersion(detail.id));
  };
  const revokeAllPartnerAccess = async (version: AnyRow) => {
    if (!version?.id || version.status !== 'published') return;
    const confirmed = window.confirm(`Revoke access to ${version.title} v${version.versionNumber} for every Manning Partner? The published version will remain in history, but no partner will be able to open it.`);
    if (!confirmed) return;
    await mutate(
      () => api(`/cba/versions/${version.id}/access`, put({ partnerScopes: [] })),
      'All Manning Partner access has been revoked for this published version. The version and its audit history remain unchanged.',
      async () => { await refreshVersions(); if (selectedVersionId === version.id) await loadVersion(version.id); },
    );
  };

  const createDraftFromVersion = (source: AnyRow) => {
    setVersionSourceDraft(source);
    setVersionEffectiveFromDraft(dateOnly(new Date()));
    setVersionEffectiveToDraft('');
    setError('');
  };
  const commitDraftFromVersion = async () => {
    if (!versionSourceDraft || !versionEffectiveFromDraft) { setError('Choose an effective date for the new CBA version.'); return; }
    if (versionEffectiveToDraft && versionEffectiveToDraft < versionEffectiveFromDraft) { setError('Effective-to date cannot be earlier than effective-from date.'); return; }
    const source = versionSourceDraft;
    await mutate(async () => {
      const created = await api<AnyRow>(`/cba/masters/${source.cbaId}/versions`, json({
        effectiveFrom: versionEffectiveFromDraft, effectiveTo: versionEffectiveToDraft || undefined,
        currency: source.currency || 'USD', cloneFromVersionId: source.id,
      }));
      const cloned = await api<AnyRow>(`/cba/architecture/versions/${created.id}`);
      await refreshVersions();
      setSelectedVersionId(created.id);
      setDetail(cloned);
      setEditing(true);
      setCbaEditorTab('schedule');
      setTab('cbas');
      setVersionSourceDraft(null);
    }, 'A new editable version was created under the same CBA. The source version remains unchanged and is preserved in Version History.');
  };
  const createNewVersion = async () => {
    if (!detail) return;
    await createDraftFromVersion(detail);
  };

  const addComponent = () => {
    const name = componentNameDraft.trim();
    const initialText = componentStartingValueDraft.trim();
    if (!name) { setError('Enter a wage component name before adding it.'); return; }
    if (name.toLowerCase() === 'supplementary allowance') { setError('Supplementary Allowance is a locked system component and cannot be added manually.'); return; }
    if (initialText && (!/^\d+(?:\.\d{1,2})?$/.test(initialText) || Number(initialText) < 0)) { setError('Starting value must be a non-negative amount with up to 2 decimal places.'); return; }
    if ((detail?.components || []).some((item: AnyRow) => item.name.toLowerCase() === name.toLowerCase())) { setError('This component already exists.'); return; }
    const code = name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!code || (detail?.components || []).some((item: AnyRow) => item.code === code)) { setError('This component name produces a duplicate component code.'); return; }
    const fixed = (detail?.components || []).filter((item: AnyRow) => !item.isSystemLocked);
    if (fixed.length >= 24) { setError('A CBA can contain at most 24 fixed wage components.'); return; }
    const component = { code, name, sortOrder: fixed.length, isSystemLocked: false };
    const startValue = initialText === '' ? '0.00' : Number(initialText).toFixed(2);
    const insertAt = componentInsertAfterCode ? Math.max(0, fixed.findIndex((item: AnyRow) => item.code === componentInsertAfterCode) + 1) : fixed.length;
    const nextFixed = [...fixed];
    nextFixed.splice(insertAt, 0, component);
    setDetail((current: AnyRow) => ({
      ...current,
      components: [...nextFixed.map((item: AnyRow, sortOrder: number) => ({ ...item, sortOrder })), ...(current.components || []).filter((item: AnyRow) => item.isSystemLocked)],
      rankLevels: (current.rankLevels || []).map((level: AnyRow) => ({ ...level, amounts: { ...(level.amounts || {}), [code]: startValue } })),
    }));
    setComponentNameDraft(''); setComponentStartingValueDraft(''); setComponentInsertAfterCode(''); setError('');
  };
  const updateComponentName = (code: string, name: string) => {
    setDetail((current: AnyRow) => ({ ...current, components: (current.components || []).map((item: AnyRow) => item.code === code && !item.isSystemLocked ? { ...item, name } : item) }));
  };
  const removeComponent = (code: string) => setDetail((current: AnyRow) => ({ ...current, components: current.components.filter((item: AnyRow) => item.code !== code || item.isSystemLocked), rankLevels: (current.rankLevels || []).map((level: AnyRow) => { const amounts = { ...(level.amounts || {}) }; delete amounts[code]; return { ...level, amounts }; }) }));
  const moveComponent = (code: string, direction: -1 | 1) => setDetail((current: AnyRow) => {
    const fixed = (current.components || []).filter((item: AnyRow) => !item.isSystemLocked);
    const index = fixed.findIndex((item: AnyRow) => item.code === code);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= fixed.length) return current;
    [fixed[index], fixed[nextIndex]] = [fixed[nextIndex], fixed[index]];
    return { ...current, components: [...fixed.map((item: AnyRow, sortOrder: number) => ({ ...item, sortOrder })), ...(current.components || []).filter((item: AnyRow) => item.isSystemLocked)] };
  });

  const toggleSet = (current: string[], setter: (value: string[]) => void, value: string) => setter(current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
  const toggleTotalWageFilterSelection = (
    current: string[] | null,
    setter: (value: string[] | null) => void,
    value: string,
    allValues: string[],
  ) => {
    const selected = current === null ? allValues : current;
    const next = selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value];
    setter(next.length === allValues.length ? null : next);
  };
  const report = async () => {
    if (!canAdminister || !selectedVersionId) return;
    setBusy(true); setError('');
    try {
      const params = new URLSearchParams();
      const reportAllowedNationalities = previewPartnerOrgId ? previewNationalityIds : [];
      const reportNationalityIds = previewPartnerOrgId
        ? (selectedNationalities === null ? reportAllowedNationalities : selectedNationalities.filter((id: string) => reportAllowedNationalities.includes(id)))
        : (selectedNationalities === null ? [] : selectedNationalities);
      if (previewPartnerOrgId && !reportNationalityIds.length) throw new Error('Select at least one permitted nationality before exporting.');
      if (!previewPartnerOrgId && selectedNationalities !== null && !selectedNationalities.length) throw new Error('Select at least one nationality before exporting.');
      if (reportNationalityIds.length) params.set('nationalityIds', reportNationalityIds.join(','));
      if (selectedRanks !== null) params.set('rankIds', selectedRanks.join(',') || '__none__');
      if (selectedLevels !== null) params.set('levelKeys', selectedLevels.join(',') || '__none__');
      if (selectedExperiences.length) params.set('experienceIds', selectedExperiences.join(','));
      const response = await fetch(`${API}/cba/architecture/versions/${selectedVersionId}/wage-report.pdf?${params}`, { credentials: 'include', cache: 'no-cache' });
      if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.message || 'Unable to generate the Wage Table PDF.'); }
      const blob = await response.blob(); const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `${(selectedVersion?.title || 'wage-table').replace(/[^a-z0-9-_]+/gi, '-')}-wage-table.pdf`; document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
      announceSuccessMessage('Filtered Wage Table PDF generated.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to generate PDF.'); }
    finally { setBusy(false); }
  };

  const downloadCbaTable = async (format: 'csv' | 'pdf') => {
    if ((format === 'pdf' && !canAdminister) || !selectedVersionId || !cbaDisplayNationalityId || previewPartnerOrgId) return;
    setBusy(true); setError('');
    try {
      const query = new URLSearchParams({ nationalityId: cbaDisplayNationalityId });
      const response = await fetch(`${API}/cba/architecture/versions/${selectedVersionId}/cba-table.${format}?${query.toString()}`, { credentials: 'include', cache: 'no-cache' });
      if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.message || `Unable to generate CBA ${format.toUpperCase()}.`); }
      const blob = await response.blob(); const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `${(detail?.title || 'CBA').replace(/[^a-z0-9-_]+/gi, '-')}-v${detail?.versionNumber || 1}-components.${format}`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
      announceSuccessMessage(`Complete CBA component table ${format.toUpperCase()} generated.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : `Unable to generate CBA ${format.toUpperCase()}.`); }
    finally { setBusy(false); }
  };


  const saveCatalog = async (kind: 'nationality' | 'level' | 'experience', label: string) => {
    if (!label.trim()) return;
    await mutate(() => api(`/cba/wage-catalogs/${kind}`, json({ label: label.trim(), ...(kind === 'nationality' ? { code: nationalityCodeDraft.trim() || undefined, ...(nationalityBaseCopySource ? { copyBaseTotalsFromNationalityId: nationalityBaseCopySource } : {}) } : {}) })), `${kind[0].toUpperCase()}${kind.slice(1)} added to register.`, async () => { await refreshCatalogue(); setNationalityDraft(''); setNationalityCodeDraft(''); setNationalityBaseCopySource(''); setCatalogDraft({ level: '', experience: '' }); if (kind === 'nationality') setNationalityAddOpen(false); });
  };
  const updateCatalog = async () => {
    if (!registerEdit) return;
    const kind = registerEdit.kind;
    await mutate(() => api(`/cba/wage-catalogs/nationality/${registerEdit.id}`, patch({ label: registerEdit.name, code: registerEdit.code, sortOrder: Number(registerEdit.sortOrder) || 0 })), 'Nationality register updated.', async () => { setRegisterEdit(null); await refreshCatalogue(); });
  };
  const updateRank = async () => {
    if (!registerEdit) return;
    await mutate(() => api(`/cba/ranks/${registerEdit.id}`, patch({ name: registerEdit.name, code: registerEdit.code, sortOrder: Number(registerEdit.sortOrder) || 0 })), 'Rank register updated.', async () => { setRegisterEdit(null); await refreshCatalogue(); });
  };
  const removeCatalog = async (id: string) => {
    if (!window.confirm('Delete this nationality? If it is referenced by wage data, the system will prevent deletion.')) return;
    await mutate(() => api(`/cba/wage-catalogs/nationality/${id}`, { method: 'DELETE' }), 'Nationality deleted.', async () => refreshCatalogue());
  };
  const removeRank = async (id: string) => {
    if (!window.confirm('Delete this rank? Referenced ranks cannot be deleted; mark those inactive instead.')) return;
    await mutate(() => api(`/cba/ranks/${id}`, { method: 'DELETE' }), 'Rank deleted.', async () => refreshCatalogue());
  };
  const changeStatus = async (kind: 'rank' | 'nationality', id: string, isActive: boolean) => {
    const path = kind === 'rank' ? `/cba/ranks/${id}/status` : `/cba/wage-catalogs/nationality/${id}/status`;
    await mutate(() => api(path, patch({ isActive })), `${kind === 'rank' ? 'Rank' : 'Nationality'} ${isActive ? 'activated' : 'deactivated'}.`, async () => refreshCatalogue());
  };

  const requestDeleteDraft = () => {
    if (!detail) return;
    setDeleteConfirm({ kind: 'draft', id: detail.id, text: '', expected: `${detail.title} v${detail.versionNumber}` });
  };
  const requestDeleteMaster = () => {
    if (!detail) return;
    setDeleteConfirm({ kind: 'master', id: detail.cbaId, text: '', expected: detail.title });
  };
  const executeDelete = async () => {
    if (!deleteConfirm || deleteConfirm.text !== deleteConfirm.expected) return;
    const target = deleteConfirm;
    await mutate(() => target.kind === 'draft'
      ? api(`/cba/versions/${target.id}/draft`, { method: 'DELETE', body: JSON.stringify({ confirmation: target.expected }) })
      : target.kind === 'master-version'
        ? api(`/cba/architecture/master-control/versions/${target.id}`, { method: 'DELETE', body: JSON.stringify({ confirmation: target.expected }) })
        : api(`/cba/masters/${target.id}`, { method: 'DELETE', body: JSON.stringify({ confirmation: target.expected }) }),
      target.kind === 'draft' ? 'CBA draft deleted.' : target.kind === 'master-version' ? 'Master Control version and its linked historical controller CBA version deleted.' : 'Complete CBA and associated schedules deleted.', async () => {
        setDeleteConfirm(null);
        if (target.kind === 'master-version') {
          setMasterControlHistorySnapshot(null);
          setMasterControlComparison(null);
          const rows = await api<AnyRow[]>('/cba/architecture/master-control/versions');
          setMasterControlHistory(Array.isArray(rows) ? rows : []);
          const nextRows = Array.isArray(rows) ? rows : [];
          setMasterControlCompareToId(nextRows[0]?.id || '');
          setMasterControlCompareFromId(nextRows[1]?.id || '');
        } else {
          setEditing(false); setDetail(null); await refreshVersions();
        }
      });
  };

  const addRank = async (event: FormEvent) => {
    event.preventDefault();
    await mutate(() => api('/cba/ranks', json({ code: rankDraft.code, name: rankDraft.name, sortOrder: Number(rankDraft.sortOrder) || 0 })), 'Rank added to register.', async () => { setRankDraft({ code: '', name: '', sortOrder: '0' }); setRankAddOpen(false); await refreshCatalogue(); });
  };

  const selectedMasterControlHistoryVersionId = masterControlHistorySnapshot?.version?.id;
  const selectedMasterControlHistoryVersion: AnyRow | undefined = selectedMasterControlHistoryVersionId
    ? masterControlHistory.find((item: AnyRow) => String(item.id) === String(selectedMasterControlHistoryVersionId))
    : undefined;
  const pageTitles: Record<Tab, { title: string; subtitle: string }> = {
    master: { title: 'Master Control', subtitle: 'Maintain nationality-specific Base Totals for every Rank and Level.' },
    ranks: { title: 'Rank Register', subtitle: 'Manage maritime ranks, levels and shared descriptions.' },
    nationalities: { title: 'Nationality Register', subtitle: 'Manage nationalities used throughout wage management and partner access.' },
    cbas: { title: 'CBA Register', subtitle: 'Create and maintain CBAs, component schedules and version history.' },
    'wage-scale': { title: 'Total Wages', subtitle: 'Compare published total wages for authorised nationalities.' },
    reports: { title: 'Reports & Exports', subtitle: 'Generate complete CBA schedules and total-wage reports.' },
    backup: { title: 'Backup', subtitle: 'Download a complete snapshot of the wage configuration and CBA versions.' },
  };
  const pageCopy = pageTitles[tab];
  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'master', label: 'Master Control' }, { id: 'cbas', label: 'CBA Register' },
    { id: 'nationalities', label: 'Nationality Register' }, { id: 'ranks', label: 'Rank Register' },
    { id: 'wage-scale', label: 'Total Wages' },
  ];
  const masterExcelColumns: ExcelGridColumn[] = [
    { id: 'rank', label: 'Rank', width: 225, minWidth: 150 },
    { id: 'level', label: 'Level', width: 125, minWidth: 90 },
    { id: 'description', label: 'Description', width: 365, minWidth: 170 },
    { id: 'standard-base-total', label: 'BASE (TOTAL)', width: 220, minWidth: 185, alwaysVisible: true },
    ...masterVisibleNationalities.map((nationality: AnyRow) => ({ id: `nationality:${nationality.id}`, label: nationality.label, width: 190, minWidth: 135 })),
  ];
  const cbaRegisterExcelColumns: ExcelGridColumn[] = [
    { id: 'cba', label: 'CBA', width: 280, minWidth: 210 },
    { id: 'version', label: 'Version', width: 110, minWidth: 90 },
    { id: 'nationalities', label: 'Nationalities', width: 260, minWidth: 170 },
    { id: 'effective-from', label: 'Effective from', width: 150, minWidth: 125 },
    { id: 'status', label: 'Status', width: 125, minWidth: 100 },
    { id: 'actions', label: 'Actions', width: 310, minWidth: 230 },
  ];
  const cbaScheduleColumns: ExcelGridColumn[] = viewDetail ? [
    { id: 'row-number', label: '#', width: 58, minWidth: 48 },
    { id: 'rank', label: 'Rank', width: 220, minWidth: 165 },
    { id: 'level', label: 'Level', width: 105, minWidth: 85 },
    { id: 'description', label: 'Description', width: 235, minWidth: 160 },
    ...(viewDetail.components || []).filter((component: AnyRow) => !component.isSystemLocked).map((component: AnyRow) => ({ id: `component:${component.code}`, label: component.name, width: 155, minWidth: 125 })),
    ...(canSeeSupplementaryView ? [{ id: 'supplementary', label: 'Supplementary Allowance', width: 185, minWidth: 160 }] : []),
    { id: 'base-total', label: 'Base Total', width: 190, minWidth: 175, alwaysVisible: true },
    { id: 'status', label: 'Status', width: 92, minWidth: 78 },
  ] : [];
  const partnerAccessExcelColumns: ExcelGridColumn[] = [
    { id: 'partner', label: 'Manning Partner', width: 245, minWidth: 190, alwaysVisible: true },
    { id: 'access-mode', label: 'Access mode', width: 190, minWidth: 150 },
    { id: 'nationalities', label: 'Permitted nationalities', width: 270, minWidth: 210 },
    { id: 'components', label: 'Visible wage components', width: 520, minWidth: 340 },
  ];

  useEffect(() => {
    if (tab !== 'master') return;
    const viewport = masterControlScrollRef.current;
    if (!viewport) return;

    const table = viewport.querySelector('table');
    const refresh = () => refreshMasterControlScrollState();
    viewport.addEventListener('scroll', refresh, { passive: true });
    window.addEventListener('resize', refresh);

    // Observe the existing table and its column widths only to enable/disable
    // the toolbar arrows. Do not resize, constrain, wrap or reposition the table.
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(refresh) : null;
    resizeObserver?.observe(viewport);
    if (table) resizeObserver?.observe(table);

    const columnObserver = typeof MutationObserver !== 'undefined' ? new MutationObserver(refresh) : null;
    const columnGroup = table?.querySelector('colgroup');
    if (columnGroup) columnObserver?.observe(columnGroup, { attributes: true, subtree: true, attributeFilter: ['style', 'class'] });

    const initialFrame = window.requestAnimationFrame(refresh);
    return () => {
      window.cancelAnimationFrame(initialFrame);
      viewport.removeEventListener('scroll', refresh);
      window.removeEventListener('resize', refresh);
      resizeObserver?.disconnect();
      columnObserver?.disconnect();
    };
  }, [tab, excelColumnPreferences['master-control'], masterVisibleNationalities.length, masterExcelColumns.length, refreshMasterControlScrollState]);

  // Keep every Hook above render guards. The initial loading render and the
  // authenticated workspace render must execute the same Hook sequence.
  if (loading) return <div className="wage-loading" role="status" aria-live="polite"><span className="wage-loading-spinner"/><strong>Loading Wage Management</strong><small>Retrieving CBA records and workspace data…</small></div>;

  return <div className="workspace-shell">
    <WorkspaceTopbar user={me} internal={internal} partners={partners} previewPartnerOrgId={previewPartnerOrgId} onPreviewPartnerChange={changePreviewPartner} onExitPreview={exitPartnerPreview}/>
    <WorkspaceSidebar active={tab} roles={me?.roles || []} partnerPreview={Boolean(previewPartnerOrgId)} onModuleNavigate={selectSidebarModule}/>
    <main className="workspace-main wage-architecture-main">
      {(versionsLoading || masterGridLoading || detailLoading || (tab === 'wage-scale' && matrixLoading)) && <div className="wage-loading-toast" role="status" aria-live="polite"><span className="wage-loading-toast-spinner" aria-hidden="true"/><span>{masterGridLoading ? 'Loading selected Master Control columns…' : versionsLoading ? 'Loading CBA versions…' : detailLoading ? 'Loading CBA details and wage schedule…' : 'Refreshing Total Wages…'}</span></div>}
      <header className="wage-page-header"><div><div className="wage-eyebrow">SEASPAN · WAGE MANAGEMENT</div><h1>{pageCopy.title}</h1>{tab !== 'master' && <p>{internal ? pageCopy.subtitle : (tab === 'cbas' ? 'View your assigned, published CBA wage components and calculated totals.' : 'Compare published total wages for the nationalities authorised by Seaspan.')}</p>}</div>{!internal && <div className="wage-header-user"><span>{me?.fullName || me?.email}</span><small>{me?.organisation || 'Manning Partner access'}</small></div>}</header>
      {previewPartnerOrgId && <div className="wage-preview-banner"><strong>Partner preview: {previewPartner?.name || 'Selected Manning Partner'}</strong><span>Read-only preview of the latest published CBAs and assigned nationalities/components. Admin permissions and saved access are unchanged.</span><button type="button" onClick={exitPartnerPreview}>Exit preview</button></div>}
      {error && <div className="wage-error" role="alert">{error}<button type="button" onClick={() => setError('')}>×</button></div>}
      {internal && !previewPartnerOrgId && <nav className="wage-tabs" aria-label="Wage modules">{tabs.map((item) => <button key={item.id} type="button" className={tab === item.id ? 'active' : ''} onClick={() => navigateTab(item.id)}>{item.label}</button>)}<a href="/admin?tab=users" className="wage-tabs-link">Users &amp; Access</a><button type="button" className={tab === 'reports' ? 'active' : ''} onClick={() => navigateTab('reports')}>Reports &amp; Exports</button><button type="button" className={tab === 'backup' ? 'active' : ''} onClick={() => navigateTab('backup')}>Backup</button></nav>}

      {tab === 'master' && internal && <section className="wage-panel">
        <div className="wage-panel-heading wage-master-panel-heading">
          <div className="wage-master-heading-main-row">
            <div className="wage-master-heading-title"><h2>Master Control <span className="wage-version-pill">v{data?.currentMasterControlVersion?.versionNumber || 1}</span></h2></div>
            {canManage && <div className="wage-master-primary-actions">
              <button type="button" className="wage-secondary" onClick={() => { const first = masterVisibleNationalities[0]?.id || activeNationalities[0]?.id || ''; const firstRow = rankLevelMasterRows.find((row: AnyRow) => row.isActive); setBaseTotalAddDraft({ rankLevelId: firstRow?.id || '', nationalityId: first, baseTotal: '' }); setBaseTotalAddOpen(true); }}>+ Add Base Total</button>
              <button className="wage-primary" disabled={busy || !rankLevelMasterRows.length || (!masterDirtyNationalityKeys.size && !masterDirtyStandardKeys.size)} onClick={saveRankLevelMasterControl}>{busy ? 'Saving…' : 'Save Master Control'}</button>
            </div>}
          </div>
          {canManage && <div className="wage-header-actions wage-master-utility-actions">
            <button type="button" className="wage-secondary" onClick={() => void openMasterControlHistory()}>Version History</button>
            <button type="button" className="wage-secondary" disabled={busy} onClick={() => void openMasterControllerCba()}>Master Controller CBA · Partner Access</button>
            <button className="wage-secondary" disabled={busy} onClick={() => void openMuiSampleImport()}>One-time initial load</button>
            <button className="wage-secondary" disabled={busy} onClick={() => { setMasterImportOpen(true); setMasterImportPreview(null); }}>Import Excel</button>
            <a className="wage-secondary" href="/master-control-import-template.xlsx" download>Sample template</a>
            <button type="button" className="wage-secondary" onClick={exportMasterControlCsv}>Export CSV</button>
          </div>}
        </div>
        <div className="wage-master-nationality-filter">
          <div className="wage-master-nationality-copy"><strong>Nationality Base Total columns</strong><small>Saving a changed nationality Base Total creates a new Draft in each linked ordinary CBA, or refreshes that CBA's existing open Draft. Published versions remain unchanged until the Draft is reviewed and published. BASE (TOTAL) is a separate standard comparison value.</small></div>
          <div className="wage-master-nationality-controls">
            <div className="wage-cba-nationality-dropdown-wrap"><details className="wage-cba-nationality-dropdown"><summary><span>Nationalities</span><strong>{masterNationalityFilter === null ? `All ${activeNationalities.length} selected` : `${masterNationalityFilter.length} of ${activeNationalities.length} selected`}</strong><span className="wage-dropdown-caret">⌄</span></summary><div className="wage-cba-nationality-menu"><div className="wage-cba-nationality-menu-actions"><strong>Show nationality columns</strong><button type="button" onClick={() => setMasterNationalityFilter(null)}>Select all</button><button type="button" onClick={() => setMasterNationalityFilter([])}>Unselect all</button></div><div className="wage-cba-nationality-options">{activeNationalities.map((n: AnyRow) => <label key={n.id}><input type="checkbox" checked={masterNationalityFilter === null || masterNationalityFilter.includes(n.id)} onChange={() => toggleNationalitySelection(masterNationalityFilter, setMasterNationalityFilter, n.id, activeNationalities)}/><span>{n.label}</span></label>)}</div></div></details></div>
            <button type="button" className="wage-link-button wage-master-show-all-nationalities" onClick={() => setMasterNationalityFilter(null)}>Show all nationalities</button>
          </div>
        </div>
        <div className="wage-master-search-row">{renderSearchControl('Search Master Control', masterSearch, setMasterSearch, filteredMasterRows.length, 'Search rank, level or description')}</div>
        <div className="wage-excel-toolbar"><div><strong>Excel-style table</strong><small>Hide columns, enter an exact width, drag a header edge to resize or double-click it to auto-fit. Drag the bottom edge of a row to change its height.</small></div><div className="wage-excel-toolbar-actions"><ExcelTableScrollButtons scrollRef={masterControlScrollRef} hasOverflow={masterControlScrollState.hasOverflow} canScrollLeft={masterControlScrollState.canScrollLeft} canScrollRight={masterControlScrollState.canScrollRight} layout="toolbar"/>{renderExcelColumnManager('master-control', masterExcelColumns)}</div></div>
        {masterNationalityFilter !== null && masterNationalityFilter.length === 0 && <div className="wage-empty wage-nationality-empty">Select at least one nationality to view nationality Base Totals. The standard BASE (TOTAL) column remains visible.</div>}
        <div ref={masterControlScrollRef} className="wage-table-wrap wage-master-ranklevel-wrap"><table className="wage-table wage-master-table wage-ranklevel-master-table wage-master-excel-grid wage-excel-configurable-table" style={{ width: `max(100%, ${getExcelTableWidth('master-control', masterExcelColumns)}px)` }}><colgroup>{masterExcelColumns.map((column) => <col key={column.id} style={getExcelColumnStyle('master-control', column)}/>)}</colgroup><thead><tr>{masterExcelColumns.map((column, index) => <th key={column.id} style={getExcelColumnStyle('master-control', column)} className={index >= 3 ? 'wage-money-heading' : ''}>{index === 0 ? 'Rank' : index === 1 ? 'Level' : index === 2 ? 'Description' : index === 3 ? 'BASE (TOTAL)' : <>{masterVisibleNationalities[index - 4]?.label}<small>{data?.masterControlBaseTotals?.find((v: AnyRow) => v.nationalityId === masterVisibleNationalities[index - 4]?.id)?.currency || 'USD'}</small></>}{renderExcelResizeHandle('master-control', column)}</th>)}</tr></thead><tbody>
          {filteredMasterRows.map((row: AnyRow) => <tr key={row.id} style={getExcelRowStyle('master-control', row.id)}>
            <td className="wage-master-rank-cell" style={getExcelColumnStyle('master-control', masterExcelColumns[0])}><strong className="wage-master-rank-label">{row.rankName}</strong>{renderExcelRowResizeHandle('master-control', row.id)}</td><td style={getExcelColumnStyle('master-control', masterExcelColumns[1])}>{row.isSingleEntry ? '—' : row.levelLabel}</td>
            <td style={getExcelColumnStyle('master-control', masterExcelColumns[2])}><div className="wage-description-value wage-master-description-readonly" aria-label={`${row.rankName} ${row.levelLabel || 'single entry'} description`} title="Managed in Rank Register">{row.description || <span className="wage-na">—</span>}</div></td>
            <td style={getExcelColumnStyle('master-control', masterExcelColumns[3])} className="wage-currency-cell"><div className={`wage-base-total-edit ${row.standardBaseTotal !== '' && row.standardBaseTotal !== null && row.standardBaseTotal !== undefined ? 'has-value' : 'is-empty'}`}><input aria-label={`${row.rankName} ${row.levelLabel || 'single entry'} standard Base Total`} className="wage-currency-input" inputMode="decimal" type="number" min="0" step="0.01" placeholder="0" value={row.standardBaseTotal ?? '0'} disabled={!canManage || busy} onChange={(e) => updateRankLevelStandardBaseTotal(row.id, e.target.value)}/>{canManage && Number(row.standardBaseTotal ?? 0) !== 0 && <button type="button" title="Reset standard Base Total to zero" aria-label="Reset standard Base Total to zero" disabled={busy} onClick={() => updateRankLevelStandardBaseTotal(row.id, '0')}>×</button>}</div></td>
            {masterVisibleNationalities.map((n: AnyRow, index: number) => {
              const hasBaseTotal = true;
              return <td key={n.id} style={getExcelColumnStyle('master-control', masterExcelColumns[index + 4])} className="wage-currency-cell"><div className={`wage-base-total-edit ${hasBaseTotal ? 'has-value' : 'is-empty'}`}><input aria-label={`${row.rankName} ${row.levelLabel || 'single entry'} ${n.label} Base Total`} className="wage-currency-input" inputMode="decimal" type="number" min="0" step="0.01" placeholder="0" value={row.baseTotals?.[n.id] ?? '0'} disabled={!canManage || busy} onChange={(e) => updateRankLevelBaseTotal(row.id, n.id, e.target.value)}/>{canManage && Number(row.baseTotals?.[n.id] ?? 0) !== 0 && <button type="button" title={`Reset ${n.label} Base Total to zero`} aria-label={`Reset ${n.label} Base Total to zero`} disabled={busy} onClick={() => updateRankLevelBaseTotal(row.id, n.id, '0')}>×</button>}</div></td>;
            })}
          </tr>)}
          {!filteredMasterRows.length && <tr><td colSpan={masterExcelColumns.filter((column) => !getExcelColumnPreference('master-control', column).hidden).length} className="wage-empty">{masterSearch.trim() ? 'No Master Control rows match your search.' : 'No Rank-Level records are configured. Add ranks and levels in Rank Register or run the one-time initial load.'}</td></tr>}
        </tbody></table></div>
        <div className="wage-footnote">A changed nationality Base Total creates a Draft for every ordinary CBA linked to that nationality. If the CBA already has an open Draft, that Draft is refreshed instead of creating a duplicate. The new Draft stores the updated Base Total snapshot, retains fixed wage components and recalculates Supplementary Allowance. Published versions are never silently changed; submit, approve and publish the Draft to make it effective for partners. BASE (TOTAL) remains a separate standard comparison value. Every Master Control change also creates an immutable Master Control snapshot and a matching published Master Controller CBA version. Edit descriptions only in Rank Register.</div>
      </section>}

      {tab === 'ranks' && internal && <section className="wage-panel wage-register-panel">
        <div className="wage-panel-heading">
          <div><h2>Rank Register</h2><p>Maintain ranks, levels, descriptions and display order. Rank and level structure is shared with Master Control and every CBA.</p></div>
          {canManage && <button type="button" className="wage-primary" onClick={() => setRankAddOpen(true)}>＋ Add Rank</button>}
        </div>
        <div className="wage-rank-search"><label>Search rank<input type="search" value={rankSearch} onChange={(e) => setRankSearch(e.target.value)} placeholder="Search rank name or code"/></label><span>{(data?.ranks || []).filter((rank: AnyRow) => !rankSearch.trim() || `${rank.name} ${rank.code}`.toLowerCase().includes(rankSearch.toLowerCase())).length} ranks</span></div>
        <div className="wage-table-wrap"><table className="wage-table wage-rank-register-table wage-rank-register-summary"><thead><tr><th>#</th><th>Rank</th><th>Levels</th><th>Level Names</th><th>Description (per Level)</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          {(data?.ranks || []).filter((rank: AnyRow) => !rankSearch.trim() || `${rank.name} ${rank.code}`.toLowerCase().includes(rankSearch.toLowerCase())).map((rank: AnyRow, rankIndex: number) => {
            const levels = rankLevelMasterRows.filter((item: AnyRow) => item.rankId === rank.id).sort((a: AnyRow, b: AnyRow) => Number(a.displayOrder || 0) - Number(b.displayOrder || 0));
            const activeLevels = levels.filter((level: AnyRow) => level.isActive !== false);
            const expanded = expandedRankId === rank.id;
            const rankPosition = (data?.ranks || []).findIndex((item: AnyRow) => item.id === rank.id);
            return <React.Fragment key={rank.id}>
              <tr className={expanded ? 'wage-rank-summary-row expanded' : 'wage-rank-summary-row'}>
                <td className="wage-row-number">{rankIndex + 1}</td>
                <td><strong title={`Rank code: ${rank.code}`}>{rank.name}</strong></td>
                <td><span className="wage-level-count">{activeLevels.length} {activeLevels.length === 1 ? 'level' : 'levels'}</span></td>
                <td><div className="wage-level-name-list">{activeLevels.length ? activeLevels.map((level: AnyRow) => level.isSingleEntry ? 'Single entry' : level.levelLabel).join(' · ') : '—'}</div></td>
                <td><div className="wage-level-description-list">{activeLevels.map((level: AnyRow) => <span key={level.id}><b>{level.isSingleEntry ? 'Single' : level.levelLabel}:</b> {level.description?.trim() || '—'}</span>)}</div></td>
                <td><span className={`wage-status ${rank.isActive ? 'active' : 'inactive'}`}>{rank.isActive ? 'Active' : 'Inactive'}</span></td>
                <td className="wage-actions wage-rank-actions">
                  <button type="button" title={`Move ${rank.name} up`} aria-label={`Move ${rank.name} up`} disabled={!canManage || rankPosition <= 0 || busy} onClick={() => void reorderRank(rank.id, -1)}>↑</button>
                  <button type="button" title={`Move ${rank.name} down`} aria-label={`Move ${rank.name} down`} disabled={!canManage || rankPosition < 0 || rankPosition === (data?.ranks || []).length - 1 || busy} onClick={() => void reorderRank(rank.id, 1)}>↓</button>
                  {canManage && <button type="button" title={`Edit ${rank.name}`} onClick={() => setRegisterEdit({ kind: 'rank', id: rank.id, code: rank.code, name: rank.name, sortOrder: String(rank.sortOrder || 0) })}>✎</button>}
                  <button type="button" className={expanded ? 'wage-toggle-levels active' : 'wage-toggle-levels'} aria-expanded={expanded} onClick={() => setExpandedRankId(expanded ? null : rank.id)}>{expanded ? 'Hide Levels' : 'Manage Levels'}</button>
                  {canManage && <button type="button" onClick={() => changeStatus('rank', rank.id, !rank.isActive)}>{rank.isActive ? 'Deactivate' : 'Activate'}</button>}
                  {canManage && <button type="button" className="danger" title={`Delete ${rank.name}`} aria-label={`Delete ${rank.name}`} onClick={() => removeRank(rank.id)}>⌫</button>}
                </td>
              </tr>
              {expanded && <tr className="wage-rank-level-detail-row"><td colSpan={7}><div className="wage-rank-level-detail"><div className="wage-rank-level-heading"><strong>Levels / single entry for {rank.name}</strong><span>{levels.length} configured · {activeLevels.length} active</span></div>
                {levels.map((level: AnyRow, levelIndex: number) => <div className="wage-rank-level-item" key={level.id}>
                  <div className="wage-rank-level-label">
                    <div className="wage-level-order-actions"><button type="button" aria-label={`Move ${level.levelLabel || 'single entry'} up`} disabled={!canManage || levelIndex === 0 || busy} onClick={() => void reorderRankLevel(level.id, -1)}>↑</button><button type="button" aria-label={`Move ${level.levelLabel || 'single entry'} down`} disabled={!canManage || levelIndex === levels.length - 1 || busy} onClick={() => void reorderRankLevel(level.id, 1)}>↓</button></div>
                    {level.isSingleEntry ? <strong>Single entry · no level</strong> : <label>Level name<input value={level.levelLabel ?? ''} disabled={!canManage} onChange={(e) => setRankLevelMasterRows((rows) => rows.map((item) => item.id === level.id ? { ...item, levelLabel: e.target.value } : item))}/></label>}
                    <span className={`wage-status ${level.isActive ? 'active' : 'inactive'}`}>{level.isActive ? 'Active' : 'Inactive'}</span>
                  </div>
                  <label className="wage-rank-level-description">Description<textarea rows={2} value={level.description ?? ''} disabled={!canManage} placeholder="Optional free text description" onChange={(e) => setRankLevelMasterRows((rows) => rows.map((item) => item.id === level.id ? { ...item, description: e.target.value } : item))}/></label>
                  {canManage && <div className="wage-actions">{!level.isSingleEntry && <button type="button" onClick={() => void saveRankLevelLabel(level)}>Save level name</button>}<button type="button" onClick={() => void saveRankLevelDescription(level)}>Save description</button><button type="button" onClick={() => void setRankLevelActive(level, !level.isActive)}>{level.isActive ? 'Deactivate' : 'Activate'}</button><button type="button" className="danger" onClick={() => void removeRankLevel(level)}>Delete</button></div>}
                </div>)}
                {canManage && rank.isActive && <div className="wage-rank-level-add"><input aria-label={`New level for ${rank.name}`} placeholder="New level (e.g. L1)" value={rankLevelAddDrafts[rank.id] || ''} onChange={(e) => setRankLevelAddDrafts((current) => ({ ...current, [rank.id]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addRankLevel(rank.id); } }}/><button type="button" className="wage-secondary" disabled={busy} onClick={() => void addRankLevel(rank.id)}>Add level</button><button type="button" className="wage-secondary" disabled={busy || levels.some((item: AnyRow) => item.isSingleEntry)} onClick={() => void addRankLevel(rank.id, true)}>Add single entry</button></div>}
              </div></td></tr>}
            </React.Fragment>;
          })}
          {!(data?.ranks || []).filter((rank: AnyRow) => !rankSearch.trim() || `${rank.name} ${rank.code}`.toLowerCase().includes(rankSearch.toLowerCase())).length && <tr><td colSpan={7} className="wage-empty">No ranks match your search.</td></tr>}
        </tbody></table></div>
        {rankAddOpen && canManage && <div className="wage-modal-backdrop"><form className="wage-modal wage-register-modal" onSubmit={addRank}><div className="wage-modal-heading"><div><h2>Add Rank</h2><p>Create a rank, then configure its levels.</p></div><button type="button" aria-label="Close" onClick={() => setRankAddOpen(false)}>×</button></div><label>Rank name *<input required maxLength={120} value={rankDraft.name} onChange={(e) => setRankDraft({ ...rankDraft, name: e.target.value })} placeholder="Master"/></label><label>Rank code *<input required maxLength={40} value={rankDraft.code} onChange={(e) => setRankDraft({ ...rankDraft, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '_') })} placeholder="MASTER"/></label><label>Display order<input type="number" min="0" value={rankDraft.sortOrder} onChange={(e) => setRankDraft({ ...rankDraft, sortOrder: e.target.value })}/></label><div className="wage-modal-actions"><button type="button" className="wage-secondary" onClick={() => setRankAddOpen(false)}>Cancel</button><button type="submit" className="wage-primary" disabled={busy}>Add Rank</button></div></form></div>}
      </section>}

      {tab === 'nationalities' && internal && <section className="wage-panel wage-register-panel">
        <div className="wage-panel-heading"><div><h2>Nationality Register</h2><p>Maintain the nationalities used in Master Control, CBA coverage and Manning Partner access.</p></div>{canAdminister && <button type="button" className="wage-primary" onClick={() => setNationalityAddOpen(true)}>＋ Add Nationality</button>}</div>
        <div className="wage-table-wrap"><table className="wage-table wage-nationality-register-table"><thead><tr><th>#</th><th>Nationality</th><th>Code</th><th>Status</th><th>In Use</th><th>Actions</th></tr></thead><tbody>
          {(data?.nationalities || []).map((item: AnyRow, index: number) => <tr key={item.id}><td className="wage-row-number">{index + 1}</td><td><strong>{item.label}</strong></td><td><span className="wage-code-badge">{item.code || '—'}</span></td><td><span className={`wage-status ${item.isActive ? 'active' : 'inactive'}`}>{item.isActive ? 'Active' : 'Inactive'}</span></td><td>{(data?.masterControlBaseTotals || []).some((base: AnyRow) => base.nationalityId === item.id && base.baseTotal !== null && base.baseTotal !== undefined && String(base.baseTotal).trim() !== '') || (data?.versions || []).some((version: AnyRow) => (version.nationalityIds || []).includes(item.id)) ? <span className="wage-in-use yes">Yes</span> : <span className="wage-in-use">No</span>}</td><td className="wage-actions">{canAdminister && <><button type="button" title="Edit nationality" onClick={() => setRegisterEdit({ kind: 'nationality', id: item.id, name: item.label, code: item.code || '', sortOrder: String(item.sortOrder || 0) })}>✎</button><button type="button" onClick={() => changeStatus('nationality', item.id, !item.isActive)}>{item.isActive ? 'Deactivate' : 'Activate'}</button><button type="button" className="danger" title="Delete nationality" onClick={() => removeCatalog(item.id)}>⌫</button></>}</td></tr>)}
          {!(data?.nationalities || []).length && <tr><td colSpan={6} className="wage-empty">No nationalities have been added yet.</td></tr>}
        </tbody></table></div>
        {nationalityAddOpen && canAdminister && <div className="wage-modal-backdrop"><form className="wage-modal wage-register-modal" onSubmit={(e) => { e.preventDefault(); void saveCatalog('nationality', nationalityDraft); }}><div className="wage-modal-heading"><div><h2>Add Nationality</h2><p>Add a nationality to the shared register.</p></div><button type="button" aria-label="Close" onClick={() => setNationalityAddOpen(false)}>×</button></div><label>Nationality name *<input required value={nationalityDraft} onChange={(e) => setNationalityDraft(e.target.value)} placeholder="e.g. Singapore"/></label><label>Nationality code<input value={nationalityCodeDraft} onChange={(e) => setNationalityCodeDraft(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0,12))} maxLength={12} placeholder="e.g. SGP (auto if blank)"/></label><label>Copy Base Totals from (optional)<select value={nationalityBaseCopySource} onChange={(e) => setNationalityBaseCopySource(e.target.value)}><option value="">Start with blank Base Totals</option>{activeNationalities.map((nationality: AnyRow) => <option key={nationality.id} value={nationality.id}>{nationality.label}</option>)}</select></label><div className="wage-modal-actions"><button type="button" className="wage-secondary" onClick={() => setNationalityAddOpen(false)}>Cancel</button><button type="submit" className="wage-primary" disabled={busy}>Add Nationality</button></div></form></div>}
      </section>}

      {tab === 'cbas' && internal && !previewPartnerOrgId && <section className="wage-panel">
        {!editing ? <><div className="wage-panel-heading"><div><h2>CBA Register</h2><p>{internal ? 'Create CBA-specific wage components and manage Draft → Review → Approval → Publish workflow.' : 'View the latest published CBAs assigned to your Manning Partner account. This register is read-only.'}</p></div>{!internal && <span className="wage-status published">Partner · Read only</span>}{canManageView && <div className="wage-header-actions"><button className="wage-secondary" disabled={busy} onClick={() => void openMuiSampleImport()}>Import full MUI sample</button><button className="wage-secondary" onClick={() => { setImportFile(null); setImportPreview(null); setImportSheetName(''); setImportForm({ title: '', agreementReference: '', effectiveFrom: dateOnly(new Date()), effectiveTo: '', currency: 'USD', nationalityIds: [] }); setError(''); setImportOpen(true); }}>Import Excel</button><button className="wage-primary" onClick={() => { setComponentNamesText('Basic Wages, Fixed Overtime'); setNewCba({ title: '', agreementReference: '', flag: '', notes: '', effectiveFrom: dateOnly(new Date()), effectiveTo: '', currency: 'USD', nationalityIds: [], cloneFromVersionId: '', copyMode: 'components' }); setCreateOpen(true); }}>+ Create CBA</button><button type="button" className="wage-secondary" disabled={!cbaRegisterVersions.length} onClick={() => { const source = cbaRegisterVersions[0]; setComponentNamesText(''); setNewCba({ title: `${source.title} Copy`, agreementReference: source.agreementReference || '', flag: source.flag || '', notes: '', effectiveFrom: dateOnly(new Date()), effectiveTo: '', currency: source.currency || 'USD', nationalityIds: [...(source.nationalityIds || [])], cloneFromVersionId: source.id, copyMode: 'values' }); setCreateOpen(true); }} title="Create a separate CBA record, not a revision of the selected CBA">Duplicate as separate CBA</button></div>}</div><div className="wage-cba-register-filters">
          {renderSearchControl('Search CBA Register', cbaSearch, setCbaSearch, filteredCbaRegisterVersions.length, 'Search CBA title, reference, flag, nationality or status')}
          <div className="wage-cba-nationality-dropdown-wrap">
            <details className="wage-cba-nationality-dropdown">
              <summary aria-label="Filter CBAs by nationality"><span>Filter CBAs by nationality</span><strong>{cbaRegisterNationalityFilter === null ? `All ${cbaRegisterFilterNationalities.length} selected` : `${cbaRegisterNationalityFilter.length} of ${cbaRegisterFilterNationalities.length} selected`}</strong><span className="wage-dropdown-caret" aria-hidden="true">⌄</span></summary>
              <div className="wage-cba-nationality-menu">
                <div className="wage-cba-nationality-menu-actions"><strong>Choose nationalities</strong><button type="button" onClick={() => setCbaRegisterNationalityFilter(null)}>Select all</button><button type="button" onClick={() => setCbaRegisterNationalityFilter([])}>Unselect all</button></div>
                <div className="wage-cba-nationality-options">{cbaRegisterFilterNationalities.map((n: AnyRow) => <label key={n.id}><input type="checkbox" checked={cbaRegisterNationalityFilter === null || cbaRegisterNationalityFilter.includes(n.id)} onChange={() => toggleNationalitySelection(cbaRegisterNationalityFilter, setCbaRegisterNationalityFilter, n.id, cbaRegisterFilterNationalities)}/><span>{n.label}</span></label>)}</div>
                <small>{cbaRegisterNationalityFilter === null ? `${cbaRegisterFilterNationalities.length} of ${cbaRegisterFilterNationalities.length} selected` : `${cbaRegisterNationalityFilter.length} of ${cbaRegisterFilterNationalities.length} selected`}</small>
              </div>
            </details>
          </div>
          <div className="wage-cba-status-filter"><label>Filter by status<select value={cbaStatusFilter} onChange={(e) => setCbaStatusFilter(e.target.value)}><option value="all">All statuses</option><option value="draft">Draft</option><option value="in_review">In review</option><option value="approved">Approved</option><option value="published">Published</option></select></label></div>
        </div>
        <div className="wage-excel-toolbar"><div><strong>CBA Register table</strong><small>Resize columns and rows, hide optional columns or reset the layout. Published agreements can be revoked or revised as a new version of the same CBA.</small></div>{renderExcelColumnManager('cba-register', cbaRegisterExcelColumns)}</div>
        <div className="wage-table-wrap"><table className="wage-table wage-excel-configurable-table wage-cba-register-excel-table" style={{ width: `max(100%, ${getExcelTableWidth('cba-register', cbaRegisterExcelColumns)}px)` }}><colgroup>{cbaRegisterExcelColumns.map((column) => <col key={column.id} style={getExcelColumnStyle('cba-register', column)}/>)}</colgroup><thead><tr>{cbaRegisterExcelColumns.map((column, index) => <th key={column.id} style={getExcelColumnStyle('cba-register', column)}>{['CBA', 'Version', 'Nationalities', 'Effective from', 'Status', 'Actions'][index]}{renderExcelResizeHandle('cba-register', column)}</th>)}</tr></thead><tbody>{filteredCbaRegisterVersions.map((version: AnyRow) => <tr key={version.id} style={getExcelRowStyle('cba-register', version.id)}><td style={getExcelColumnStyle('cba-register', cbaRegisterExcelColumns[0])}><strong>{version.title}</strong>{version.isMasterControllerCba && <small className="wage-subline">System-managed · Base Totals only</small>}{version.agreementReference && !version.isMasterControllerCba && <small className="wage-subline">{version.agreementReference}</small>}{renderExcelRowResizeHandle('cba-register', version.id)}</td><td style={getExcelColumnStyle('cba-register', cbaRegisterExcelColumns[1])}>v{version.versionNumber}{version.isMasterControllerCba && <small className="wage-subline">Master v{data?.masterControlVersions?.find((item: AnyRow) => item.id === version.masterControlVersionId)?.versionNumber ?? '—'}</small>}</td><td style={getExcelColumnStyle('cba-register', cbaRegisterExcelColumns[2])}>{(version.nationalityIds || []).map((id: string) => (data?.nationalities ?? []).find((n: AnyRow) => n.id === id)?.label).filter(Boolean).join(', ') || '—'}</td><td style={getExcelColumnStyle('cba-register', cbaRegisterExcelColumns[3])}>{version.effectiveFrom}</td><td style={getExcelColumnStyle('cba-register', cbaRegisterExcelColumns[4])}><span className={`wage-status ${version.status}`}>{version.status.replace('_', ' ')}</span></td><td style={getExcelColumnStyle('cba-register', cbaRegisterExcelColumns[5])} className="wage-actions"><button onClick={() => { void openEditor(version.id); if (version.isMasterControllerCba) setCbaEditorTab('access'); }}>{version.isMasterControllerCba ? 'Manage Partner Access' : version.status === 'draft' ? 'Edit draft' : 'View'}</button>{!version.isMasterControllerCba && canManageView && ['approved', 'published'].includes(version.status) && <button type="button" onClick={() => void createDraftFromVersion(version)}>Edit in new version</button>}{internal && canManageView && version.status === 'published' && <button type="button" className="wage-danger" onClick={() => void revokeAllPartnerAccess(version)}>Revoke partner access</button>}</td></tr>)}</tbody></table>
          {!filteredCbaRegisterVersions.length && <div className="wage-empty">{cbaRegisterNationalityFilter !== null && cbaRegisterNationalityFilter.length === 0 ? 'Select at least one nationality to view CBA records.' : 'No CBA versions match the search and selected filters.'}</div>}
        </div></> : <>
          {!viewDetail && <div className="wage-data-loading-state" role={detailLoading ? 'status' : undefined} aria-live={detailLoading ? 'polite' : undefined}>{detailLoading ? <><span className="wage-loading-toast-spinner" aria-hidden="true"/><div><strong>Loading CBA details…</strong><small>Fetching the wage schedule, components and partner access settings.</small></div></> : <div><strong>CBA details are not available.</strong><small>Check the message above, then return to the register and select the CBA again.</small></div>}</div>}
          {viewDetail && <><div className="wage-panel-heading"><div><button className="wage-back" onClick={() => setEditing(false)}>← Back to CBA Register</button><h2>{viewDetail.title} · v{viewDetail.versionNumber}</h2><p>{viewDetail.isMasterControllerCba ? `Automatically published from Master Control v${viewDetail.masterControlVersionNumber || '—'}. This is the partner-facing Base Total schedule. It is read-only; use Partner Access to select which Manning Partners can see each nationality.` : 'Each fixed component is entered per Rank + Level. This CBA version uses its own immutable Base Total snapshot. A later Master Control change creates or refreshes an ordinary CBA Draft; fixed components are carried forward and Supplementary Allowance is recalculated. The Draft must pass review and publication before partners see the update.'}</p></div></div><div className="wage-cba-editor-toolbar">
            <label className="wage-cba-select-field">CBA<select aria-label="Select CBA version" value={viewDetail.id} onChange={(e) => { setDetail(null); setDetailLoading(Boolean(e.target.value)); setSelectedVersionId(e.target.value); setEditing(true); setCbaEditorTab('schedule'); }}>
              {versionsForCurrentView.filter((version: AnyRow) => String(version.cbaId) === String(viewDetail.cbaId) && (!previewPartnerOrgId || version.status === 'published')).map((version: AnyRow) => <option key={version.id} value={version.id}>{version.title} (v{version.versionNumber}) · {version.status}</option>)}
            </select></label>
            <div className="wage-cba-meta-field"><span>Flag</span><strong>{viewDetail.flag || '—'}</strong></div>
            <div className="wage-cba-meta-field wage-cba-nationalities-field"><span>Applicable Nationalities</span><div>{(viewDetail.nationalities || []).map((nationality: AnyRow) => <em key={nationality.id}>{nationality.label}</em>)}</div></div>
            <div className="wage-cba-meta-field"><span>Effective From</span><strong>{String(viewDetail.effectiveFrom || '—').slice(0,10)}</strong></div>
            <span className={`wage-status ${viewDetail.status}`}>{viewDetail.status.replace('_', ' ')}</span>
            {canManageView && !viewDetail.isMasterControllerCba && <div className="wage-cba-version-actions"><button type="button" className="wage-secondary" onClick={() => { setComponentNamesText('Basic Wages, Fixed Overtime'); setNewCba({ title: '', agreementReference: '', flag: '', notes: '', effectiveFrom: dateOnly(new Date()), effectiveTo: '', currency: 'USD', nationalityIds: [], cloneFromVersionId: '', copyMode: 'components' }); setCreateOpen(true); }}>＋ New CBA</button><button type="button" className="wage-primary" disabled={busy || !['approved', 'published'].includes(viewDetail.status)} onClick={() => void createNewVersion()}>Edit in new version</button>{internal && viewDetail.status === 'published' && <button type="button" className="wage-danger" disabled={busy} onClick={() => void revokeAllPartnerAccess(viewDetail)}>Revoke partner access</button>}</div>}
          </div><nav className="wage-editor-tabs" aria-label="CBA editor sections"><button type="button" className={cbaEditorTab === 'schedule' ? 'active' : ''} onClick={() => { setCbaEditorTab('schedule'); document.getElementById('cba-wage-table')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>Wage Table</button>{!viewDetail.isMasterControllerCba && <><button type="button" className={cbaEditorTab === 'details' ? 'active' : ''} onClick={() => { setCbaEditorTab('details'); document.getElementById('cba-details')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>CBA Details</button><button type="button" className={cbaEditorTab === 'components' ? 'active' : ''} onClick={() => { setCbaEditorTab('components'); document.getElementById('cba-components')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>Components</button></>}{internal && !previewPartnerOrgId && <><button type="button" className={cbaEditorTab === 'access' ? 'active' : ''} onClick={() => { setCbaEditorTab('access'); document.getElementById('cba-partner-access')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>Partner Access</button><button type="button" className={cbaEditorTab === 'versions' ? 'active' : ''} onClick={() => { setCbaEditorTab('versions'); void loadCbaVersionHistory(viewDetail.cbaId, viewDetail.id); document.getElementById('cba-version-history')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>Version History</button></>}</nav>
            {!viewDetail.isMasterControllerCba && <><div id="cba-details" className="wage-editor-meta"><label>CBA title<input value={viewDetail.title || ''} disabled={viewDetail.status !== 'draft' || !canManageView} onChange={(e) => setDetail({ ...detail, title: e.target.value })}/></label><label>Agreement reference<input value={viewDetail.agreementReference || ''} disabled={viewDetail.status !== 'draft' || !canManageView} onChange={(e) => setDetail({ ...detail, agreementReference: e.target.value })}/></label><label>Flag<input value={viewDetail.flag || ''} disabled={viewDetail.status !== 'draft' || !canManageView} onChange={(e) => setDetail({ ...detail, flag: e.target.value })} placeholder="e.g. Singapore Flag"/></label><label>Effective from<input type="date" value={String(viewDetail.effectiveFrom || '').slice(0,10)} disabled={viewDetail.status !== 'draft' || !canManageView} onChange={(e) => setDetail({ ...detail, effectiveFrom: e.target.value })}/></label><label>Effective to<input type="date" value={String(viewDetail.effectiveTo || '').slice(0,10)} disabled={viewDetail.status !== 'draft' || !canManageView} onChange={(e) => setDetail({ ...detail, effectiveTo: e.target.value })}/></label><label>Currency<input maxLength={3} value={viewDetail.currency || 'USD'} disabled={viewDetail.status !== 'draft' || !canManageView} onChange={(e) => setDetail({ ...detail, currency: e.target.value.toUpperCase() })}/></label></div>
            <div className="wage-section-title"><h3>CBA nationality coverage</h3><p>Choose the nationalities this CBA can serve.</p></div><div className="wage-check-grid">{cbaCoverageNationalities.map((n: AnyRow) => <label key={n.id}><input type="checkbox" checked={(viewDetail.nationalityIds || []).includes(n.id)} disabled={viewDetail.status !== 'draft' || !canManageView} onChange={() => setDetail((current: AnyRow) => ({ ...current, nationalityIds: current.nationalityIds.includes(n.id) ? current.nationalityIds.filter((id: string) => id !== n.id) : [...current.nationalityIds, n.id] }))}/>{n.label}</label>)}</div>

            <section id="cba-components" className="wage-components-manager">
              <div className="wage-section-title"><div><h3>Wage Components</h3><p>Add, rename, remove and reorder the fixed wage components for this CBA. Supplementary Allowance is locked and calculated automatically.</p></div><span>{(viewDetail.components || []).filter((component: AnyRow) => !component.isSystemLocked).length} fixed components</span></div>
              {viewDetail.status === 'draft' && canManageView && <div className="wage-add-component-row">
                <label>Component name<input aria-label="New wage component name" value={componentNameDraft} onChange={(e) => setComponentNameDraft(e.target.value)} placeholder="e.g. Housing Allowance" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addComponent(); } }}/></label>
                <label>Starting value for all Rank + Level rows<input aria-label="Starting value for every Rank-Level row" type="number" min="0" step="0.01" value={componentStartingValueDraft} onChange={(e) => setComponentStartingValueDraft(e.target.value)} placeholder="Optional starting value"/></label>
                <label>Insert after<select value={componentInsertAfterCode} onChange={(e) => setComponentInsertAfterCode(e.target.value)}><option value="">At end of list</option>{(viewDetail.components || []).filter((component: AnyRow) => !component.isSystemLocked).map((component: AnyRow) => <option key={component.code} value={component.code}>{component.name}</option>)}</select></label>
                <button type="button" className="wage-primary" disabled={busy} onClick={addComponent}>+ Add component</button>
                <small>Starting value is copied to every current Rank + Level row. Leave it blank to initialise every row at 0.00.</small>
              </div>}
              <div className="wage-component-manager-list">{(viewDetail.components || []).map((component: AnyRow, index: number) => <div className={`wage-component-manager-item${component.isSystemLocked ? ' locked' : ''}`} key={component.code}>
                <span className="wage-component-drag">⠿</span>{component.isSystemLocked ? <strong>{component.name} · Locked / calculated</strong> : <input aria-label={`Edit component ${component.name}`} disabled={viewDetail.status !== 'draft' || !canManageView} value={component.name} onChange={(e) => updateComponentName(component.code, e.target.value)}/>}
                {!component.isSystemLocked && <div className="wage-component-order-actions"><button type="button" aria-label={`Move ${component.name} up`} disabled={!canManageView || viewDetail.status !== 'draft' || index === 0} onClick={() => moveComponent(component.code, -1)}>↑</button><button type="button" aria-label={`Move ${component.name} down`} disabled={!canManageView || viewDetail.status !== 'draft' || index === (viewDetail.components || []).filter((item: AnyRow) => !item.isSystemLocked).length - 1} onClick={() => moveComponent(component.code, 1)}>↓</button><button type="button" className="wage-component-remove" disabled={!canManageView || viewDetail.status !== 'draft'} onClick={() => { if (window.confirm(`Remove ${component.name} and its values from this draft?`)) removeComponent(component.code); }}>×</button></div>}
              </div>)}</div>
            </section></>}
            <div id="cba-wage-table" className="wage-section-title wage-cba-schedule-heading"><div><h3>Rank + Level component schedule</h3><p>Fixed components are entered separately for every Rank and Level. Choose a nationality to inspect this version’s saved Base Total and calculated Supplementary Allowance. Master Control changes apply only to new CBA versions.</p></div><label className="wage-cba-base-total-nationality">Base Total nationality<select value={cbaDisplayNationalityId} onChange={(e) => setCbaDisplayNationalityId(e.target.value)} disabled={!viewDetail.nationalities?.length}>{(viewDetail.nationalities || []).map((nationality: AnyRow) => <option key={nationality.id} value={nationality.id}>{nationality.label}</option>)}</select></label>{internal && !previewPartnerOrgId && <div className="wage-cba-table-export-actions"><button type="button" className="wage-secondary" disabled={busy || !cbaDisplayNationalityId} onClick={() => void downloadCbaTable('csv')}>Export CBA CSV</button><AdminOnlyWagePdfAction roles={me?.roles}><button type="button" className="wage-secondary" disabled={busy || !cbaDisplayNationalityId} onClick={() => void downloadCbaTable('pdf')}>Print full CBA PDF</button></AdminOnlyWagePdfAction></div>}</div>
            <div className="wage-excel-toolbar wage-cba-schedule-excel-toolbar"><div><strong>Wage schedule table</strong><small>Drag column edges to resize, double-click to auto-fit, drag row edges to change row height, hide optional columns or reset layout.</small></div>{renderExcelColumnManager('cba-schedule', cbaScheduleColumns)}</div>
            <div className="wage-table-wrap wage-cba-level-schedule-wrap"><table className="wage-table wage-schedule-table wage-cba-level-schedule wage-excel-configurable-table" style={{ width: `max(100%, ${getExcelTableWidth('cba-schedule', cbaScheduleColumns)}px)` }}><colgroup>{cbaScheduleColumns.map((column) => <col key={column.id} style={getExcelColumnStyle('cba-schedule', column)}/>)}</colgroup><thead><tr>{cbaScheduleColumns.map((column) => {
              const componentCode = column.id.startsWith('component:') ? column.id.slice('component:'.length) : '';
              const component = componentCode ? (viewDetail.components || []).find((item: AnyRow) => item.code === componentCode) : null;
              return <th key={column.id} style={getExcelColumnStyle('cba-schedule', column)} className={column.id === 'base-total' ? 'wage-money-heading wage-base-total-heading' : column.id === 'supplementary' ? 'wage-money-heading wage-supplementary-heading' : ''}>
                {column.id === 'row-number' ? '#' : column.id === 'rank' ? 'Rank' : column.id === 'level' ? 'Level' : column.id === 'description' ? 'Description' : column.id === 'supplementary' ? <>Supplementary Allowance<small>Calculated · locked</small></> : column.id === 'base-total' ? <>Base Total<small>Master Control</small></> : column.id === 'status' ? 'Status' : component ? <div className="wage-component-header"><span>{viewDetail.status === 'draft' && canManageView ? <input aria-label={`Edit component name ${component.name}`} value={component.name} onChange={(e) => updateComponentName(component.code, e.target.value)}/> : component.name}</span>{viewDetail.status === 'draft' && canManageView && <div className="wage-component-order-actions"><button type="button" aria-label={`Move ${component.name} up`} disabled={(viewDetail.components || []).filter((item: AnyRow) => !item.isSystemLocked).findIndex((item: AnyRow) => item.code === component.code) === 0} onClick={() => moveComponent(component.code, -1)}>↑</button><button type="button" aria-label={`Move ${component.name} down`} disabled={(viewDetail.components || []).filter((item: AnyRow) => !item.isSystemLocked).findIndex((item: AnyRow) => item.code === component.code) === (viewDetail.components || []).filter((item: AnyRow) => !item.isSystemLocked).length - 1} onClick={() => moveComponent(component.code, 1)}>↓</button><button type="button" className="wage-component-remove" aria-label={`Remove ${component.name}`} onClick={() => removeComponent(component.code)}>×</button></div>}</div> : column.label}
                {renderExcelResizeHandle('cba-schedule', column)}
              </th>;
            })}</tr></thead><tbody>{(viewDetail.rankLevels || []).filter((level: AnyRow) => level.isActive !== false || internal).map((level: AnyRow, rowIndex: number) => {
              const fixedComponents = (viewDetail.components || []).filter((component: AnyRow) => !component.isSystemLocked);
              const baseInfo = level.baseTotals?.[cbaDisplayNationalityId] || {};
              const baseTotal = baseInfo.baseTotal;
              const liveFixedTotal = fixedComponents.reduce((sum: number, component: AnyRow) => {
                const raw = level.amounts?.[component.code];
                const parsed = raw === null || raw === undefined || String(raw).trim() === '' ? 0 : Number(raw);
                return sum + (Number.isFinite(parsed) ? parsed : 0);
              }, 0);
              const canCalculateLive = canManageView && baseTotal !== null && baseTotal !== undefined;
              const incomplete = canCalculateLive ? false : (baseInfo.incomplete === undefined ? (baseTotal === null || baseTotal === undefined) : Boolean(baseInfo.incomplete));
              const supplementary = canCalculateLive ? Number((Number(baseTotal) - liveFixedTotal).toFixed(2)) : (baseInfo.supplementaryAllowance === null || baseInfo.supplementaryAllowance === undefined ? null : Number(baseInfo.supplementaryAllowance));
              const negative = canCalculateLive ? supplementary !== null && supplementary < 0 : (baseInfo.negative === undefined ? supplementary !== null && supplementary < 0 : Boolean(baseInfo.negative));
              return <tr key={level.id} style={getExcelRowStyle('cba-schedule', level.id)} className={`${incomplete ? 'wage-row-incomplete' : ''} ${negative ? 'wage-row-negative' : ''}`}>
                {cbaScheduleColumns.map((column) => {
                  const componentCode = column.id.startsWith('component:') ? column.id.slice('component:'.length) : '';
                  const component = componentCode ? fixedComponents.find((item: AnyRow) => item.code === componentCode) : null;
                  const cellStyle = getExcelColumnStyle('cba-schedule', column);
                  if (column.id === 'row-number') return <td key={column.id} style={cellStyle} className="wage-row-number">{rowIndex + 1}{renderExcelRowResizeHandle('cba-schedule', level.id)}</td>;
                  if (column.id === 'rank') return <td key={column.id} style={cellStyle}><strong>{level.rankName}</strong>{!level.isActive && <small className="wage-subline">Inactive level</small>}</td>;
                  if (column.id === 'level') return <td key={column.id}>{level.isSingleEntry ? '—' : level.levelLabel}</td>;
                  if (column.id === 'description') return <td key={column.id} style={cellStyle} className="wage-description-value">{level.description || <span className="wage-na">—</span>}</td>;
                  if (component) return <td key={column.id} style={cellStyle} className="wage-currency-cell">{viewDetail.status === 'draft' && canManageView ? <input aria-label={`${level.rankName} ${level.levelLabel || 'single entry'} ${component.name}`} className="wage-currency-input" type="number" min="0" step="0.01" placeholder="0.00" value={level.amounts?.[component.code] === null || level.amounts?.[component.code] === undefined || String(level.amounts[component.code]).trim() === '' ? '0.00' : level.amounts[component.code]} onChange={(e) => setDetail((current: AnyRow) => ({ ...current, rankLevels: (current.rankLevels || []).map((row: AnyRow) => row.id === level.id ? { ...row, amounts: { ...(row.amounts || {}), [component.code]: e.target.value } } : row) }))} onBlur={(e) => { if (e.target.value.trim() === '') setDetail((current: AnyRow) => ({ ...current, rankLevels: (current.rankLevels || []).map((row: AnyRow) => row.id === level.id ? { ...row, amounts: { ...(row.amounts || {}), [component.code]: '0.00' } } : row) })); }}/> : <span className="wage-money">{level.amounts?.[component.code] === null || level.amounts?.[component.code] === undefined ? '0.00' : money(level.amounts[component.code], viewDetail.currency)}</span>}</td>;
                  if (column.id === 'supplementary') return <td key={column.id} style={cellStyle} className={`wage-currency-cell wage-supplementary-cell ${negative ? 'wage-cell-warning' : ''}`}>{incomplete ? <span className="wage-incomplete-label">Incomplete</span> : supplementary === null ? <span className="wage-incomplete-label">Restricted</span> : <strong className={negative ? 'wage-negative-value' : 'wage-money'}>{money(supplementary, viewDetail.currency)}</strong>}{negative && <small className="wage-negative-warning">Fixed components exceed Base Total</small>}</td>;
                  if (column.id === 'base-total') return <td key={column.id} style={cellStyle} className="wage-currency-cell wage-base-total-cell">{baseTotal === null || baseTotal === undefined ? <span className="wage-incomplete-label">Incomplete</span> : <strong className="wage-money">{money(baseTotal, viewDetail.currency)}</strong>}</td>;
                  if (column.id === 'status') return <td key={column.id} style={cellStyle} className="wage-status-cell">{negative ? <span className="wage-row-flag negative" title="Fixed components exceed Base Total">!</span> : incomplete ? <span className="wage-row-flag incomplete" title="A required amount is incomplete">!</span> : <span className="wage-row-flag complete" title="All values are complete">✓</span>}</td>;
                  return <td key={column.id} style={cellStyle}>—</td>;
                })}
              </tr>;
            })}
            {!(viewDetail.rankLevels || []).length && <tr><td colSpan={cbaScheduleColumns.filter((column) => !getExcelColumnPreference('cba-schedule', column).hidden).length} className="wage-empty">No Rank-Level entries exist. Add levels in Rank Register first.</td></tr>}
          </tbody></table></div>
            <div className="wage-cba-calculation-note">Base Total and fixed component values are saved in this CBA version. Supplementary Allowance = saved Base Total − sum of fixed components. Unchanged components default to 0.00 and the allowance recalculates as you edit. Any negative result requires explicit confirmation before saving.</div>

            {internal && !previewPartnerOrgId && cbaVersionHistoryOpen && <section id="cba-version-history" className="wage-version-history">
              <div className="wage-section-title"><div><h3>Version History</h3><p>Audit trail and wage-by-wage comparison for every version of this CBA. Partner users cannot access this Admin history.</p></div><div className="wage-actions"><button type="button" className="wage-secondary" disabled={cbaVersionHistoryLoading} onClick={() => void loadCbaVersionHistory(viewDetail.cbaId, viewDetail.id)}>Refresh history</button><button type="button" className="wage-secondary wage-history-close" aria-label="Close version history" onClick={() => { setCbaVersionHistoryOpen(false); setCbaVersionComparison(null); setCbaEditorTab('schedule'); document.getElementById('cba-wage-table')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>× Close history</button></div></div>
              {cbaVersionHistoryLoading && <div className="wage-empty">Loading version history…</div>}
              <div className="wage-table-wrap"><table className="wage-table wage-cba-version-history-table"><thead><tr><th>Version</th><th>Status</th><th>Effective date</th><th>Created by / when</th><th>Submitted by / when</th><th>Approved by / when</th><th>Published by / when</th><th>Summary</th><th>Actions</th></tr></thead><tbody>{(cbaVersionHistory?.versions || []).map((item: AnyRow) => <tr key={item.id} onClick={() => void compareHistoryVersion(item.id)} className="wage-version-history-row"><td><strong>v{item.versionNumber}</strong>{item.isInitial && <small>Initial version</small>}</td><td><span className={`wage-status ${item.status}`}>{String(item.status).replace('_', ' ')}</span></td><td>{item.effectiveFrom || '—'}{item.effectiveTo ? <small>to {item.effectiveTo}</small> : null}</td><td>{item.createdByName}<small>{item.createdAt ? new Date(item.createdAt).toLocaleString() : '—'}</small></td><td>{item.submittedByName}<small>{item.submittedAt ? new Date(item.submittedAt).toLocaleString() : '—'}</small></td><td>{item.approvedByName}<small>{item.approvedAt ? new Date(item.approvedAt).toLocaleString() : '—'}</small></td><td>{item.publishedByName}<small>{item.publishedAt ? new Date(item.publishedAt).toLocaleString() : '—'}</small></td><td>{item.changeSummary}</td><td className="wage-actions"><button type="button" onClick={(event) => { event.stopPropagation(); void compareHistoryVersion(item.id); }}>Compare</button><button type="button" onClick={(event) => { event.stopPropagation(); void openEditor(item.id); }}>Open</button>{!viewDetail.isMasterControllerCba && ['approved', 'published'].includes(item.status) && <button type="button" onClick={(event) => { event.stopPropagation(); void createDraftFromVersion(item); }}>New draft</button>}</td></tr>)}</tbody></table>{!cbaVersionHistoryLoading && !(cbaVersionHistory?.versions || []).length && <div className="wage-empty">Select Refresh history to load version records.</div>}</div>
              {(cbaVersionHistory?.versions || []).length > 0 && <div className="wage-version-compare-panel">
                <div className="wage-section-title"><div><h3>{cbaVersionComparison?.title || 'Compare versions'}</h3><p>Compare any two versions. Version 1 is an initial snapshot and has no preceding change table.</p></div><div className="wage-actions"><button type="button" className="wage-secondary" disabled={!cbaVersionComparison || cbaVersionComparison.initialVersion || busy} onClick={() => void downloadCbaVersionComparison('csv')}>Export CSV</button><AdminOnlyWagePdfAction roles={me?.roles}><button type="button" className="wage-secondary" disabled={!cbaVersionComparison || cbaVersionComparison.initialVersion || busy} onClick={() => void downloadCbaVersionComparison('pdf')}>Export PDF</button></AdminOnlyWagePdfAction></div></div>
                <div className="wage-version-compare-selectors"><label>From version<select value={compareFromVersionId} onChange={(event) => setCompareFromVersionId(event.target.value)}><option value="">Previous version (automatic)</option>{[...(cbaVersionHistory?.versions || [])].sort((a: AnyRow, b: AnyRow) => Number(a.versionNumber) - Number(b.versionNumber)).map((item: AnyRow) => <option key={item.id} value={item.id}>v{item.versionNumber} · {item.status}</option>)}</select></label><label>To version<select value={compareToVersionId} onChange={(event) => setCompareToVersionId(event.target.value)}>{[...(cbaVersionHistory?.versions || [])].sort((a: AnyRow, b: AnyRow) => Number(a.versionNumber) - Number(b.versionNumber)).map((item: AnyRow) => <option key={item.id} value={item.id}>v{item.versionNumber} · {item.status}</option>)}</select></label><button type="button" className="wage-primary" disabled={!compareToVersionId || comparisonLoading} onClick={() => void runCbaVersionComparison(compareFromVersionId, compareToVersionId)}>{comparisonLoading ? 'Comparing…' : 'Compare'}</button></div>
                {cbaVersionComparison?.initialVersion ? <div className="wage-initial-version-note"><strong>Initial version</strong><span>Version 1 has no earlier version to compare with. Its saved values are the baseline for future comparisons.</span></div> : cbaVersionComparison && <>
                  <div className="wage-version-diff-filters"><label>Rank<select value={comparisonFilters.rank} onChange={(event) => setComparisonFilters((current) => ({ ...current, rank: event.target.value }))}><option value="">All ranks</option>{[...new Set(allComparisonChanges.map((item: AnyRow) => item.rankName))].sort().map((value: string) => <option key={value} value={value}>{value}</option>)}</select></label><label>Level<select value={comparisonFilters.level} onChange={(event) => setComparisonFilters((current) => ({ ...current, level: event.target.value }))}><option value="">All levels</option>{[...new Set(allComparisonChanges.map((item: AnyRow) => item.level).filter(Boolean))].sort().map((value: string) => <option key={value} value={value}>{value}</option>)}</select></label><label>Component<select value={comparisonFilters.component} onChange={(event) => setComparisonFilters((current) => ({ ...current, component: event.target.value }))}><option value="">All components</option>{[...new Set(allComparisonChanges.map((item: AnyRow) => item.component))].sort().map((value: string) => <option key={value} value={value}>{value}</option>)}</select></label><label>Nationality<select value={comparisonFilters.nationality} onChange={(event) => setComparisonFilters((current) => ({ ...current, nationality: event.target.value }))}><option value="">All nationalities</option>{[...new Set(allComparisonChanges.map((item: AnyRow) => item.nationality).filter(Boolean))].sort().map((value: string) => <option key={value} value={value}>{value}</option>)}</select></label><label className="wage-changed-only-toggle"><input type="checkbox" checked={changedValuesOnly} onChange={(event) => setChangedValuesOnly(event.target.checked)}/> Changed values only</label><span>{visibleComparisonChanges.length} of {allComparisonChanges.length} rows</span></div>
                  <div className="wage-change-groups">{comparisonGroups.map((group) => <div className="wage-change-group" key={group.key}><button type="button" className="wage-change-group-heading" onClick={() => setCollapsedChangeGroups((current) => ({ ...current, [group.key]: !current[group.key] }))}><span>{collapsedChangeGroups[group.key] ? '▸' : '▾'}</span><strong>{group.rankName}</strong><span>· {group.level}</span><small>{group.rows.length} change row(s)</small></button>{!collapsedChangeGroups[group.key] && <div className="wage-table-wrap"><table className="wage-table wage-version-diff-table"><thead><tr><th>Rank</th><th>Level</th><th>Nationality</th><th>Component</th><th>Before</th><th>After</th><th>Change (+/− amount and %)</th><th>Changed by</th><th>Changed on</th></tr></thead><tbody>{group.rows.map((item: AnyRow) => { const label = item.changeType === 'added' ? 'Added' : item.changeType === 'removed' ? 'Removed' : item.changeType === 'incomplete' ? 'Incomplete' : item.changeType === 'increase' ? 'Increase' : item.changeType === 'decrease' ? 'Decrease' : 'No change'; const changeText = ['added', 'removed', 'incomplete'].includes(item.changeType) ? label : `${item.changeAmount > 0 ? '+' : ''}${money(item.changeAmount, viewDetail.currency || 'USD')}${item.changePercent === null ? '' : ` (${item.changePercent > 0 ? '+' : ''}${item.changePercent}%)`}`; return <tr key={item.key}><td>{item.rankName}</td><td>{item.level}</td><td>{item.nationality || '—'}</td><td>{item.component}</td><td>{item.before === null ? <span className="wage-diff-tag incomplete">Incomplete</span> : money(item.before, viewDetail.currency || 'USD')}</td><td>{item.after === null ? <span className="wage-diff-tag incomplete">Incomplete</span> : money(item.after, viewDetail.currency || 'USD')}</td><td><span className={`wage-diff-tag ${item.changeType}`}>{changeText}</span></td><td>{item.changedBy || '—'}</td><td>{item.changedOn ? new Date(item.changedOn).toLocaleString() : '—'}</td></tr>; })}</tbody></table></div>}</div>)}{!comparisonGroups.length && <div className="wage-empty">No rows match the selected filters.</div>}</div>
                </>}
              </div>}
            </section>}
            {internal && !previewPartnerOrgId && cbaEditorTab === 'access' && <>
              <div id="cba-partner-access" className="wage-section-title">
                <div><h3>Manning Partner access controls</h3><p>Choose each partner explicitly, then assign permitted nationalities and visible wage components independently. Base Total is always visible for permitted nationalities.</p></div>
              </div>
              <div className="wage-excel-toolbar wage-partner-access-toolbar">
                <div><strong>Partner access table</strong><small>Drag column edges to resize, double-click to auto-fit, adjust exact widths in Columns, and drag row edges to change row height.</small></div>
                {renderExcelColumnManager('partner-access', partnerAccessExcelColumns)}
              </div>
              <div className="wage-table-wrap wage-partner-access-wrap">
                <table className="wage-table wage-partner-access-table wage-excel-configurable-table" style={{ width: `max(100%, ${getExcelTableWidth('partner-access', partnerAccessExcelColumns)}px)` }}>
                  <colgroup>{partnerAccessExcelColumns.map((column) => <col key={column.id} style={getExcelColumnStyle('partner-access', column)}/>)}</colgroup>
                  <thead><tr>{partnerAccessExcelColumns.map((column) => <th key={column.id} style={getExcelColumnStyle('partner-access', column)}>{column.label}{renderExcelResizeHandle('partner-access', column)}</th>)}</tr></thead>
                  <tbody>{partners.map((partner: AnyRow, partnerIndex: number) => {
                    const orgId = orgKey(partner.organisationId || partner.id);
                    const partnerRowKey = orgId || `partner-${partner.email || partner.name || partnerIndex}`;
                    const scope = partnerScopes[orgId] || { all: false, ids: [], componentsAll: true, componentIds: [] };
                    const linkedNationalityIds = (viewDetail.nationalities || []).map((item: AnyRow) => String(item.id));
                    const isEditableScope = canManage && viewDetail.status !== 'in_review' && Boolean(orgId);
                    return <tr key={partnerRowKey} style={getExcelRowStyle('partner-access', partnerRowKey)}>
                      <td style={getExcelColumnStyle('partner-access', partnerAccessExcelColumns[0])}>
                        <strong>{partner.name || partner.email || 'Manning Partner'}</strong>
                        {!orgId && <small className="wage-component-pending-save">Missing organisation ID — refresh partner list before assigning access.</small>}
                        {renderExcelRowResizeHandle('partner-access', partnerRowKey)}
                      </td>
                      <td style={getExcelColumnStyle('partner-access', partnerAccessExcelColumns[1])}>
                        <select disabled={!isEditableScope} value={scope.all ? 'all' : scope.ids.length ? 'selected' : 'none'} onChange={(e) => {
                          const mode = e.target.value;
                          setPartnerScopes((current) => {
                            const prior = current[orgId] || { all: false, ids: [], componentsAll: true, componentIds: [] };
                            return { ...current, [orgId]: { ...prior, all: mode === 'all', ids: mode === 'all' ? [] : mode === 'none' ? [] : (prior.all ? linkedNationalityIds : prior.ids) } };
                          });
                        }}><option value="none">No access</option><option value="all">All CBA nationalities</option><option value="selected">Selected nationalities</option></select>
                      </td>
                      <td style={getExcelColumnStyle('partner-access', partnerAccessExcelColumns[2])}>
                        <div className="wage-partner-scope-tools">
                          <button type="button" disabled={!isEditableScope || scope.all || !viewDetail.nationalities?.length} onClick={() => setPartnerScopes((current) => ({ ...current, [orgId]: { ...(current[orgId] || scope), all: false, ids: linkedNationalityIds } }))}>Select all</button>
                          <button type="button" disabled={!isEditableScope || scope.all} onClick={() => setPartnerScopes((current) => ({ ...current, [orgId]: { ...(current[orgId] || scope), all: false, ids: [] } }))}>Clear</button>
                        </div>
                        <div className="wage-inline-checks">{(viewDetail.nationalities || []).map((n: AnyRow, nationalityIndex: number) => <label key={String(n.id || n.code || `${n.label}-${nationalityIndex}`)}><input type="checkbox" disabled={!isEditableScope || scope.all || !n.id} checked={scope.all || scope.ids.includes(String(n.id))} onChange={() => {
                          if (!n.id) return;
                          setPartnerScopes((current) => {
                            const prior = current[orgId] || scope;
                            const nationalityId = String(n.id);
                            return { ...current, [orgId]: { ...prior, all: false, ids: prior.ids.includes(nationalityId) ? prior.ids.filter((id: string) => id !== nationalityId) : [...prior.ids, nationalityId] } };
                          });
                        }}/>{n.label}</label>)}</div>
                        <small>{scope.all ? 'All nationalities assigned' : `${scope.ids.length} of ${viewDetail.nationalities?.length || 0} selected`}</small>
                      </td>
                      <td style={getExcelColumnStyle('partner-access', partnerAccessExcelColumns[3])}>
                        <div className="wage-partner-scope-tools">
                          <button type="button" disabled={!isEditableScope || !(scope.all || scope.ids.length)} onClick={() => setPartnerScopes((current) => ({ ...current, [orgId]: { ...(current[orgId] || scope), componentsAll: true, componentIds: [] } }))}>All optional components</button>
                          <button type="button" disabled={!isEditableScope || !(scope.all || scope.ids.length)} onClick={() => setPartnerScopes((current) => ({ ...current, [orgId]: { ...(current[orgId] || scope), componentsAll: false, componentIds: [] } }))}>Clear optional</button>
                        </div>
                        <div className="wage-inline-checks">{(viewDetail.components || []).map((component: AnyRow, componentIndex: number) => {
                          const isBaseTotal = component.code === 'BASE_TOTAL' || component.isBaseTotal === true;
                          const componentId = component.id ? String(component.id) : '';
                          const componentKey = componentId || String(component.code || `${component.name || 'component'}-${componentIndex}`);
                          const persisted = Boolean(componentId);
                          return <label key={componentKey} className={isBaseTotal ? 'wage-base-total-access-option' : undefined} title={isBaseTotal ? 'Base Total is always visible to partners for permitted nationalities.' : (!persisted ? 'Save CBA changes before selecting this component individually.' : undefined)}>
                            <input type="checkbox" disabled={isBaseTotal || !isEditableScope || !(scope.all || scope.ids.length > 0) || !persisted} checked={isBaseTotal || scope.componentsAll || (persisted && scope.componentIds.includes(componentId))} onChange={() => {
                              if (!persisted || isBaseTotal) return;
                              setPartnerScopes((current) => {
                                const prior = current[orgId] || scope;
                                const allIds = (viewDetail.components || []).filter((item: AnyRow) => item.id && item.code !== 'BASE_TOTAL').map((item: AnyRow) => String(item.id));
                                const nextIds = prior.componentsAll ? allIds.filter((id: string) => id !== componentId) : prior.componentIds.includes(componentId) ? prior.componentIds.filter((id: string) => id !== componentId) : [...prior.componentIds, componentId];
                                return { ...current, [orgId]: { ...prior, componentsAll: false, componentIds: nextIds } };
                              });
                            }}/>
                            <span>{component.name}</span>{isBaseTotal ? <small className="wage-base-total-always-visible">Always visible</small> : (!persisted && <small className="wage-component-pending-save">Save first</small>)}
                          </label>;
                        })}</div>
                        <small>{scope.componentsAll ? 'Base Total + all optional components visible' : `Base Total + ${scope.componentIds.length} optional component(s) visible`}</small>
                      </td>
                    </tr>;
                  })}</tbody>
                </table>
              </div>
            </>}
            <div className="wage-editor-actions">{!viewDetail.isMasterControllerCba && viewDetail.status === 'draft' && canManageView && <><button className="wage-secondary" disabled={busy} onClick={saveCbaDraft}>Save as Draft</button><button className="wage-primary" disabled={busy} onClick={saveCbaDraft}>Save changes</button>{canAdministerView && <button className="wage-danger" disabled={busy} onClick={requestDeleteDraft}>Delete Draft</button>}<button className="wage-primary" disabled={busy} onClick={submitForReview}>Submit for Review</button></>}{!viewDetail.isMasterControllerCba && viewDetail.status === 'in_review' && canApproveView && <button className="wage-primary" disabled={busy} onClick={approve}>Approve CBA</button>}{!viewDetail.isMasterControllerCba && viewDetail.status === 'approved' && canPublishView && <button className="wage-primary" disabled={busy} onClick={publish}>Publish CBA</button>}{viewDetail.isMasterControllerCba && <span className="wage-footnote">System-managed and immutable. Every Master Control update creates a new version automatically.</span>}{!viewDetail.isMasterControllerCba && viewDetail.status === 'published' && <span className="wage-footnote">Published version is read-only. Use Edit CBA to create a new draft; the published version remains unchanged.</span>}{!viewDetail.isMasterControllerCba && canManageView && ['approved', 'published'].includes(viewDetail.status) && <button className="wage-secondary" disabled={busy} onClick={createNewVersion}>Edit CBA · Create Draft</button>}{canManageView && ['draft', 'approved', 'published'].includes(viewDetail.status) && <button className="wage-secondary" disabled={busy} onClick={saveAccess}>Save Partner Access</button>}{!viewDetail.isMasterControllerCba && canAdministerView && <button className="wage-danger" disabled={busy} onClick={requestDeleteMaster}>Delete Complete CBA</button>}</div>
          </>}
        </>}
      </section>}

      {tab === 'reports' && internal && <section className="wage-panel"><div className="wage-panel-heading"><div><h2>Reports &amp; Exports</h2><p>Generate a full itemized CBA schedule or a separate total-wage report. Each export respects the selected CBA version and nationality.</p></div></div><div className="wage-report-toolbar"><label>Report nationality<select value={reportNationalityId} onChange={(e) => { setReportNationalityId(e.target.value); setError(''); }}><option value="">Use first nationality on each CBA</option>{activeNationalities.map((item: AnyRow) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>{reportNationalityId && <div className="wage-report-filter-status"><span>Showing {reportVersions.length} CBA version{reportVersions.length === 1 ? '' : 's'} assigned to {activeNationalities.find((item: AnyRow) => item.id === reportNationalityId)?.label || 'the selected nationality'}.</span><button type="button" className="wage-link-button" onClick={() => { setReportNationalityId(''); setError(''); }}>Clear filter</button></div>}</div><div className="wage-table-wrap"><table className="wage-table"><thead><tr><th>CBA</th><th>Version</th><th>Nationalities</th><th>Effective from</th><th>Status</th><th>Full CBA exports</th><th>Total Wage report</th></tr></thead><tbody>{reportVersions.map((version: AnyRow) => <tr key={version.id}><td><strong>{version.title}</strong></td><td>v{version.versionNumber}</td><td>{(version.nationalityIds || []).map((id: string) => data?.nationalities?.find((n: AnyRow) => n.id === id)?.label).filter(Boolean).join(', ') || '—'}</td><td>{version.effectiveFrom}</td><td><span className={`wage-status ${version.status}`}>{String(version.status).replace('_', ' ')}</span></td><td className="wage-actions"><button type="button" disabled={Boolean(reportBusyId)} onClick={() => void downloadReportFile(version, 'csv', 'cba')}>CSV</button><AdminOnlyWagePdfAction roles={me?.roles}><button type="button" disabled={Boolean(reportBusyId)} onClick={() => void downloadReportFile(version, 'pdf', 'cba')}>Full CBA PDF</button></AdminOnlyWagePdfAction></td><td><AdminOnlyWagePdfAction roles={me?.roles}><button type="button" disabled={Boolean(reportBusyId)} onClick={() => void downloadReportFile(version, 'pdf', 'wage')}>Total Wage PDF</button></AdminOnlyWagePdfAction></td></tr>)}</tbody></table>{!reportVersions.length && <div className="wage-empty">{reportNationalityId ? <>No CBA versions include {activeNationalities.find((item: AnyRow) => item.id === reportNationalityId)?.label || 'the selected nationality'}. Choose another nationality or clear the filter.</> : 'No CBA versions are available for reporting.'}</div>}</div><p className="wage-footnote">Full CBA exports include component amounts, Supplementary Allowance and Base Total. Total Wage PDFs contain the comparison summary only.</p></section>}

      {tab === 'backup' && internal && <section className="wage-panel"><div className="wage-panel-heading"><div><h2>Backup &amp; Restore</h2><p>Download the wage configuration, Rank-Level data, Master Control Base Totals, CBA versions, component amounts and access scopes for secure storage.</p></div></div><div className="wage-backup-card"><div><strong>Wage configuration backup</strong><p>Creates a JSON snapshot of the currently accessible Admin data and all CBA version details. The backup includes historical versions and Partner access assignments.</p></div><button type="button" className="wage-primary" disabled={busy} onClick={() => void downloadWorkspaceBackup()}>{busy ? 'Preparing backup…' : 'Download full backup'}</button></div><div className="wage-import-warning">Restore is intentionally not exposed as a browser upload action. To restore a backup, use a reviewed database restore or a controlled import so existing published versions and audit history are not overwritten accidentally.</div></section>}

      {tab === 'wage-scale' && <section className="wage-panel"><div className="wage-panel-heading"><div><h2>{partnerWageScaleView ? 'Total Wages' : 'Total Wages Comparison'}</h2><p>{partnerWageScaleView ? 'View the final Total Wage for each saved Rank + Level row for your assigned nationalities.' : 'Compare only the final Total Wage for each saved Rank + Level row. Description is shared from Rank Register. Component details remain in the individual CBA schedule, not this comparison table.'}</p></div><div className="wage-header-actions"><AdminOnlyWagePdfAction roles={me?.roles}><button className="wage-primary" disabled={busy || !selectedVersionId} onClick={report}>Download Wage Table PDF</button></AdminOnlyWagePdfAction>{internal && !previewPartnerOrgId && <><button type="button" className="wage-secondary" disabled={busy || !selectedVersionId || filterNationalities.length === 0} onClick={() => void downloadCbaTable('csv')}>Download CBA CSV</button><AdminOnlyWagePdfAction roles={me?.roles}><button type="button" className="wage-secondary" disabled={busy || !selectedVersionId || filterNationalities.length === 0} onClick={() => void downloadCbaTable('pdf')}>Download CBA PDF</button></AdminOnlyWagePdfAction></>}</div></div>
        <div className="wage-filter-bar wage-total-wages-filters">
          <label>{partnerWageScaleView ? 'Wage Scale' : 'CBA / version'}<select value={selectedVersionId} onChange={(e) => { setSelectedVersionId(e.target.value); setSelectedNationalities(null); setSelectedRanks(null); setSelectedLevels(null); }}><option value="">{partnerWageScaleView ? 'Select Wage Scale' : 'Select CBA'}</option>{versionsForCurrentView.map((version: AnyRow) => <option key={version.id} value={version.id}>{partnerWageScaleView ? partnerWageScaleTitle(version.title) : version.title} · v{version.versionNumber} ({version.status})</option>)}</select></label>
          <div className="wage-filter-multi wage-filter-nationality-dropdown-wrap"><strong>Nationalities</strong><details className="wage-cba-nationality-dropdown"><summary><span>Select nationalities</span><strong>{selectedNationalities === null ? `All ${filterNationalities.length} selected` : `${selectedNationalities.length} of ${filterNationalities.length} selected`}</strong><span className="wage-dropdown-caret">⌄</span></summary><div className="wage-cba-nationality-menu"><div className="wage-cba-nationality-menu-actions"><strong>Visible wage columns</strong><button type="button" onClick={() => setSelectedNationalities(null)}>Select all</button><button type="button" onClick={() => setSelectedNationalities([])}>Unselect all</button></div><div className="wage-cba-nationality-options">{filterNationalities.map((n: AnyRow) => <label key={n.id}><input type="checkbox" checked={selectedNationalities === null || selectedNationalities.includes(n.id)} onChange={() => toggleNationalitySelection(selectedNationalities, setSelectedNationalities, n.id, filterNationalities)}/><span>{n.label}</span></label>)}</div></div></details><small>{internal && !previewPartnerOrgId ? 'All active Nationality Register entries are available for Admin comparison. Nationalities outside this CBA use Master Control reference values.' : 'Only nationalities assigned to this account can be selected.'}</small><small className="wage-selected-count">{selectedNationalities === null ? filterNationalities.length : selectedNationalities.length} of {filterNationalities.length} selected</small></div>
          <div className="wage-filter-multi wage-total-filter-group">
            <div className="wage-total-filter-heading">
              <strong>Rank</strong>
              <span>{selectedRanks === null ? `All ${(matrix?.ranks || []).length} selected` : `${selectedRanks.length} selected`}</span>
            </div>
            <div className="wage-total-filter-actions">
              <button type="button" disabled={!(matrix?.ranks || []).length || selectedRanks === null} onClick={() => setSelectedRanks(null)}>Select all</button>
              <button type="button" disabled={!(matrix?.ranks || []).length || (selectedRanks !== null && selectedRanks.length === 0)} onClick={() => setSelectedRanks([])}>Deselect all</button>
            </div>
            <div className="wage-total-filter-options">
              {(matrix?.ranks || []).length ? (matrix?.ranks || []).map((item: AnyRow) => {
                const allIds = (matrix?.ranks || []).map((rank: AnyRow) => String(rank.id));
                return <label key={item.id}><input type="checkbox" checked={selectedRanks === null || selectedRanks.includes(String(item.id))} onChange={() => toggleTotalWageFilterSelection(selectedRanks, setSelectedRanks, String(item.id), allIds)}/><span>{item.name}</span></label>;
              }) : <small className="wage-filter-empty">No saved ranks for this CBA.</small>}
            </div>
          </div>
          <div className="wage-filter-multi wage-total-filter-group">
            <div className="wage-total-filter-heading">
              <strong>Level</strong>
              <span>{selectedLevels === null ? `All ${(matrix?.levels || []).length} selected` : `${selectedLevels.length} selected`}</span>
            </div>
            <div className="wage-total-filter-actions">
              <button type="button" disabled={!(matrix?.levels || []).length || selectedLevels === null} onClick={() => setSelectedLevels(null)}>Select all</button>
              <button type="button" disabled={!(matrix?.levels || []).length || (selectedLevels !== null && selectedLevels.length === 0)} onClick={() => setSelectedLevels([])}>Deselect all</button>
            </div>
            <div className="wage-total-filter-options">
              {(matrix?.levels || []).length ? (matrix?.levels || []).map((item: AnyRow) => {
                const key = String(item.key || item.id);
                const allKeys = (matrix?.levels || []).map((level: AnyRow) => String(level.key || level.id));
                return <label key={key}><input type="checkbox" checked={selectedLevels === null || selectedLevels.includes(key)} onChange={() => toggleTotalWageFilterSelection(selectedLevels, setSelectedLevels, key, allKeys)}/><span>{item.label}</span></label>;
              }) : <small className="wage-filter-empty">No saved levels for this CBA.</small>}
            </div>
          </div>
        </div>
        {renderSearchControl('Search Total Wages', wageSearch, setWageSearch, filteredMatrixRows.length, 'Search rank, level or description')}
        {selectedNationalities !== null && selectedNationalities.length === 0 && <div className="wage-empty wage-nationality-empty">Select at least one nationality to view Base Totals.</div>}
        {matrix && <><div className="wage-summary-strip"><span><strong>{filteredMatrixRows.length}</strong> saved Master Control rows</span><span><strong>{matrix.nationalities.length}</strong> nationalities visible</span><span><strong>{matrix.version.currency}</strong> currency</span><span>Final Total Wage only</span></div>
          {(() => {
            const columns: ExcelGridColumn[] = [
              { id: 'rank', label: 'Rank', width: 180, minWidth: 130 },
              { id: 'level', label: 'Level', width: 105, minWidth: 80 },
              { id: 'description', label: 'Description', width: 210, minWidth: 140 },
              ...(matrix.nationalities || []).map((nationality: AnyRow) => ({ id: `nationality:${nationality.id}`, label: nationality.label, width: 210, minWidth: 140 })),
            ];
            return <><div className="wage-excel-toolbar"><div><strong>Total Wages table</strong><small>Hide/show columns, drag header edges to resize, double-click to auto-fit and resize rows. Use Reset layout to restore defaults.</small></div>{renderExcelColumnManager('total-wages', columns)}</div>
              <div className="wage-table-wrap"><table className="wage-table wage-matrix-table wage-excel-configurable-table" style={{ width: `max(100%, ${getExcelTableWidth('total-wages', columns)}px)` }}><colgroup>{columns.map((column) => <col key={column.id} style={getExcelColumnStyle('total-wages', column)}/>)}</colgroup><thead><tr>{columns.map((column, index) => <th key={column.id} style={getExcelColumnStyle('total-wages', column)}>{index === 0 ? 'Rank' : index === 1 ? 'Level' : index === 2 ? 'Description' : <>{matrix.nationalities[index - 3]?.label}<small>{internal && !previewPartnerOrgId ? 'Effective Base Total / Wage' : 'Base Total'}</small></>}{renderExcelResizeHandle('total-wages', column)}</th>)}</tr></thead>
                <tbody>{filteredMatrixRows.map((row: AnyRow) => <tr key={row.key} style={getExcelRowStyle('total-wages', row.key)}><td style={getExcelRowCellStyle('total-wages', row.key, getExcelColumnStyle('total-wages', columns[0]))} className="wage-master-rank-cell"><div className="wage-excel-row-content" style={getExcelRowContentStyle('total-wages', row.key)}><strong>{row.rankName}</strong></div>{renderExcelRowResizeHandle('total-wages', row.key)}</td><td style={getExcelRowCellStyle('total-wages', row.key, getExcelColumnStyle('total-wages', columns[1]))}><div className="wage-excel-row-content" style={getExcelRowContentStyle('total-wages', row.key)}>{row.level}</div></td><td style={getExcelRowCellStyle('total-wages', row.key, getExcelColumnStyle('total-wages', columns[2]))} className="wage-description-value"><div className="wage-excel-row-content" style={getExcelRowContentStyle('total-wages', row.key)}>{row.description || <span className="wage-na">—</span>}</div></td>{matrix.nationalities.map((nationality: AnyRow, index: number) => {
                  const value = (row.values || []).find((item: AnyRow) => String(item.nationalityId) === String(nationality.id));
                  return <td key={nationality.id} style={getExcelRowCellStyle('total-wages', row.key, getExcelColumnStyle('total-wages', columns[index + 3]))} className={value?.warning ? 'wage-cell-warning' : ''}><div className="wage-excel-row-content" style={getExcelRowContentStyle('total-wages', row.key)}>{!value || value.missingBase ? <span className="wage-na">Incomplete · Base Total missing</span> : <><strong className="wage-total">{money(value.totalWages ?? value.effectiveBaseWage, row.currency)}</strong>{value.masterControlReference ? <small className="wage-reference-label">{value.masterControlReferenceLabel || 'Master Control reference'}</small> : value.incomplete && <small className="wage-incomplete-label">CBA components incomplete</small>}</>}</div></td>;
                })}</tr>)}</tbody></table>
                {!filteredMatrixRows.length && <div className="wage-empty">{internal && !(matrix.levels || []).length ? <><strong>No Master Control wage rows have been imported yet.</strong><span>Add Rank + Level entries in Rank Register, then enter nationality Base Totals in Master Control.</span><button type="button" className="wage-secondary" onClick={() => { setTab('master'); setSelectedRanks(null); setSelectedLevels(null); }}>Open Master Control</button></> : 'No Master Control rates match the selected filters.'}</div>}
              </div></>;
          })()}
        </>}{!matrix && !selectedVersionId && <div className="wage-empty">{internal ? 'No published Total Wages schedule is currently available.' : 'No published CBA has been assigned to your Manning Partner organisation yet. Ask Seaspan to assign and publish the applicable CBA.'}</div>}
      </section>}

      {createOpen && <div className="wage-modal-backdrop" role="presentation"><form className="wage-modal wage-import-modal" onSubmit={createCba}>
        <div className="wage-modal-heading"><h2>Create CBA</h2><button type="button" aria-label="Close" onClick={() => { if (!busy) setCreateOpen(false); }}>×</button></div>
        <p>Create a CBA version. Rank and Level rows are copied from Rank Register; enter fixed wage components against each Rank + Level in the schedule editor.</p>
        <div className="wage-modal-grid"><label>CBA name<input required maxLength={220} value={newCba.title} onChange={(e) => setNewCba({ ...newCba, title: e.target.value })} placeholder="e.g. India IBF CBA"/></label><label>Agreement reference<input value={newCba.agreementReference} onChange={(e) => setNewCba({ ...newCba, agreementReference: e.target.value })} placeholder="Optional reference"/></label><label>Flag<input value={newCba.flag} onChange={(e) => setNewCba({ ...newCba, flag: e.target.value })} placeholder="e.g. Singapore Flag"/></label><label>Currency<select value={newCba.currency} onChange={(e) => setNewCba({ ...newCba, currency: e.target.value })}><option value="USD">USD</option><option value="SGD">SGD</option><option value="EUR">EUR</option><option value="HKD">HKD</option></select></label><label>Effective from<input type="date" required value={newCba.effectiveFrom} onChange={(e) => setNewCba({ ...newCba, effectiveFrom: e.target.value })}/></label><label>Effective to<input type="date" value={newCba.effectiveTo} min={newCba.effectiveFrom} onChange={(e) => setNewCba({ ...newCba, effectiveTo: e.target.value })}/></label></div>
        <label>Applicable nationalities <small>Select one or more nationalities for this CBA.</small><div className="wage-cba-nationality-options wage-modal-nationality-options">{activeNationalities.map((nationality: AnyRow) => <label key={nationality.id}><input type="checkbox" checked={newCba.nationalityIds.includes(nationality.id)} onChange={() => setNewCba((current) => ({ ...current, nationalityIds: current.nationalityIds.includes(nationality.id) ? current.nationalityIds.filter((id: string) => id !== nationality.id) : [...current.nationalityIds, nationality.id] }))}/><span>{nationality.label}</span></label>)}</div></label>
        <label>Copy another CBA (optional)<select value={newCba.cloneFromVersionId} onChange={(e) => setNewCba({ ...newCba, cloneFromVersionId: e.target.value })}><option value="">Start with new components</option>{versions.map((version: AnyRow) => <option key={version.id} value={version.id}>{version.title} · v{version.versionNumber} · {version.status}</option>)}</select></label>
        {newCba.cloneFromVersionId ? <label>What should be copied?<select value={newCba.copyMode} onChange={(e) => setNewCba({ ...newCba, copyMode: e.target.value as 'components' | 'values' })}><option value="components">Component names only (values default to 0.00)</option><option value="values">Component names and Rank + Level values</option></select></label> : <label>Initial fixed wage components (separate with commas or line breaks)<textarea rows={4} value={componentNamesText} onChange={(e) => setComponentNamesText(e.target.value)} placeholder={'Basic Wages, Fixed Overtime, Bonus\nLeave Pay, Uniform Allowance'}/></label>}
        <label>Notes<textarea rows={2} value={newCba.notes} onChange={(e) => setNewCba({ ...newCba, notes: e.target.value })} placeholder="Optional notes"/></label>
        {error && <div className="wage-error" role="alert">{error}</div>}
        <div className="wage-modal-actions"><button type="button" className="wage-secondary" disabled={busy} onClick={() => setCreateOpen(false)}>Cancel</button><button className="wage-primary" disabled={busy || !newCba.title.trim() || newCba.nationalityIds.length === 0}>Create Draft CBA</button></div>
      </form></div>}

      {importOpen && <div className="wage-modal-backdrop" role="presentation"><div className="wage-modal wage-import-modal" role="dialog" aria-modal="true" aria-labelledby="cba-import-title">
        <div className="wage-modal-heading"><h2 id="cba-import-title">Import CBA from Excel</h2><button type="button" aria-label="Close" onClick={() => { if (!busy) { setImportOpen(false); setImportPreview(null); setImportFile(null); } }}>×</button></div>
        <p>Detect Rank + Level rows and fixed wage component headers. Source Base Total and Supplementary Allowance columns are ignored. Blank component cells are initialised to 0.00.</p>
        <label>Excel workbook (.xlsx)<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => { setImportFile(e.target.files?.[0] || null); setImportPreview(null); setImportSheetName(''); }}/></label>
        <div className="wage-modal-actions"><button type="button" className="wage-secondary" disabled={busy || !importFile} onClick={() => void previewArchitectureWorkbook()}>Preview workbook headers</button></div>
        {importPreview && <>
          <div className="wage-import-preview-grid"><div><strong>{selectedImportSheet?.rankLevelCount ?? 0}</strong><small>Detected Rank + Level rows</small></div><div><strong>{selectedImportSheet?.componentNames?.length ?? 0}</strong><small>Fixed components</small></div><div><strong>{selectedImportSheet?.dataRowCount ?? 0}</strong><small>Source data rows</small></div></div>
          <label>Worksheet<select value={importSheetName} onChange={(e) => changeImportSheet(e.target.value)}>{importSheets.map((sheet: AnyRow) => <option key={sheet.sheetName} value={sheet.sheetName}>{sheet.sheetName}</option>)}</select></label>
          {selectedImportSheet && <><div><strong>Detected component headers</strong><div className="wage-import-component-chips">{selectedImportSheet.componentNames.map((name: string) => <span key={name}>{name}</span>)}</div></div><div><strong>Detected Rank + Level rows</strong><small>{selectedImportSheet.rankNames.join(', ')} · {selectedImportSheet.levelLabels.join(', ')}</small></div>{selectedImportSheet.conflicts?.length > 0 && <div className="wage-import-warning">{selectedImportSheet.conflicts.length} duplicate Rank + Level component conflicts were detected. Resolve them in Excel before importing.</div>}{(selectedImportSheet.warnings || []).map((warning: string, index: number) => <div className="wage-import-warning" key={index}>{warning}</div>)}</>}
          <div className="wage-modal-grid"><label>CBA name<input required value={importForm.title} onChange={(e) => setImportForm({ ...importForm, title: e.target.value })}/></label><label>Agreement reference<input value={importForm.agreementReference} onChange={(e) => setImportForm({ ...importForm, agreementReference: e.target.value })}/></label><label>Currency<input maxLength={3} value={importForm.currency} onChange={(e) => setImportForm({ ...importForm, currency: e.target.value.toUpperCase() })}/></label><label>Effective from<input type="date" required value={importForm.effectiveFrom} onChange={(e) => setImportForm({ ...importForm, effectiveFrom: e.target.value })}/></label><label>Effective to<input type="date" value={importForm.effectiveTo} min={importForm.effectiveFrom} onChange={(e) => setImportForm({ ...importForm, effectiveTo: e.target.value })}/></label></div>
          <label>Applicable nationalities <div className="wage-cba-nationality-options wage-modal-nationality-options">{activeNationalities.map((nationality: AnyRow) => <label key={nationality.id}><input type="checkbox" checked={importForm.nationalityIds.includes(nationality.id)} onChange={() => setImportForm((current) => ({ ...current, nationalityIds: current.nationalityIds.includes(nationality.id) ? current.nationalityIds.filter((id: string) => id !== nationality.id) : [...current.nationalityIds, nationality.id] }))}/><span>{nationality.label}</span></label>)}</div></label>
        </>}
        {error && <div className="wage-error" role="alert">{error}</div>}
        <div className="wage-modal-actions"><button type="button" className="wage-secondary" disabled={busy} onClick={() => setImportOpen(false)}>Cancel</button><button type="button" className="wage-primary" disabled={busy || !importPreview || !selectedImportSheet || !importForm.title.trim() || !importForm.nationalityIds.length || Boolean(selectedImportSheet?.conflicts?.length)} onClick={() => void commitArchitectureImport()}>Import as Draft</button></div>
      </div></div>}

      {baseTotalAddOpen && <div className="wage-modal-backdrop"><form className="wage-modal" onSubmit={(e) => { e.preventDefault(); addBaseTotalToDraft(); }}><div className="wage-modal-heading"><h2>Add Base Total</h2><button type="button" onClick={() => setBaseTotalAddOpen(false)}>×</button></div><p>Add or update an existing Rank + Level nationality value. New ranks and levels must be created in Rank Register.</p><label>Rank + Level<select required value={baseTotalAddDraft.rankLevelId} onChange={(e) => setBaseTotalAddDraft({ ...baseTotalAddDraft, rankLevelId: e.target.value })}><option value="">Select Rank + Level</option>{rankLevelMasterRows.filter((row: AnyRow) => row.isActive).map((row: AnyRow) => <option key={row.id} value={row.id}>{row.rankName} · {row.isSingleEntry ? 'Single entry' : row.levelLabel}</option>)}</select></label><label>Nationality<select required value={baseTotalAddDraft.nationalityId} onChange={(e) => setBaseTotalAddDraft({ ...baseTotalAddDraft, nationalityId: e.target.value })}><option value="">Select nationality</option>{activeNationalities.map((item: AnyRow) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label><label>Base Total (USD)<input required type="number" min="0" step="0.01" value={baseTotalAddDraft.baseTotal} onChange={(e) => setBaseTotalAddDraft({ ...baseTotalAddDraft, baseTotal: e.target.value })}/></label><div className="wage-modal-actions"><button type="button" className="wage-secondary" onClick={() => setBaseTotalAddOpen(false)}>Cancel</button><button type="submit" className="wage-primary">Add to Master Control</button></div></form></div>}

      {masterImportOpen && <div className="wage-modal-backdrop" role="presentation"><div className="wage-modal wage-import-modal" role="dialog" aria-modal="true" aria-labelledby="master-import-title">
        <div className="wage-modal-heading"><h2 id="master-import-title">Import Master Control Excel</h2><button type="button" aria-label="Close" onClick={() => { if (!busy) { setMasterImportOpen(false); setMasterImportPreview(null); setMasterImportFile(null); } }}>×</button></div>
        <p>Preview the workbook before importing. Every source worksheet must be mapped to a registered nationality. Existing Rank Register items must be created before importing.</p>
        <label>Excel workbook (.xlsx)<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => { setMasterImportFile(e.target.files?.[0] || null); setMasterImportPreview(null); setMasterImportMappings({}); }}/></label>
        <div className="wage-modal-actions"><button type="button" className="wage-secondary" disabled={busy || !masterImportFile} onClick={() => void previewMasterControlWorkbook()}>Preview workbook</button></div>
        {masterImportPreview && <><div className="wage-import-preview-grid"><div><strong>{masterImportPreview.sheets?.length ?? 0}</strong><small>Worksheets detected</small></div><div><strong>{masterImportPreview.sheets?.reduce((sum: number, sheet: AnyRow) => sum + Number(sheet.rowCount || 0), 0) ?? 0}</strong><small>Wage rows detected</small></div><div><strong>{masterImportPreview.format === 'matrix' ? (masterImportPreview.nationalityColumns || []).length : 0}</strong><small>Nationality columns</small></div></div>
          {masterImportPreview.format === 'nationality-sheets' && <><strong>Map each worksheet to a Nationality Register entry</strong>{masterImportSheets.map((sheet: AnyRow) => <label key={sheet.sheetName}>{sheet.sheetName} · {sheet.rowCount} rows<select value={masterImportMappings[sheet.sheetName] || ''} onChange={(e) => setMasterImportMappings((current) => ({ ...current, [sheet.sheetName]: e.target.value }))}><option value="">Do not import this worksheet</option>{activeNationalities.map((nationality: AnyRow) => <option key={nationality.id} value={nationality.id}>{nationality.label}</option>)}</select></label>)}<small>Rank-Level descriptions are not changed by this import. Existing Base Totals are preserved; only missing nationality Base Total values are added.</small></>}
          {masterImportPreview.format === 'matrix' && <div><strong>Nationality columns detected</strong><div className="wage-import-component-chips">{(masterImportPreview.nationalityColumns || []).map((name: string) => <span key={name}>{name}</span>)}</div></div>}
          {(masterImportPreview.warnings || []).map((warning: string, index: number) => <div className="wage-import-warning" key={index}>{warning}</div>)}
        </>}
        {error && <div className="wage-error" role="alert">{error}</div>}
        <div className="wage-modal-actions"><button type="button" className="wage-secondary" disabled={busy} onClick={() => setMasterImportOpen(false)}>Cancel</button><button type="button" className="wage-primary" disabled={busy || !masterImportPreview || (masterImportPreview.format === 'nationality-sheets' && !Object.values(masterImportMappings).some(Boolean))} onClick={() => void commitMasterControlWorkbook()}>Import Master Control Data</button></div>
      </div></div>}

      {muiSampleOpen && <div className="wage-modal-backdrop" role="presentation"><div className="wage-modal wage-import-modal wage-mui-sample-modal" role="dialog" aria-modal="true" aria-labelledby="mui-sample-title"><div className="wage-modal-heading"><h2 id="mui-sample-title">One-time initial load · Singapore Flag wage workbook</h2><button type="button" aria-label="Close" onClick={() => { if (!busy) { setMuiSampleOpen(false); setMuiSamplePreview(null); } }}>×</button></div><p>This is a one-time non-destructive seed. It creates Rank-Level rows, nationality-specific Base Totals and CBA drafts from the source workbook. Existing values are not overwritten. One CBA can be linked to multiple nationalities, including the Singapore Flag schedule for India, Sri Lanka and Hong Kong. No Partner permissions are granted automatically.</p>{muiSamplePreview ? <><div className="wage-import-preview-grid wage-mui-sample-stats"><div><strong>{muiSamplePreview.summary?.rankLevelCount ?? 0}</strong><small>Rank + Level records</small></div><div><strong>{muiSamplePreview.summary?.baseTotalMappings ?? 0}</strong><small>Base Total mappings</small></div><div><strong>{muiSamplePreview.summary?.cbaCount ?? muiSamplePreview.cbas?.length ?? 0}</strong><small>CBA drafts</small></div><div><strong>{muiSamplePreview.summary?.cbaRows ?? 0}</strong><small>CBA Rank-Level rows</small></div><div><strong>{muiSamplePreview.summary?.componentCount ?? 0}</strong><small>Fixed component definitions</small></div><div><strong>{muiSamplePreview.nationalities?.length ?? 0}</strong><small>Nationalities</small></div></div><div className="wage-table-wrap wage-mui-sample-list"><table className="wage-table"><thead><tr><th>Source worksheet</th><th>CBA</th><th>Effective from</th><th>Nationalities</th><th>Rank-Level rows</th><th>Components</th></tr></thead><tbody>{(muiSamplePreview.cbas || []).map((item: AnyRow) => <tr key={item.sourceSheet}><td>{item.sourceSheet}</td><td><strong>{item.title}</strong></td><td>{item.effectiveFrom}</td><td>{(item.nationalities || []).join(', ')}</td><td>{item.wageRows ?? item.rankCount}</td><td>{(item.componentNames || []).join(', ')}</td></tr>)}</tbody></table></div>{Number(muiSamplePreview.descriptionConflicts || 0) > 0 && <p className="wage-import-warning">{muiSamplePreview.descriptionConflicts} Rank-Level descriptions differ between source sheets. Because Description is one shared field, conflicting source text is preserved in import metadata and the shared Description is left blank for Admin review.</p>}{(muiSamplePreview.warnings || []).slice(0, 10).map((warning: string, index: number) => <p className="wage-import-warning" key={index}>{warning}</p>)}<p className="wage-import-warning">Existing ranks, descriptions, Base Totals and CBAs are preserved. Matching Base Total records are skipped. If a CBA title already exists, the import stops before writing anything. The CBA drafts have no Manning Partner access until Admin assigns it.</p><p className="wage-footnote">Source: {muiSamplePreview.sourceWorkbook} · SHA-256: {muiSamplePreview.sourceSha256}</p>{muiSamplePreview.alreadyLoaded && <p className="wage-import-warning"><strong>This one-time initial load has already been completed for this organisation.</strong> Imported at: {muiSamplePreview.importedAt ? new Date(muiSamplePreview.importedAt).toLocaleString() : 'Previously'}. Existing data will not be changed.</p>}<div className="wage-modal-actions"><button type="button" className="wage-secondary" disabled={busy} onClick={() => setMuiSampleOpen(false)}>Close</button><button type="button" className="wage-primary" disabled={busy || muiSamplePreview.alreadyLoaded} onClick={() => void importFullMuiSample()}>{muiSamplePreview.alreadyLoaded ? 'Already imported' : 'Run one-time initial load'}</button></div></> : <div className="wage-empty">{busy ? 'Reading the source workbook data…' : 'Initial-load preview is not available.'}</div>}</div></div>}

      {masterControlHistoryOpen && <div className="wage-modal-backdrop" role="presentation">
        <div className="wage-modal wage-import-modal wage-master-history-modal" role="dialog" aria-modal="true" aria-labelledby="master-history-title">
          <div className="wage-modal-heading">
            <div><h2 id="master-history-title">Master Control version history</h2><p>Compare saved Base Total snapshots, inspect historical values and remove obsolete versions safely.</p></div>
            <button type="button" aria-label="Close version history" onClick={() => { setMasterControlHistoryOpen(false); setMasterControlHistorySnapshot(null); setMasterControlComparison(null); }}>×</button>
          </div>
          {masterControlHistorySnapshot ? <>
            <div className="wage-history-preview-heading">
              <div><strong>Master Control v{masterControlHistorySnapshot.version?.versionNumber}</strong><span>{masterControlHistorySnapshot.version?.changeReason || 'Saved Master Control snapshot'}</span></div>
              <div className="wage-history-preview-actions">
                {canAdministerView && selectedMasterControlHistoryVersion?.canDelete && <button type="button" className="wage-danger" onClick={() => { const version = selectedMasterControlHistoryVersion; if (version?.canDelete) requestDeleteMasterControlVersion(version); }}>Delete version</button>}
                <button type="button" className="wage-secondary" onClick={() => setMasterControlHistorySnapshot(null)}>← Back to history</button>
              </div>
            </div>
            <div className="wage-table-wrap"><table className="wage-table wage-master-history-data-table"><thead><tr><th>Rank</th><th>Level</th><th>Description · Rank Register</th><th>BASE (TOTAL)</th><th>Nationality</th><th>Base Total</th><th>Currency</th></tr></thead><tbody>{(masterControlHistorySnapshot.rows || []).map((row: AnyRow, index: number) => <tr key={`${row.rankLevelId}-${row.nationalityId}-${index}`}><td><strong>{row.rankName}</strong></td><td>{row.levelLabel || 'Single entry'}</td><td>{row.description || '—'}</td><td className="wage-currency-cell">{money((masterControlHistorySnapshot.standardBaseTotals || []).find((item: AnyRow) => String(item.rankLevelId) === String(row.rankLevelId))?.baseTotal ?? 0, 'USD')}</td><td>{row.nationality}</td><td className="wage-currency-cell">{money(row.baseTotal ?? 0, row.currency || 'USD')}</td><td>{row.currency || 'USD'}</td></tr>)}</tbody></table>{!(masterControlHistorySnapshot.rows || []).length && <div className="wage-empty">This version contains no saved Base Total rows.</div>}</div>
          </> : masterControlComparison ? <>
            <div className="wage-history-preview-heading"><div><strong>Version comparison · v{masterControlComparison.fromVersion?.versionNumber} → v{masterControlComparison.toVersion?.versionNumber}</strong><span>Each Base Total and standard BASE (TOTAL) value is compared against the selected snapshots.</span></div><button type="button" className="wage-secondary" onClick={() => setMasterControlComparison(null)}>← Back to history</button></div>
            <div className="wage-history-summary-grid">
              <div><strong>{masterControlComparison.summary?.total ?? 0}</strong><span>Total values</span></div>
              <div><strong>{masterControlComparison.summary?.changed ?? 0}</strong><span>Changed</span></div>
              <div><strong>{masterControlComparison.summary?.increases ?? 0}</strong><span>Increases</span></div>
              <div><strong>{masterControlComparison.summary?.decreases ?? 0}</strong><span>Decreases</span></div>
              <div><strong>{masterControlComparison.summary?.added ?? 0}</strong><span>Added</span></div>
              <div><strong>{masterControlComparison.summary?.removed ?? 0}</strong><span>Removed</span></div>
            </div>
            <label className="wage-history-changed-toggle"><input type="checkbox" checked={masterControlChangedOnly} onChange={(event) => setMasterControlChangedOnly(event.target.checked)}/> Show changed values only</label>
            <div className="wage-table-wrap"><table className="wage-table wage-master-history-comparison-table"><thead><tr><th>Rank</th><th>Level</th><th>Nationality</th><th>Component</th><th>Before</th><th>After</th><th>Change</th><th>Change %</th><th>Status</th></tr></thead><tbody>{(masterControlComparison.changes || []).filter((item: AnyRow) => !masterControlChangedOnly || item.changed).map((item: AnyRow) => <tr key={item.key}><td><strong>{item.rankName}</strong></td><td>{item.level}</td><td>{item.nationality}</td><td>{item.component}</td><td className="wage-currency-cell">{item.before === null ? '—' : money(item.before, item.currency || 'USD')}</td><td className="wage-currency-cell">{item.after === null ? '—' : money(item.after, item.currency || 'USD')}</td><td className="wage-currency-cell">{item.changeAmount === null ? '—' : money(item.changeAmount, item.currency || 'USD')}</td><td>{item.changePercent === null || item.changePercent === undefined ? '—' : `${item.changePercent}%`}</td><td><span className={`wage-status ${item.changeType === 'increase' ? 'published' : item.changeType === 'decrease' ? 'draft' : 'neutral'}`}>{item.changeType}</span></td></tr>)}</tbody></table>{!(masterControlComparison.changes || []).filter((item: AnyRow) => !masterControlChangedOnly || item.changed).length && <div className="wage-empty">No wage values differ between the selected versions.</div>}</div>
          </> : <>
            <div className="wage-master-history-compare-controls">
              <label>Compare from<select value={masterControlCompareFromId} onChange={(event) => setMasterControlCompareFromId(event.target.value)}><option value="">Select earlier version</option>{masterControlHistory.map((item: AnyRow) => <option key={item.id} value={item.id}>v{item.versionNumber} · {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'No date'}</option>)}</select></label>
              <label>Compare to<select value={masterControlCompareToId} onChange={(event) => setMasterControlCompareToId(event.target.value)}><option value="">Select later version</option>{masterControlHistory.map((item: AnyRow) => <option key={item.id} value={item.id}>v{item.versionNumber} · {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'No date'}</option>)}</select></label>
              <button type="button" className="wage-primary" disabled={masterControlComparisonLoading || !masterControlCompareFromId || !masterControlCompareToId || masterControlCompareFromId === masterControlCompareToId} onClick={() => void runMasterControlVersionComparison(masterControlCompareFromId, masterControlCompareToId)}>{masterControlComparisonLoading ? 'Comparing…' : 'Compare versions'}</button>
            </div>
            {masterControlHistoryLoading && <div className="wage-empty">Loading version history…</div>}
            <div className="wage-table-wrap"><table className="wage-table wage-master-history-list-table"><thead><tr><th>Master Control version</th><th>Created</th><th>Change reason</th><th>Controller CBA</th><th>Actions</th></tr></thead><tbody>{masterControlHistory.map((item: AnyRow, index: number) => <tr key={item.id}>
              <td><strong>v{item.versionNumber}</strong>{String(item.id) === String(data?.currentMasterControlVersion?.id) && <span className="wage-status published">Current</span>}</td>
              <td>{item.createdAt ? new Date(item.createdAt).toLocaleString() : '—'}</td><td>{item.changeReason || 'Base Total update'}</td>
              <td>{item.controllerCbaVersion ? `v${item.controllerCbaVersion.versionNumber} · ${item.controllerCbaVersion.status}` : 'Not linked'}</td>
              <td className="wage-actions wage-master-history-actions"><button type="button" disabled={masterControlHistoryLoading} onClick={() => void previewMasterControlVersion(item.id)}>Preview</button><button type="button" className="wage-secondary" disabled={masterControlHistoryLoading || index >= masterControlHistory.length - 1} onClick={() => void compareMasterControlVersionWithPrevious(item.id)}>Compare previous</button>{canAdministerView && <button type="button" className="wage-danger" disabled={masterControlHistoryLoading || !item.canDelete} title={item.deleteBlockedReason || 'Delete obsolete version'} onClick={() => requestDeleteMasterControlVersion(item)}>Delete</button>}</td>
            </tr>)}</tbody></table>{!masterControlHistoryLoading && !masterControlHistory.length && <div className="wage-empty">No Master Control versions are available.</div>}</div>
            {canAdministerView && <p className="wage-import-warning">Deleting an obsolete version also removes its linked historical Master Controller CBA version and its Partner access snapshot. Current or effective published versions cannot be deleted.</p>}
          </>}
        </div>
      </div>}


      {registerEdit && <div className="wage-modal-backdrop"><form className="wage-modal" onSubmit={(e) => { e.preventDefault(); void (registerEdit.kind === 'rank' ? updateRank() : updateCatalog()); }}><div className="wage-modal-heading"><h2>Edit {registerEdit.kind}</h2><button type="button" onClick={() => setRegisterEdit(null)}>×</button></div>{<label>{registerEdit.kind === 'rank' ? 'Rank code' : 'Nationality code'}<input value={registerEdit.code || ''} onChange={(e) => setRegisterEdit({ ...registerEdit, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0,12) })}/></label>}<label>{registerEdit.kind === 'rank' ? 'Rank name' : 'Nationality name'}<input value={registerEdit.name} onChange={(e) => setRegisterEdit({ ...registerEdit, name: e.target.value })}/></label><label>Sort order<input type="number" value={registerEdit.sortOrder} onChange={(e) => setRegisterEdit({ ...registerEdit, sortOrder: e.target.value })}/></label><div className="wage-modal-actions"><button type="button" className="wage-secondary" onClick={() => setRegisterEdit(null)}>Cancel</button><button className="wage-primary">Save changes</button></div></form></div>}

      {versionSourceDraft && <div className="wage-modal-backdrop" role="presentation"><form className="wage-modal" role="dialog" aria-modal="true" aria-labelledby="new-version-title" onSubmit={(event) => { event.preventDefault(); void commitDraftFromVersion(); }}>
        <div className="wage-modal-heading"><h2 id="new-version-title">Create New CBA Version</h2><button type="button" aria-label="Close" disabled={busy} onClick={() => setVersionSourceDraft(null)}>×</button></div>
        <p>Create a new editable draft from <strong>{versionSourceDraft.title} · v{versionSourceDraft.versionNumber}</strong>. All fixed component definitions, ordering, Rank + Level values, nationality links and Partner access assignments will be copied. The source version remains unchanged.</p>
        <label>Effective from<input type="date" required value={versionEffectiveFromDraft} onChange={(event) => setVersionEffectiveFromDraft(event.target.value)}/></label>
        <label>Effective to (optional)<input type="date" min={versionEffectiveFromDraft} value={versionEffectiveToDraft} onChange={(event) => setVersionEffectiveToDraft(event.target.value)}/></label>
        <div className="wage-modal-actions"><button type="button" className="wage-secondary" disabled={busy} onClick={() => setVersionSourceDraft(null)}>Cancel</button><button type="submit" className="wage-primary" disabled={busy || !versionEffectiveFromDraft}>{busy ? 'Creating draft…' : 'Create new draft'}</button></div>
      </form></div>}

      {deleteConfirm && <div className="wage-modal-backdrop"><div className="wage-modal" role="dialog" aria-modal="true" aria-labelledby="delete-confirm-title"><div className="wage-modal-heading"><h2 id="delete-confirm-title">Confirm {deleteConfirm.kind === 'draft' ? 'draft deletion' : deleteConfirm.kind === 'master-version' ? 'Master Control version deletion' : 'complete CBA deletion'}</h2><button type="button" aria-label="Close" onClick={() => setDeleteConfirm(null)}>×</button></div>{deleteConfirm.kind === 'master-version' ? <div className="wage-import-warning"><strong>Permanent deletion warning.</strong> This removes the selected historical Master Control snapshot and its linked historical Master Controller CBA version, including the Partner access snapshot attached to that historical controller version. It cannot be undone. The current and effective published versions are protected.</div> : <p>This action cannot be undone.</p>}<p>Type <strong>{deleteConfirm.expected}</strong> to confirm.</p><input value={deleteConfirm.text} onChange={(e) => setDeleteConfirm({ ...deleteConfirm, text: e.target.value })} placeholder={deleteConfirm.expected}/><div className="wage-modal-actions"><button type="button" className="wage-secondary" onClick={() => setDeleteConfirm(null)}>Cancel</button><button type="button" className="wage-danger" disabled={deleteConfirm.text !== deleteConfirm.expected || busy} onClick={executeDelete}>Delete permanently</button></div></div></div>}
    </main>
  </div>;
}
