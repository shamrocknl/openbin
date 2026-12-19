import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { OptionGroup, type OptionGroupOption } from '@/components/ui/option-group';
import { AreaPicker } from '@/features/areas/AreaPicker';
import { LocationSelectList } from '@/features/locations/LocationSelectList';
import { useTerminology } from '@/lib/terminology';
import type { Location } from '@/types';

export type MoveMode = 'temporary' | 'permanent' | 'home';

export interface MoveChoice {
  mode: MoveMode;
  locationId: string | null;
  areaId: string | null;
  backBy: string;
}

export const EMPTY_MOVE: MoveChoice = { mode: 'temporary', locationId: null, areaId: null, backBy: '' };

/** Can this choice be submitted? Returning home needs no target. */
export function moveChoiceValid(c: MoveChoice): boolean {
  return c.mode === 'home' || !!c.locationId;
}

interface MoveFieldsProps {
  value: MoveChoice;
  onChange: (next: MoveChoice) => void;
  locations: Location[];
  /** Offer "Return home" (the bin is away, or at least one selected bin is). */
  canReturnHome?: boolean;
  homeName?: string | null;
  /** Where the bin is now. It stays in the list so the bin can move to another area of the same location. */
  currentLocationId?: string | null;
}

export function MoveFields({ value, onChange, locations, canReturnHome, homeName, currentLocationId }: MoveFieldsProps) {
  const t = useTerminology();
  const shown = currentLocationId
    ? locations.map((l) => (l.id === currentLocationId ? { ...l, name: `${l.name} (current, pick another ${t.area})` } : l))
    : locations;
  const options: OptionGroupOption<MoveMode>[] = [
    { key: 'temporary', label: 'For a while' },
    { key: 'permanent', label: 'For good' },
    ...(canReturnHome ? [{ key: 'home' as const, label: 'Return home' }] : []),
  ];

  return (
    <div className="flex flex-col gap-4 py-2">
      <OptionGroup options={options} value={value.mode} onChange={(mode) => onChange({ ...value, mode })} aria-label="Move kind" />
      {value.mode === 'home' ? (
        <p className="text-[14px] text-[var(--text-secondary)]">
          {homeName ? `The ${t.bin} goes back to ${homeName}, in its old ${t.area}.` : `Each ${t.bin} goes back to its home ${t.location}.`}
        </p>
      ) : (
        <>
          <p className="text-[13px] text-[var(--text-tertiary)]">
            {value.mode === 'temporary'
              ? `Its home stays where it is now. Stock counts at the ${t.location} it is in.`
              : `The new ${t.location} becomes its home.`}
          </p>
          <LocationSelectList
            locations={shown}
            value={value.locationId}
            onChange={(locationId) => onChange({ ...value, locationId, areaId: null })}
            emptyMessage={`No other ${t.locations} available`}
          />
          {value.locationId && (
            <div className="flex flex-col gap-1.5">
              <Label>{t.Area}</Label>
              <AreaPicker locationId={value.locationId} value={value.areaId} onChange={(areaId) => onChange({ ...value, areaId })} />
            </div>
          )}
          {value.mode === 'temporary' && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="move-back-by">Back by (optional)</Label>
              <Input id="move-back-by" type="date" className="w-48" value={value.backBy} onChange={(e) => onChange({ ...value, backBy: e.target.value })} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
