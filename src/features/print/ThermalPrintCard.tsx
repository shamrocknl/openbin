import { Bluetooth, Download, Printer, Unplug, Usb } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { OptionGroup } from '@/components/ui/option-group';
import { Select } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import type { Bin } from '@/types';
import { CopiesStepper } from './CopiesStepper';
import { expandBinsByCopies } from './expandBins';
import type { NiimbotConnection, NiimbotTransport } from './niimbotPrinter';
import { connectNiimbot, getSupportedTransports } from './niimbotPrinter';
import type { ThermalLabelOptions } from './renderThermalLabel';
import { canvasToPngBlob, renderThermalLabel } from './renderThermalLabel';
import type { ThermalModelKey } from './thermalPresets';
import {
  CUSTOM_ROLL_KEY,
  clampRollSize,
  computeThermalCanvasSize,
  getThermalModel,
  THERMAL_MODELS,
  THERMAL_ROLL_SIZES,
} from './thermalPresets';

const DEFAULT_ROLL_KEY = '50x30';
const STORAGE_KEY = 'openbin-thermal-print';

interface ThermalSettings {
  model: ThermalModelKey;
  rollKey: string;
  customWidthMm: number;
  customLengthMm: number;
  options: ThermalLabelOptions;
  copies: number;
}

const DEFAULTS: ThermalSettings = {
  model: 'b1',
  rollKey: '50x30',
  customWidthMm: 40,
  customLengthMm: 30,
  options: { showQrCode: true, showName: true, showCode: false },
  copies: 1,
};

function loadSettings(): ThermalSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    // ignore corrupt storage
  }
  return DEFAULTS;
}

interface ThermalPrintCardProps {
  bins: Bin[];
}

