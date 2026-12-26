import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installPrintShortcutBlocker } from '../apps/web/src/lib/print-shortcut-blocker.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

function keyboardEvent({ key = 'p', code = 'KeyP', ctrlKey = false, metaKey = false } = {}) {
  const event = new Event('keydown', { cancelable: true });
  Object.defineProperties(event, {
    key: { value: key },
    code: { value: code },
    ctrlKey: { value: ctrlKey },
    metaKey: { value: metaKey },
  });
  return event;
}

test('Ctrl+P is prevented by the capture-phase print blocker', () => {
  const target = new EventTarget();
  installPrintShortcutBlocker(target);
  const event = keyboardEvent({ ctrlKey: true });
  target.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
});

test('Cmd+P is prevented by the capture-phase print blocker', () => {
  const target = new EventTarget();
  installPrintShortcutBlocker(target);
  const event = keyboardEvent({ metaKey: true });
  target.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
});

test('the physical KeyP code is blocked when the key value is non-standard', () => {
  const target = new EventTarget();
  installPrintShortcutBlocker(target);
  const event = keyboardEvent({ key: 'Unidentified', code: 'KeyP', ctrlKey: true });
  target.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
});

test('typing an ordinary p without Ctrl or Cmd is unaffected', () => {
  const target = new EventTarget();
  installPrintShortcutBlocker(target);
  const event = keyboardEvent({ key: 'p', code: 'KeyP' });
  target.dispatchEvent(event);
  assert.equal(event.defaultPrevented, false);
});

test('other Ctrl shortcuts are unaffected', () => {
  const target = new EventTarget();
  installPrintShortcutBlocker(target);
  const event = keyboardEvent({ key: 'a', code: 'KeyA', ctrlKey: true });
  target.dispatchEvent(event);
  assert.equal(event.defaultPrevented, false);
});

test('the blocker stops later keydown listeners from handling Ctrl+P', () => {
  const target = new EventTarget();
  installPrintShortcutBlocker(target);
  let laterListenerRan = false;
  target.addEventListener('keydown', () => { laterListenerRan = true; });
  target.dispatchEvent(keyboardEvent({ ctrlKey: true }));
  assert.equal(laterListenerRan, false);
});


test('the keydown listener is registered and removed in the capture phase', () => {
  const registrations = [];
  const removals = [];
  const target = {
    addEventListener(type, listener, options) { registrations.push({ type, listener, options }); },
    removeEventListener(type, listener, options) { removals.push({ type, listener, options }); },
  };
  const cleanup = installPrintShortcutBlocker(target);
  cleanup();

  assert.equal(registrations.length, 1);
  assert.equal(registrations[0].type, 'keydown');
  assert.equal(registrations[0].options.capture, true);
  assert.equal(removals.length, 1);
  assert.equal(removals[0].type, 'keydown');
  assert.equal(removals[0].listener, registrations[0].listener);
  assert.equal(removals[0].options.capture, true);
});

test('cleanup removes the capture listener so unmounted blockers no longer intercept keys', () => {
  const target = new EventTarget();
  const cleanup = installPrintShortcutBlocker(target);
  cleanup();
  const event = keyboardEvent({ ctrlKey: true });
  target.dispatchEvent(event);
  assert.equal(event.defaultPrevented, false);
});

test('the client component installs the blocker in an effect and is mounted once in the root layout', () => {
  const component = read('apps/web/src/components/PrintBlocker.tsx');
  const layout = read('apps/web/src/app/layout.tsx');
  assert.match(component, /^'use client';/);
  assert.match(component, /useEffect\(\(\) => installPrintShortcutBlocker\(window\), \[\]\)/);
  assert.match(layout, /import PrintBlocker from ['"]@\/components\/PrintBlocker['"]/);
  assert.equal((layout.match(/<PrintBlocker\s*\/>/g) || []).length, 1);
});

test('print CSS hides application content and shows only the disabled notice', () => {
  const css = read('apps/web/src/app/globals.css');
  assert.match(css, /@media print\s*\{/);
  assert.match(css, /body\s*>\s*\*\s*\{\s*display:\s*none\s*!important;/);
  assert.match(css, /body::before\s*\{[^}]*content:\s*["']Printing is disabled on this page\.["']/s);
  assert.match(css, /\.spdf-viewer-overlay\s*\{\s*display:\s*none\s*!important;/);
});

test('the application does not override window.print and preserves the generated wage-report PDF print flow', () => {
  const source = read('apps/web/src/components/CbaWorkspace.tsx');
  const blocker = read('apps/web/src/lib/print-shortcut-blocker.ts');
  assert.match(source, /opened\.print\(\)/);
  assert.doesNotMatch(blocker, /window\.print\s*=|Window\.prototype\.print/);
  assert.match(source, /wage-report\.pdf/);
});
