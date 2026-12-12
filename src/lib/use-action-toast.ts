'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ToastNotice } from '@/components/ui';
import { extractErrorMessage } from './error-utils';

export interface RunActionOptions {
  successMessage?: string;
  errorMessage?: string;
}

/**
 * خطاف موحد لتنفيذ عمليات الحفظ والحذف بأمان مع عرض إشعارات النجاح والفشل ومنع النقر المزدوج
 */
export function useActionToast(autoHideMs: number = 4500) {
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [busy, setBusy] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleHide = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setToast(null);
      timerRef.current = null;
    }, autoHideMs);
  }, [autoHideMs]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const showSuccess = useCallback(
    (text: string) => {
      setToast({ type: 'success', text });
      scheduleHide();
    },
    [scheduleHide]
  );

  const showError = useCallback(
    (text: string) => {
      setToast({ type: 'error', text });
      scheduleHide();
    },
    [scheduleHide]
  );

  const dismissToast = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    setToast(null);
  }, []);

  const runAction = useCallback(
    async (fn: () => Promise<unknown>, options: RunActionOptions = {}): Promise<boolean> => {
      setBusy(true);
      try {
        await fn();
        if (options.successMessage) {
          showSuccess(options.successMessage);
        }
        return true;
      } catch (err) {
        console.error('Action failed:', err);
        showError(extractErrorMessage(err, options.errorMessage || 'تعذر تنفيذ العملية حالياً'));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [showError, showSuccess]
  );

  return { toast, busy, showSuccess, showError, dismissToast, runAction };
}
