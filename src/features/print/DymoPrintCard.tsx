import { Download, Printer, Usb } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { OptionGroup } from '@/components/ui/option-group';
import { Select } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { useActiveLocation } from '@/features/locations/useLocations';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Bin } from '@/types';
import { CopiesStepper } from './CopiesStepper';
import type { DymoOrientation } from './dymoPresets';
import { DYMO_DPI, DYMO_LABEL_SIZES, dymoCanvasSize } from './dymoPresets';
import type { ThermalLabelOptions } from './renderThermalLabel';
import { canvasToPngBlob, renderThermalLabel } from './renderThermalLabel';

const STORAGE_KEY = 'openbin-dymo-print';

interface DymoSettings {
  sizeKey: string;
  orientation: DymoOrientation;
  options: ThermalLabelOptions;
  copies: number;
}

const DEFAULTS: DymoSettings = {
  sizeKey: '30336',
  orientation: 'landscape',
  options: { showQrCode: true, showName: true, showCode: false },
  copies: 1,
};

function loadSettings(): DymoSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    // ignore corrupt storage
  }
  return DEFAULTS;
}

async function canvasToBase64(canvas: HTMLCanvasElement): Promise<string> {
  const blob = await canvasToPngBlob(canvas);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

interface DymoStatus {
  enabled: boolean;
  printer: string;
  locked: boolean;
}

type ConnType = 'usb' | 'network';

const DEFAULT_USB = '/dev/usb/lp0';

function parsePrinter(value: string): { type: ConnType; path: string; host: string; port: string } {
  if (value.startsWith('tcp:')) {
    const [host, port] = value.slice(4).split(':');
    return { type: 'network', path: DEFAULT_USB, host: host ?? '', port: port ?? '9100' };
  }
  return { type: 'usb', path: value.replace(/^device:/, '') || DEFAULT_USB, host: '', port: '9100' };
}

function buildPrinter(c: { type: ConnType; path: string; host: string; port: string }): string {
  if (c.type === 'usb') return `device:${c.path.trim()}`;
  const port = c.port.trim();
  return `tcp:${c.host.trim()}${port && port !== '9100' ? `:${port}` : ''}`;
}

export function DymoPrintCard({ bins }: { bins: Bin[] }) {
  const { showToast } = useToast();
  const location = useActiveLocation();
  const [settings, setSettings] = useState<DymoSettings>(loadSettings);
  const { user } = useAuth();
  const [status, setStatus] = useState<DymoStatus | null>(null);
  const [conn, setConn] = useState(() => parsePrinter(''));
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<'print' | 'png' | 'save' | 'test' | null>(null);
  const enabled = status === null ? null : status.enabled;
  const previewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    apiFetch<DymoStatus>('/api/print/dymo/status')
      .then((r) => {
        setStatus(r);
        setConn(parsePrinter(r.printer));
        setEditing(!r.enabled);
      })
      .catch(() => setStatus({ enabled: false, printer: '', locked: false }));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // storage unavailable
    }
  }, [settings]);

  function update<K extends keyof DymoSettings>(key: K, value: DymoSettings[K]) {
    setSettings((s) => ({ ...s, [key]: value }));
  }

  const size = DYMO_LABEL_SIZES.find((s) => s.key === settings.sizeKey) ?? DYMO_LABEL_SIZES[1];
  const canvasSize = useMemo(
    () => dymoCanvasSize(size.lengthMm, size.widthMm, settings.orientation),
    [size, settings.orientation],
  );
  const first = bins[0];
  const { showQrCode, showName, showCode } = settings.options;

  useEffect(() => {
    const host = previewRef.current;
    if (!host) return;
    if (!first) {
      host.replaceChildren();
      return;
    }
    let cancelled = false;
    renderThermalLabel(first, canvasSize.width, canvasSize.height, { showQrCode, showName, showCode })
      .then((canvas) => {
        if (cancelled) return;
        canvas.style.maxWidth = '100%';
        canvas.style.height = 'auto';
        canvas.style.border = '1px solid var(--border-flat)';
        host.replaceChildren(canvas);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [first, canvasSize.width, canvasSize.height, showQrCode, showName, showCode]);

  const canConfigure = !!user?.isAdmin && !status?.locked;
  const draft = buildPrinter(conn);
  const draftValid = conn.type === 'usb' ? conn.path.trim().startsWith('/') : conn.host.trim().length > 0;

  async function handleTest() {
    setBusy('test');
    try {
      await apiFetch('/api/print/dymo/test', { method: 'POST', body: { printer: draft } });
      showToast({ message: 'Printer is reachable', variant: 'success' });
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : 'Could not reach the printer', variant: 'error' });
    } finally {
      setBusy(null);
    }
  }

  async function handleSave() {
    setBusy('save');
    try {
      const r = await apiFetch<{ printer: string }>('/api/print/dymo/config', { method: 'PUT', body: { printer: draft } });
      setStatus({ enabled: true, printer: r.printer, locked: false });
      setConn(parsePrinter(r.printer));
      setEditing(false);
      showToast({ message: 'Printer saved', variant: 'success' });
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : 'Could not save', variant: 'error' });
    } finally {
      setBusy(null);
    }
  }

  async function handlePrint() {
    if (!location || bins.length === 0) return;
    setBusy('print');
    try {
      const labels = [];
      for (const bin of bins) {
        const canvas = await renderThermalLabel(bin, canvasSize.width, canvasSize.height, settings.options);
        labels.push({ png: await canvasToBase64(canvas), copies: settings.copies });
      }
      const { printed } = await apiFetch<{ printed: number }>('/api/print/dymo', {
        method: 'POST',
        body: { locationId: location.id, labels },
      });
      showToast({ message: `Sent ${printed} label${printed === 1 ? '' : 's'} to the Dymo`, variant: 'success' });
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : 'Printing failed', variant: 'error' });
    } finally {
      setBusy(null);
    }
  }

  async function handleDownloadPng() {
    if (bins.length === 0) return;
    setBusy('png');
    try {
      for (const [i, bin] of bins.entries()) {
        const canvas = await renderThermalLabel(bin, canvasSize.width, canvasSize.height, settings.options);
        const url = URL.createObjectURL(await canvasToPngBlob(canvas));
        const a = document.createElement('a');
        a.href = url;
        a.download = `dymo-${String(i + 1).padStart(2, '0')}-${bin.name.replace(/[^\w-]+/g, '_').slice(0, 40) || 'label'}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        await new Promise((r) => setTimeout(r, 150));
      }
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : 'Export failed', variant: 'error' });
    } finally {
      setBusy(null);
    }
  }

  const count = bins.length * settings.copies;

  return (
    <Card>
      <CardContent>
        <div className="row mb-3">
          <Printer className="h-4 w-4 text-[var(--text-tertiary)]" />
          <Label className="text-[15px] font-semibold text-[var(--text-primary)] pointer-events-none">Dymo LabelWriter</Label>
        </div>

        <div className="space-y-4">
          <div className="px-1 space-y-2">
            <span className="text-[12px] text-[var(--text-secondary)] font-medium block">Printer connection</span>
            {status && !editing ? (
              <div className="flex items-center gap-2">
                <Usb className="h-4 w-4 text-[var(--text-tertiary)] shrink-0" />
                <span className="text-[14px] text-[var(--text-primary)] break-all flex-1">
                  {status.printer || 'Not set up'}
                  {status.locked && <span className="text-[var(--text-tertiary)]"> (set by DYMO_PRINTER)</span>}
                </span>
                {canConfigure && (
                  <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                    Change
                  </Button>
                )}
              </div>
            ) : canConfigure ? (
              <div className="space-y-2">
                <OptionGroup
                  options={[
                    { key: 'usb', label: 'USB on the server' },
                    { key: 'network', label: 'Print server' },
                  ]}
                  value={conn.type}
                  onChange={(v) => setConn({ ...conn, type: v })}
                  size="sm"
                />
                {conn.type === 'usb' ? (
                  <label htmlFor="dymo-path" className="text-[12px] text-[var(--text-secondary)] block">
                    Device path
                    <Input id="dymo-path" value={conn.path} onChange={(e) => setConn({ ...conn, path: e.target.value })} placeholder={DEFAULT_USB} />
                  </label>
                ) : (
                  <div className="grid grid-cols-[1fr_6rem] gap-2">
                    <label htmlFor="dymo-host" className="text-[12px] text-[var(--text-secondary)]">
                      Host
                      <Input id="dymo-host" value={conn.host} onChange={(e) => setConn({ ...conn, host: e.target.value })} placeholder="printserver.local" />
                    </label>
                    <label htmlFor="dymo-port" className="text-[12px] text-[var(--text-secondary)]">
                      Port
                      <Input id="dymo-port" inputMode="numeric" value={conn.port} onChange={(e) => setConn({ ...conn, port: e.target.value })} placeholder="9100" />
                    </label>
                  </div>
                )}
                <p className="text-[12px] text-[var(--text-tertiary)]">
                  {conn.type === 'usb'
                    ? 'The printer must be passed into the OpenBin container (see docker-compose.yml).'
                    : 'A raw print port, for example p910nd on a Raspberry Pi.'}
                </p>
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1" onClick={handleTest} disabled={!draftValid || busy !== null}>
                    {busy === 'test' ? 'Testing…' : 'Test connection'}
                  </Button>
                  <Button className="flex-1" onClick={handleSave} disabled={!draftValid || busy !== null}>
                    {busy === 'save' ? 'Saving…' : 'Save'}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="px-1 space-y-2">
            <span className="text-[12px] text-[var(--text-secondary)] font-medium block">Label type</span>
            <Select
              value={size.key}
              options={DYMO_LABEL_SIZES.map((s) => ({ value: s.key, label: `${s.name} · ${s.lengthMm} × ${s.widthMm} mm` }))}
              onChange={(v) => update('sizeKey', v)}
              ariaLabel="Dymo label type"
            />
            <OptionGroup
              options={[
                { key: 'landscape', label: 'Landscape' },
                { key: 'portrait', label: 'Portrait (QR on top)' },
              ]}
              value={settings.orientation}
              onChange={(v) => update('orientation', v)}
              size="sm"
            />
            <p className="text-[12px] text-[var(--text-tertiary)]">
              Rendered at {DYMO_DPI} dpi ({canvasSize.width} × {canvasSize.height} px).
            </p>
          </div>

          <div className="space-y-1 px-1">
            <span className="text-[12px] text-[var(--text-secondary)] font-medium block mb-1">Visible Elements</span>
            {([
              { key: 'showQrCode', label: 'QR Code' },
              { key: 'showName', label: 'Name' },
              { key: 'showCode', label: 'Code' },
            ] as const).map(({ key, label }) => (
              <label key={key} htmlFor={`dymo-opt-${key}`} className="flex items-center gap-3 px-2 py-1.5 cursor-pointer rounded-[var(--radius-sm)] hover:bg-[var(--bg-hover)] transition-colors">
                <Checkbox
                  id={`dymo-opt-${key}`}
                  checked={settings.options[key]}
                  onCheckedChange={(checked) => update('options', { ...settings.options, [key]: !!checked })}
                />
                <span className="text-[15px] text-[var(--text-primary)]">{label}</span>
              </label>
            ))}
          </div>

          <CopiesStepper label="Copies of each label" value={settings.copies} onChange={(v) => update('copies', v)} max={20} />

          <div className="px-1">
            <span className="text-[12px] text-[var(--text-secondary)] font-medium block mb-2">Preview</span>
            <div ref={previewRef} className="flex justify-center min-h-12">
              {!first && <span className="text-[13px] text-[var(--text-tertiary)]">Select a bin to preview</span>}
            </div>
          </div>

          <div className="px-1 space-y-2">
            {enabled === false ? (
              <p className="text-[13px] text-[var(--text-secondary)]">
                {canConfigure
                  ? 'Choose the printer above to turn on direct printing, or download the label images.'
                  : 'Direct printing isn’t set up yet. Ask an admin to choose the printer, or download the label images.'}
              </p>
            ) : (
              <Button className="w-full" onClick={handlePrint} disabled={count === 0 || busy !== null || !enabled || !location}>
                <Printer className="h-4 w-4 mr-2" />
                {busy === 'print' ? 'Printing…' : `Print ${count} label${count === 1 ? '' : 's'}`}
              </Button>
            )}
            <Button variant="outline" className="w-full" onClick={handleDownloadPng} disabled={bins.length === 0 || busy !== null}>
              <Download className="h-4 w-4 mr-2" />
              {busy === 'png' ? 'Preparing…' : `Download PNG${bins.length === 1 ? '' : 's'}`}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