export function ThermalPrintCard({ bins }: ThermalPrintCardProps) {
  const { showToast } = useToast();
  const [settings, setSettings] = useState<ThermalSettings>(loadSettings);
  const [connection, setConnection] = useState<NiimbotConnection | null>(null);
  const [busy, setBusy] = useState<'connect' | 'print' | 'png' | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const transports = useMemo(() => getSupportedTransports(), []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // storage unavailable
    }
  }, [settings]);

  function update<K extends keyof ThermalSettings>(key: K, value: ThermalSettings[K]) {
    setSettings((s) => ({ ...s, [key]: value }));
  }

  const model = getThermalModel(settings.model);
  const availableRolls = THERMAL_ROLL_SIZES.filter((r) => !r.proOnly || settings.model === 'b1-pro');
  const rollOptions = [
    ...availableRolls.map((r) => ({ value: r.key, label: `${r.widthMm} × ${r.lengthMm} mm` })),
    { value: CUSTOM_ROLL_KEY, label: 'Custom size…' },
  ];
  const isPro = settings.model === 'b1-pro';
  const matchedRoll = THERMAL_ROLL_SIZES.find((r) => r.key === settings.rollKey && (!r.proOnly || isPro));
  const isCustom = settings.rollKey === CUSTOM_ROLL_KEY;
  const effectiveRollKey = isCustom ? CUSTOM_ROLL_KEY : (matchedRoll?.key ?? DEFAULT_ROLL_KEY);
  const activeRoll = THERMAL_ROLL_SIZES.find((r) => r.key === effectiveRollKey);
  const size = activeRoll
    ? { widthMm: activeRoll.widthMm, lengthMm: activeRoll.lengthMm }
    : clampRollSize(settings.customWidthMm, settings.customLengthMm);
  const canvasSize = computeThermalCanvasSize(size.widthMm, size.lengthMm, model);

  const labelBins = useMemo(() => expandBinsByCopies(bins, settings.copies), [bins, settings.copies]);

  // Live preview of the first label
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
        canvas.style.background = '#fff';
        host.replaceChildren(canvas);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [first, canvasSize.width, canvasSize.height, showQrCode, showName, showCode]);

  async function handleConnect(transport: NiimbotTransport) {
    setBusy('connect');
    try {
      const conn = await connectNiimbot(transport);
      setConnection(conn);
      if (conn.modelKey) update('model', conn.modelKey);
      showToast({ message: `Connected to ${conn.modelName ?? 'printer'}`, variant: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not connect';
      // User dismissing the device picker is not an error worth surfacing.
      if (!/cancel|chosen|No port selected/i.test(msg)) showToast({ message: msg, variant: 'error' });
    } finally {
      setBusy(null);
    }
  }

  async function handleDisconnect() {
    try {
      await connection?.disconnect();
    } catch {
      // already gone
    }
    setConnection(null);
  }

  async function renderAll(): Promise<HTMLCanvasElement[]> {
    const out: HTMLCanvasElement[] = [];
    for (const bin of labelBins) {
      out.push(await renderThermalLabel(bin, canvasSize.width, canvasSize.height, settings.options));
    }
    return out;
  }

  async function handlePrint() {
    if (!connection || labelBins.length === 0) return;
    setBusy('print');
    setProgress(null);
    try {
      const canvases = await renderAll();
      await connection.print(canvases, (done, total) => setProgress(`${done} / ${total}`));
      showToast({ message: `Printed ${canvases.length} label${canvases.length === 1 ? '' : 's'}`, variant: 'success' });
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : 'Printing failed', variant: 'error' });
      // The connection may have dropped mid-print.
      if (!connection) setConnection(null);
    } finally {
      setBusy(null);
      setProgress(null);
    }
  }

  async function handleDownloadPng() {
    if (labelBins.length === 0) return;
    setBusy('png');
    try {
      const canvases = await renderAll();
      for (let i = 0; i < canvases.length; i++) {
        const blob = await canvasToPngBlob(canvases[i]);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const safeName = labelBins[i].name.replace(/[^\w-]+/g, '_').slice(0, 40) || 'label';
        a.download = `label-${String(i + 1).padStart(2, '0')}-${safeName}-${size.widthMm}x${size.lengthMm}mm-${model.dpi}dpi.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        // Browsers throttle bursts of downloads.
        await new Promise((r) => setTimeout(r, 150));
      }
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : 'Export failed', variant: 'error' });
    } finally {
      setBusy(null);
    }
  }

  const count = labelBins.length;
  const canDirect = transports.length > 0;

  return (
    <Card>
      <CardContent>
        <div className="row mb-3">
          <Printer className="h-4 w-4 text-[var(--text-tertiary)]" />
          <Label className="text-[15px] font-semibold text-[var(--text-primary)] pointer-events-none">Thermal Printer (Niimbot)</Label>
        </div>

        <div className="space-y-4">
          <div className="px-1">
            <span className="text-[12px] text-[var(--text-secondary)] font-medium block mb-2">Printer</span>
            <OptionGroup
              options={THERMAL_MODELS.map((m) => ({ key: m.key, label: `${m.name} · ${m.dpi} dpi` }))}
              value={settings.model}
              onChange={(v) => update('model', v)}
              size="sm"
            />
          </div>

          <div className="px-1 space-y-2">
            <span className="text-[12px] text-[var(--text-secondary)] font-medium block">Label Roll Size</span>
            <Select
              value={effectiveRollKey}
              options={rollOptions}
              onChange={(v) => update('rollKey', v)}
              ariaLabel="Label roll size"
            />
            {effectiveRollKey === CUSTOM_ROLL_KEY && (
              <div className="grid grid-cols-2 gap-2">
                <label htmlFor="thermal-custom-width" className="text-[12px] text-[var(--text-secondary)]">
                  Width (20–50 mm)
                  <Input
                    id="thermal-custom-width"
                    type="number"
                    inputMode="decimal"
                    min={20}
                    max={50}
                    value={settings.customWidthMm}
                    onChange={(e) => update('customWidthMm', Number(e.target.value))}
                  />
                </label>
                <label htmlFor="thermal-custom-length" className="text-[12px] text-[var(--text-secondary)]">
                  Length (8–350 mm)
                  <Input
                    id="thermal-custom-length"
                    type="number"
                    inputMode="decimal"
                    min={8}
                    max={350}
                    value={settings.customLengthMm}
                    onChange={(e) => update('customLengthMm', Number(e.target.value))}
                  />
                </label>
              </div>
            )}
            <p className="text-[12px] text-[var(--text-tertiary)]">
              Width is across the roll, length is the feed direction. Image: {canvasSize.width} × {canvasSize.height} px.
            </p>
          </div>

          <div className="space-y-1 px-1">
            <span className="text-[12px] text-[var(--text-secondary)] font-medium block mb-1">Visible Elements</span>
            {([
              { key: 'showQrCode', label: 'QR Code' },
              { key: 'showName', label: 'Name' },
              { key: 'showCode', label: 'Code' },
            ] as const).map(({ key, label }) => (
              <label key={key} htmlFor={`thermal-opt-${key}`} className="flex items-center gap-3 px-2 py-1.5 cursor-pointer rounded-[var(--radius-sm)] hover:bg-[var(--bg-hover)] transition-colors">
                <Checkbox
                  id={`thermal-opt-${key}`}
                  checked={settings.options[key]}
                  onCheckedChange={(checked) => update('options', { ...settings.options, [key]: !!checked })}
                />
                <span className="text-[15px] text-[var(--text-primary)]">{label}</span>
              </label>
            ))}
          </div>

          <CopiesStepper label="Copies of each label" value={settings.copies} onChange={(v) => update('copies', v)} max={20} />
          <p className="px-1 -mt-2 text-[12px] text-[var(--text-tertiary)]">E.g. 4 to stick the same label on every side of a box. Applies to printing and PNG download.</p>

          <div className="px-1">
            <span className="text-[12px] text-[var(--text-secondary)] font-medium block mb-2">Preview</span>
            <div ref={previewRef} className="flex justify-center min-h-12">
              {!first && <span className="text-[13px] text-[var(--text-tertiary)]">Select a bin to preview</span>}
            </div>
          </div>

          <div className="px-1 space-y-2">
            {connection ? (
              <div className="flex gap-2">
                <Button className="flex-1" onClick={handlePrint} disabled={count === 0 || busy !== null}>
                  <Printer className="h-4 w-4 mr-2" />
                  {busy === 'print' ? `Printing${progress ? ` ${progress}` : '…'}` : `Print ${count} label${count === 1 ? '' : 's'}`}
                </Button>
                <Button variant="outline" onClick={handleDisconnect} disabled={busy === 'print'} aria-label="Disconnect printer">
                  <Unplug className="h-4 w-4" />
                </Button>
              </div>
            ) : canDirect ? (
              <div className="flex gap-2">
                {transports.includes('bluetooth') && (
                  <Button className="flex-1" onClick={() => handleConnect('bluetooth')} disabled={busy !== null}>
                    <Bluetooth className="h-4 w-4 mr-2" />
                    {busy === 'connect' ? 'Connecting…' : 'Connect via Bluetooth'}
                  </Button>
                )}
                {transports.includes('serial') && (
                  <Button className="flex-1" variant={transports.includes('bluetooth') ? 'outline' : 'default'} onClick={() => handleConnect('serial')} disabled={busy !== null}>
                    <Usb className="h-4 w-4 mr-2" />
                    Connect via USB
                  </Button>
                )}
              </div>
            ) : (
              <p className="text-[13px] text-[var(--text-secondary)]">
                Direct printing needs Chrome or Edge over HTTPS (or localhost). Firefox, Safari and iOS can't connect to the printer, so download the label images below and print them with the Niimbot app.
              </p>
            )}
            <Button variant="outline" className="w-full" onClick={handleDownloadPng} disabled={count === 0 || busy !== null}>
              <Download className="h-4 w-4 mr-2" />
              {busy === 'png' ? 'Preparing…' : `Download PNG${count === 1 ? '' : 's'} (${model.dpi} dpi)`}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
