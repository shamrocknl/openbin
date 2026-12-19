import { useCallback, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { EMPTY_MOVE, type MoveChoice, MoveFields, moveChoiceValid } from '@/features/bins/MoveFields';
import { lookupBinByCodeSafe, moveBin } from '@/features/bins/useBins';
import { useLocationList } from '@/features/locations/useLocations';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { parseBinLink } from '@/lib/qr';
import { useTerminology } from '@/lib/terminology';
import { haptic } from '@/lib/utils';
import type { Bin } from '@/types';
import { Html5QrcodePlugin } from './Html5QrcodePlugin';

interface ScanMoveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface Row {
  id: string;
  name: string;
  ok: boolean;
  message?: string;
}

/** Choose where bins go, then scan one QR code after another; each scanned bin is moved. */
export function ScanMoveDialog({ open, onOpenChange }: ScanMoveDialogProps) {
  const t = useTerminology();
  const { activeLocationId } = useAuth();
  const { locations } = useLocationList();
  const [choice, setChoice] = useState<MoveChoice>(EMPTY_MOVE);
  const [started, setStarted] = useState(false);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const seen = useRef(new Set<string>());
  const busy = useRef(false);

  function close(next: boolean) {
    if (!next) {
      setStarted(false);
      setCode('');
      setCodeError('');
      setRows([]);
      seen.current.clear();
    }
    onOpenChange(next);
  }

  /** Move one bin and add a row for it, once per bin. */
  const moveOne = useCallback(
    async (bin: Bin) => {
      try {
        await moveBin(bin.id, choice);
        haptic();
        setRows((prev) => [{ id: bin.id, name: bin.name || bin.short_code, ok: true }, ...prev]);
      } catch (err) {
        setRows((prev) => [{ id: bin.id, name: bin.name || bin.short_code, ok: false, message: err instanceof ApiError ? err.message : 'Could not move' }, ...prev]);
      }
    },
    [choice],
  );

  const handleScan = useCallback(
    async (text: string) => {
      const link = parseBinLink(text);
      if (!link || busy.current) return;
      const binId = link.value;
      if (seen.current.has(binId)) return;
      seen.current.add(binId);
      busy.current = true;
      try {
        const bin = link.type === 'code' ? (await lookupBinByCodeSafe(link.value)).bin : await apiFetch<Bin>(`/api/bins/${binId}`);
        if (!bin) throw new Error('not found');
        await moveOne(bin);
      } catch {
        seen.current.delete(binId);
      } finally {
        busy.current = false;
      }
    },
    [moveOne],
  );

  /** Typed code (or a pasted bin link): look the bin up and move it, then clear the field for the next one. */
  async function handleManual() {
    const text = code.trim();
    if (!text || busy.current) return;
    setCodeError('');
    busy.current = true;
    try {
      const link = parseBinLink(text);
      const bin = link?.type === 'id'
        ? await apiFetch<Bin>(`/api/bins/${link.value}`)
        : (await lookupBinByCodeSafe(link ? link.value : text)).bin;
      if (!bin) {
        setCodeError(`No ${t.bin} found with that code`);
        return;
      }
      if (seen.current.has(bin.id)) {
        setCodeError(`${bin.name || bin.short_code} was already handled`);
      } else {
        seen.current.add(bin.id);
        await moveOne(bin);
      }
      setCode('');
    } catch {
      setCodeError(`No ${t.bin} found with that code`);
    } finally {
      busy.current = false;
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Scan to move {t.bins}</DialogTitle>
          <DialogDescription>
            {started ? `Scan each ${t.bin} QR code. It is moved as soon as it is read.` : `Choose where the ${t.bins} go, then scan them one by one.`}
          </DialogDescription>
        </DialogHeader>
        {started ? (
          <>
            {open && <Html5QrcodePlugin paused={false} onScanSuccess={handleScan} />}
            <form
              className="flex flex-col gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                void handleManual();
              }}
            >
              <div className="flex gap-2">
                <Input
                  aria-label={`${t.Bin} code`}
                  placeholder={`Type a ${t.bin} code`}
                  autoCapitalize="characters"
                  autoComplete="off"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
                <Button type="submit" variant="outline" disabled={!code.trim()}>Move</Button>
              </div>
              {codeError && <p role="alert" className="text-[13px] text-[var(--destructive)]">{codeError}</p>}
            </form>
            <ul className="flex flex-col gap-1 max-h-40 overflow-y-auto" aria-label="Scanned bins">
              {rows.map((r) => (
                <li key={r.id} className={r.ok ? 'text-[14px]' : 'text-[14px] text-[var(--destructive)]'}>
                  {r.ok ? `Moved ${r.name}` : `${r.name}: ${r.message}`}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <MoveFields value={choice} onChange={setChoice} locations={locations} currentLocationId={activeLocationId} canReturnHome />
        )}
        <DialogFooter>
          {started ? (
            <Button onClick={() => close(false)}>Done ({rows.filter((r) => r.ok).length} moved)</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => close(false)}>Cancel</Button>
              <Button disabled={!moveChoiceValid(choice)} onClick={() => setStarted(true)}>Start scanning</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
