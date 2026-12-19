import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AreaPicker } from '@/features/areas/AreaPicker';
import { LocationSelectList } from '@/features/locations/LocationSelectList';
import { useLocationList } from '@/features/locations/useLocations';
import { MONTHS, type SeasonReminder } from './lendAndReminder';

interface SeasonReminderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: SeasonReminder | null;
  defaultLocationId: string;
  onSave: (r: SeasonReminder) => Promise<void> | void;
}

export function SeasonReminderDialog({ open, onOpenChange, current, defaultLocationId, onSave }: SeasonReminderDialogProps) {
  const { locations } = useLocationList();
  const [message, setMessage] = useState('');
  const [month, setMonth] = useState(11);
  const [locationId, setLocationId] = useState<string | null>(null);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMessage(current?.message ?? '');
    setMonth(current?.month ?? new Date().getMonth() + 1);
    setLocationId(current?.targetLocationId ?? defaultLocationId);
    setAreaId(current?.targetAreaId ?? null);
    setBusy(false);
  }, [open, current, defaultLocationId]);

  async function submit() {
    if (!message.trim() || !locationId || busy) return;
    setBusy(true);
    try {
      await onSave({ message: message.trim(), month, day: current?.day ?? 1, targetLocationId: locationId, targetAreaId: areaId });
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{current ? 'Change season reminder' : 'Season reminder'}</DialogTitle>
          <DialogDescription>It shows on the dashboard from the first of the month, with a Move button.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 py-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rem-message">Reminder</Label>
            <Input id="rem-message" value={message} maxLength={200} placeholder="Christmas bins to the living room" onChange={(e) => setMessage(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rem-month">Month</Label>
            <select id="rem-month" className="h-10 w-48 rounded-[var(--radius-sm)] border border-[var(--border-flat)] bg-[var(--bg-input)] px-2" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Move it to</Label>
            <LocationSelectList locations={locations} value={locationId} onChange={(id) => { setLocationId(id); setAreaId(null); }} />
            {locationId && <AreaPicker locationId={locationId} value={areaId} onChange={setAreaId} />}
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={!message.trim() || !locationId || busy}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
