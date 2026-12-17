import { Download, Printer } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { useActiveLocation } from '@/features/locations/useLocations';
import { apiFetch } from '@/lib/api';
import type { Bin } from '@/types';
import { CopiesStepper } from './CopiesStepper';
import { DYMO_DPI, DYMO_LABEL_SIZES, dymoCanvasSize } from './dymoPresets';
import type { ThermalLabelOptions } from './renderThermalLabel';
import { canvasToPngBlob, renderThermalLabel } from './renderThermalLabel';

const STORAGE_KEY = 'openbin-dymo-print';

interface DymoSettings {
  sizeKey: string;
  options: ThermalLabelOptions;
  copies: number;
}

const DEFAULTS: DymoSettings = {
  sizeKey: '30336',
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

export function DymoPrintCard({ bins }: { bins: Bin[] }) {
  const { showToast } = useToast();
  const location = useActiveLocation();
  const [settings, setSettings] = useState<DymoSettings>(loadSettings);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<'print' | 'png' | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    apiFetch<{ enabled: boolean }>('/api/print/dymo/status')
      .then((r) => setEnabled(r.enabled))
      .catch(() => setEnabled(false));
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
  const canvasSize = useMemo(() => dymoCanvasSize(size.lengthMm, size.widthMm), [size]);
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
            <span className="text-[12px] text-[var(--text-secondary)] font-medium block">Label type</span>
            <Select
              value={size.key}
              options={DYMO_LABEL_SIZES.map((s) => ({ value: s.key, label: `${s.name} · ${s.lengthMm} × ${s.widthMm} mm` }))}
              onChange={(v) => update('sizeKey', v)}
              ariaLabel="Dymo label type"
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
                Direct printing isn't set up on this server. Set <code>DYMO_PRINTER</code> (for example <code>device:/dev/usb/lp0</code> or <code>tcp:printserver:9100</code>) and restart, or download the label images.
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
