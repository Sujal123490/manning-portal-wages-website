'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import LineIcon from '@/components/LineIcon';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

type Props = { active: string; roles: string[]; partnerPreview?: boolean; onModuleNavigate?: (tab: 'master' | 'ranks' | 'nationalities' | 'cbas' | 'wage-scale' | 'reports' | 'backup') => void };

const wageModules = [
  { key: 'master', label: 'Master Control', href: '/wage-scale?tab=master', icon: 'calculator' },
  { key: 'cbas', label: 'CBA Register', href: '/wage-scale?tab=cbas', icon: 'file' },
  { key: 'nationalities', label: 'Nationality Register', href: '/wage-scale?tab=nationalities', icon: 'grid' },
  { key: 'ranks', label: 'Rank Register', href: '/wage-scale?tab=ranks', icon: 'users' },
  { key: 'wage-scale', label: 'Total Wages', href: '/wage-scale?tab=wage-scale', icon: 'layers' },
];

export default function WorkspaceSidebar({ active, roles, partnerPreview = false, onModuleNavigate }: Props) {
  const router = useRouter();
  const isSeaspanAdmin = roles.some((role) => ['super_admin', 'seaspan_admin', 'wage_scale_editor', 'wage_scale_approver'].includes(role));
  const isWageModule = wageModules.some((item) => item.key === active) || ['cba', 'reports', 'backup'].includes(active);
  const showAdminModules = isSeaspanAdmin && !partnerPreview;
  const showPartnerWageModule = partnerPreview || roles.some((role) => ['partner_admin', 'partner_user'].includes(role));

  async function logout() {
    await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => undefined);
    router.replace('/');
  }

  return (
    <aside className="workspace-sidebar">
      <div className="workspace-sidebar-label">WORKSPACE</div>
      <nav className="workspace-sidebar-nav" aria-label="Workspace navigation">
        <Link href={isSeaspanAdmin && !partnerPreview ? '/admin' : '/dashboard'} className={(active === 'overview' ? 'active ' : '') + 'workspace-sidebar-link'} aria-current={active === 'overview' ? 'page' : undefined}><span><LineIcon name="home"/></span>Overview</Link>
        {showAdminModules ? <div className={`workspace-sidebar-group${isWageModule || active === 'cba' ? ' expanded' : ''}`}>
          <Link href='/wage-scale?tab=cbas' onClick={() => onModuleNavigate?.('cbas')} className="workspace-sidebar-link workspace-sidebar-group-link" aria-expanded={isWageModule || active === 'cba'}><span><LineIcon name="file"/></span><span className="workspace-sidebar-link-text">CBA Wage Scales</span><span className="workspace-sidebar-chevron" aria-hidden="true">⌄</span></Link>
          <div className="workspace-sidebar-subnav">
            {wageModules.map((item) => <Link key={item.key} href={item.href} onClick={() => onModuleNavigate?.(item.key as 'master' | 'ranks' | 'nationalities' | 'cbas' | 'wage-scale' | 'reports' | 'backup')} className={(active === item.key || (['cba', 'cbas'].includes(active) && item.key === 'cbas') ? 'active ' : '') + 'workspace-sidebar-sublink'} aria-current={active === item.key || (['cba', 'cbas'].includes(active) && item.key === 'cbas') ? 'page' : undefined}><span><LineIcon name={item.icon}/></span>{item.label}</Link>)}
          </div>
        </div> : showPartnerWageModule ? <Link href='/wage-scale?tab=wage-scale' onClick={() => onModuleNavigate?.('wage-scale')} className={(active === 'wage-scale' ? 'active ' : '') + 'workspace-sidebar-link'} aria-current={active === 'wage-scale' ? 'page' : undefined}><span><LineIcon name="layers"/></span>Total Wages</Link> : null}
        {showAdminModules && <>
          <Link href="/admin?tab=users" className="workspace-sidebar-link" aria-current={active === 'users' ? 'page' : undefined}><span><LineIcon name="users"/></span>Users &amp; Access</Link>
          <Link href="/admin?tab=audit" className="workspace-sidebar-link" aria-current={active === 'audit' ? 'page' : undefined}><span><LineIcon name="list"/></span>Audit Logs</Link>
          <Link href="/wage-scale?tab=reports" onClick={() => onModuleNavigate?.('reports')} className={(active === 'reports' ? 'active ' : '') + 'workspace-sidebar-link'} aria-current={active === 'reports' ? 'page' : undefined}><span><LineIcon name="list"/></span>Reports &amp; Exports</Link>
          <Link href="/wage-scale?tab=backup" onClick={() => onModuleNavigate?.('backup')} className={(active === 'backup' ? 'active ' : '') + 'workspace-sidebar-link'} aria-current={active === 'backup' ? 'page' : undefined}><span><LineIcon name="file"/></span>Backup</Link>
        </>}
        <Link href="/fpd" className={(active === 'fpd' ? 'active ' : '') + 'workspace-sidebar-link'} aria-current={active === 'fpd' ? 'page' : undefined}><span><LineIcon name="book"/></span>FPD Manual</Link>
      </nav>
      <div className="workspace-sidebar-bottom">
        <div className="workspace-sidebar-security"><i/> Portal active<small>Access is recorded for audit.</small></div>
        <Link href="/dashboard" className="workspace-sidebar-footer-link">← Partner workspace</Link>
        <button type="button" className="workspace-sidebar-footer-link" onClick={logout}>↗ Sign out</button>
      </div>
    </aside>
  );
}
