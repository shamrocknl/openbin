import { useCallback, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EMPTY_MOVE, type MoveChoice, MoveFields, moveChoiceValid } from '@/features/bins/MoveFields';
import { moveBin } from '@/features/bins/useBins';
import { useLocationList } from '@/features/locations/useLocations';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BIN_URL_REGEX } from '@/lib/qr';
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
  const [rows, setRows] = useState<Row[]>([]);
  const seen = useRef(new Set<string>());
  const busy = useRef(false);

  function close(next: boolean) {
    if (!next) {
      setStarted(false);
      setRows([]);
      seen.current.clear();
    }
    onOpenChange(next);
  }

  const handleScan = useCallback(
    async (text: string) => {
      const match = text.match(BIN_URL_REGEX);
      if (!match || busy.current) return;
      const binId = match[1];
      if (seen.current.has(binId)) return;
      seen.current.add(binId);
      busy.current = true;
      try {
        const bin = await apiFetch<Bin>(`/api/bins/${binId}`);
        try {
          await moveBin(bin.id, choice);
          haptic();
          setRows((prev) => [{ id: bin.id, name: bin.name || bin.short_code, ok: true }, ...prev]);
        } catch (err) {
          setRows((prev) => [{ id: bin.id, name: bin.name || bin.short_code, ok: false, message: err instanceof ApiError ? err.message : 'Could not move' }, ...prev]);
        }
      } catch {
        seen.current.delete(binId);
      } finally {
        busy.current = false;
      }
    },
    [choice],
  );

  const targets = locations.filter((l) => l.id !== activeLocationId);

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
            <ul className="flex flex-col gap-1 max-h-40 overflow-y-auto" aria-label="Scanned bins">
              {rows.map((r) => (
                <li key={r.id} className={r.ok ? 'text-[14px]' : 'text-[14px] text-[var(--destructive)]'}>
                  {r.ok ? `Moved ${r.name}` : `${r.name}: ${r.message}`}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <MoveFields value={choice} onChange={setChoice} locations={targets} canReturnHome />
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
