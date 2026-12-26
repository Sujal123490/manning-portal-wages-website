'use client';

import { useEffect, useState } from 'react';

type ToastItem = { key: string; message: string };

export default function SuccessToastViewport() {
  const [toast, setToast] = useState<ToastItem | null>(null);

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const onSuccess = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string; key?: string }>).detail;
      if (!detail?.message) return;
      setToast({ key: detail.key || String(Date.now()), message: detail.message });
      if (timeout) clearTimeout(timeout);
      timeout = setTimeout(() => setToast(null), 4200);
    };
    window.addEventListener('seaspan:success', onSuccess);
    return () => {
      window.removeEventListener('seaspan:success', onSuccess);
      if (timeout) clearTimeout(timeout);
    };
  }, []);

  if (!toast) return null;
  return (
    <div className="success-toast-viewport" aria-live="polite" aria-atomic="true">
      <div className="success-toast" key={toast.key} role="status">
        <span className="success-toast-icon" aria-hidden="true">✓</span>
        <span>{toast.message}</span>
        <button type="button" aria-label="Dismiss success message" onClick={() => setToast(null)}>×</button>
      </div>
    </div>
  );
}
