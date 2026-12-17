import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';

export interface DymoStatus {
  enabled: boolean;
  /** Saved or env value, for example `device:/dev/usb/lp0` or `tcp:pi.local:9100`. */
  printer: string;
  /** True when the DYMO_PRINTER env var is set and overrides the setting. */
  locked: boolean;
}

/** Which printer the server prints Dymo labels to, and the admin actions to change it. */
export function useDymoPrinter() {
  const [status, setStatus] = useState<DymoStatus | null>(null);

  const reload = useCallback(async () => {
    try {
      setStatus(await apiFetch<DymoStatus>('/api/print/dymo/status'));
    } catch {
      setStatus({ enabled: false, printer: '', locked: false });
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const save = useCallback(async (printer: string) => {
    const r = await apiFetch<{ printer: string }>('/api/print/dymo/config', { method: 'PUT', body: { printer } });
    setStatus({ enabled: r.printer !== '', printer: r.printer, locked: false });
  }, []);

  const test = useCallback(async (printer: string) => {
    await apiFetch('/api/print/dymo/test', { method: 'POST', body: { printer } });
  }, []);

  return { status, save, test };
}

export type DymoPrinterState = ReturnType<typeof useDymoPrinter>;
