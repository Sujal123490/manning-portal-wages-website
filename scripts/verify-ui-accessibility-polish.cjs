const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

const css = read('apps/web/src/app/globals.css');
const topbar = read('apps/web/src/components/WorkspaceTopbar.tsx');
const sidebar = read('apps/web/src/components/WorkspaceSidebar.tsx');
const fpd = read('apps/web/src/app/fpd/page.tsx');
const admin = read('apps/web/src/app/admin/page.tsx');

const responsivePatch = css.split('v0.7.9.79 UI access and responsive workflow polish.').at(-1) || '';
const fpdRefresh = fpd.split('const refresh = useCallback(async () =>')[1]?.split('  }, [router]);')[0] || '';

test('should retain a visible keyboard focus indicator on generic form controls', () => {
  assert.match(css, /:where\(input, select, textarea, button, a, \[tabindex\]\):focus-visible\s*\{\s*outline:\s*2px solid var\(--accent\)/);
  assert.doesNotMatch(css, /input:focus-visible,\s*select:focus-visible,\s*textarea:focus-visible\s*\{\s*outline:\s*none/);
});

test('should keep Admin workspace and sign-out actions visible after the sidebar collapses', () => {
  assert.match(responsivePatch, /\.admin-sidebar-bottom\s*\{\s*display:\s*flex/);
  assert.match(responsivePatch, /\.admin-security-note\s*\{\s*display:\s*none/);
  assert.match(admin, /onClick=\{logout\}/);
});

test('should keep FPD and CBA sidebar account actions available on mobile', () => {
  for (const shell of ['.fpd-shell.has-workspace-sidebar', '.cba-shell.has-workspace-sidebar', '.cba-shell.is-cba-detail-route']) {
    assert.ok(responsivePatch.includes(`${shell} > .workspace-sidebar .workspace-sidebar-bottom`), `${shell} should restore its account action row`);
  }
  assert.match(sidebar, /workspace-sidebar-footer-link[^>]*onClick=\{logout\}/);
});

test('should keep Help reachable from the compact wage workspace header', () => {
  assert.match(responsivePatch, /\.seaspan-top-help-wrap \.seaspan-top-icon-link\s*\{\s*display:\s*inline-grid/);
  assert.match(topbar, /aria-label="Help"[^>]*aria-expanded=\{helpOpen\}/);
});

test('should expose popover expanded state and dismiss disclosures with Escape', () => {
  assert.match(topbar, /aria-expanded=\{helpOpen\}/);
  assert.match(topbar, /aria-expanded=\{profileOpen\}/);
  assert.match(topbar, /event\.key !== 'Escape'/);
  assert.match(topbar, /helpTriggerRef\.current\?\.focus\(\)/);
  assert.match(topbar, /profileTriggerRef\.current\?\.focus\(\)/);
});

test('should provide a retry action when the FPD library request fails', () => {
  assert.ok(fpdRefresh.includes("const current = await api<Me>('/auth/me')"));
  assert.ok(fpdRefresh.includes("const rows = await api<Manual[]>('/fpd/manuals')"));
  assert.ok(fpdRefresh.includes('setMe(current)'));
  assert.ok(fpdRefresh.includes('setError(message)'));
  assert.match(fpd, /const refresh = useCallback\(async \(\) =>/);
  assert.match(fpd, /className="fpd-alert-retry" onClick=\{\(\) => void refresh\(\)\}>Try again/);
});

test('should announce FPD loading and expose the wide table as a keyboard-scrollable region', () => {
  assert.match(fpd, /className="fpd-loading" role="status" aria-live="polite"/);
  assert.match(fpd, /className="fpd-table-wrap" role="region" aria-label="Available PDF manual versions" tabIndex=\{0\}/);
});

test('should provide accessible names for dismiss and domain deactivation controls', () => {
  assert.match(fpd, /aria-label="Dismiss library error"/);
  assert.match(admin, /aria-label=\{`Deactivate \$\{domain\.domain\} metadata`\}/);
  assert.match(admin, /aria-label="Close create organisation form"/);
});

test('should announce one active workspace destination per rendered link', () => {
  assert.match(sidebar, /aria-current=\{active === 'overview' \? 'page' : undefined\}/);
  assert.doesNotMatch(sidebar, /workspace-sidebar-group-link[^>]*aria-current=/);
  assert.match(sidebar, /aria-current=\{active === 'fpd' \? 'page' : undefined\}/);
  assert.match(sidebar, /aria-current=\{active === 'audit' \? 'page' : undefined\}/);
});
