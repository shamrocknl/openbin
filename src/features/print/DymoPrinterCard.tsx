import { ChevronDown, Printer } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { OptionGroup } from '@/components/ui/option-group';
import { useToast } from '@/components/ui/toast';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import type { DymoPrinterState } from './useDymoPrinter';

type ConnType = 'usb' | 'network';

interface Conn {
  type: ConnType;
  path: string;
  host: string;
  port: string;
}

const DEFAULT_USB = '/dev/usb/lp0';

export function parsePrinter(value: string): Conn {
  if (value.startsWith('tcp:')) {
    const [host, port] = value.slice(4).split(':');
    return { type: 'network', path: DEFAULT_USB, host: host ?? '', port: port ?? '9100' };
  }
  return { type: 'usb', path: value.replace(/^device:/, '') || DEFAULT_USB, host: '', port: '9100' };
}

export function buildPrinter(c: Conn): string {
  if (c.type === 'usb') return `device:${c.path.trim()}`;
  const port = c.port.trim();
  return `tcp:${c.host.trim()}${port && port !== '9100' ? `:${port}` : ''}`;
}

interface DymoPrinterCardProps {
  printer: DymoPrinterState;
  expanded: boolean;
  onExpandedChange: (v: boolean) => void;
}

export function DymoPrinterCard({ printer, expanded, onExpandedChange }: DymoPrinterCardProps) {
  const { status } = printer;
  const { user } = useAuth();
  const { showToast } = useToast();
  const [conn, setConn] = useState<Conn | null>(null);
  const [busy, setBusy] = useState<'save' | 'test' | null>(null);

  const canConfigure = !!user?.isAdmin && !status?.locked;
  const current = conn ?? parsePrinter(status?.printer ?? '');
  const draft = buildPrinter(current);
  const draftValid = current.type === 'usb' ? current.path.trim().startsWith('/') : current.host.trim().length > 0;

  async function handleTest() {
    setBusy('test');
    try {
      await printer.test(draft);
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
      await printer.save(draft);
      setConn(null);
      showToast({ message: 'Printer saved', variant: 'success' });
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : 'Could not save', variant: 'error' });
    } finally {
      setBusy(null);
    }
  }

  const summary = status ? (status.enabled ? status.printer : 'not set up') : '';

  return (
    <Card>
      <CardContent>
        <button type="button" className="row-spread w-full" aria-expanded={expanded} onClick={() => onExpandedChange(!expanded)}>
          <div className="row">
            <Printer className="h-4 w-4 text-[var(--text-tertiary)]" />
            <Label className="text-[15px] font-semibold text-[var(--text-primary)] pointer-events-none">Dymo Printer</Label>
            {!expanded && summary && <span className="text-[13px] text-[var(--text-tertiary)] truncate">({summary})</span>}
          </div>
          <ChevronDown className={cn('h-5 w-5 text-[var(--text-tertiary)] transition-transform duration-200', expanded && 'rotate-180')} />
        </button>

        {expanded && (
          <div className="mt-3 space-y-3 px-1">
            {!canConfigure ? (
              <p className="text-[14px] text-[var(--text-secondary)]">
                {status?.enabled
                  ? `Printing to ${status.printer}${status.locked ? ' (set by the DYMO_PRINTER environment variable)' : ''}.`
                  : 'Direct printing isn’t set up yet. Ask an admin to choose the printer.'}
              </p>
            ) : (
              <>
                <OptionGroup
                  options={[
                    { key: 'usb', label: 'USB on the server' },
                    { key: 'network', label: 'Print server' },
                  ]}
                  value={current.type}
                  onChange={(v) => setConn({ ...current, type: v })}
                  size="sm"
                />
                {current.type === 'usb' ? (
                  <label htmlFor="dymo-path" className="text-[12px] text-[var(--text-secondary)] block">
                    Device path
                    <Input id="dymo-path" value={current.path} onChange={(e) => setConn({ ...current, path: e.target.value })} placeholder={DEFAULT_USB} />
                  </label>
                ) : (
                  <div className="grid grid-cols-[1fr_6rem] gap-2">
                    <label htmlFor="dymo-host" className="text-[12px] text-[var(--text-secondary)]">
                      Host
                      <Input id="dymo-host" value={current.host} onChange={(e) => setConn({ ...current, host: e.target.value })} placeholder="printserver.local" />
                    </label>
                    <label htmlFor="dymo-port" className="text-[12px] text-[var(--text-secondary)]">
                      Port
                      <Input id="dymo-port" inputMode="numeric" value={current.port} onChange={(e) => setConn({ ...current, port: e.target.value })} placeholder="9100" />
                    </label>
                  </div>
                )}
                <p className="text-[12px] text-[var(--text-tertiary)]">
                  {current.type === 'usb'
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
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
