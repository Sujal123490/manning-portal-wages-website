'use client';

import { useEffect } from 'react';
import { installPrintShortcutBlocker } from '@/lib/print-shortcut-blocker';

/** Blocks printing of application pages while preserving generated PDF tabs. */
export default function PrintBlocker() {
  useEffect(() => installPrintShortcutBlocker(window), []);
  return null;
}
