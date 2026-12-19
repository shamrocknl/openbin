import { ArrowRightLeft, Luggage } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { BinTitle } from '@/features/bins/BinTitle';
import { returnLentBin } from '@/features/bins/lendAndReminder';
import { returnBinHome } from '@/features/bins/useBins';
import { ReturnItemDialog } from '@/features/checkouts/ReturnItemDialog';
import { formatDate, getErrorMessage } from '@/lib/utils';
import { BlockCard, Chip, EmptyLine, LocationChip, SectionHeader, useShowAll } from './DashboardWidgets';
import type { MoveRow, TripCard } from './useDashboardSummary';

/** One card per direction that has a shortage or planned items: "Going to Zeeland". */
export function DashboardTripsBlock({ trips }: { trips: TripCard[] }) {
  const navigate = useNavigate();
  return (
    <section aria-labelledby="dash-trips" className="flex flex-col gap-2 min-w-0" data-testid="block-trips">
      <SectionHeader id="dash-trips" icon={Luggage} title="Trips" />
      <BlockCard>
        {trips.length === 0 ? (
          <EmptyLine>No trips planned</EmptyLine>
        ) : (
          <ul className="flex flex-col gap-1">
            {trips.map((t) => (
              <li key={t.location_id} className="flex flex-col gap-1.5 px-2.5 py-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-input)]" data-testid="trip-card">
                <p className="text-[14px] font-semibold text-[var(--text-primary)]">Going to {t.location_name}</p>
                <p className="text-[12.5px] text-[var(--text-secondary)]">
                  {t.count} to bring{t.in_transit > 0 ? `, ${t.in_transit} already in transit` : ''}
                </p>
                {t.first_items.length > 0 && (
                  <p className="text-[12px] text-[var(--text-tertiary)] truncate">{t.first_items.join(', ')}{t.count + t.in_transit > t.first_items.length ? ', …' : ''}</p>
                )}
                <div>
                  <Button size="sm" variant="outline" onClick={() => navigate(`/trip/${t.location_id}`)}>Open trip list</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </BlockCard>
    </section>
  );
}

const TYPE_LABEL: Record<MoveRow['type'], string> = { away: 'Away', lent: 'Lent', transit: 'In transit', checkout: 'Checked out' };

/** Everything that is not where it belongs, overdue first. */
export function DashboardOnTheMoveBlock({ rows, total, canWrite }: { rows: MoveRow[]; total: number; canWrite: boolean }) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { shown, toggle } = useShowAll(rows, 5);
  const [returning, setReturning] = useState<Extract<MoveRow, { type: 'checkout' }> | null>(null);

  async function run(fn: () => Promise<unknown>, done: string) {
    try {
      await fn();
      showToast({ message: done });
    } catch (err) {
      showToast({ message: getErrorMessage(err, 'Failed'), variant: 'error' });
    }
  }

  function lines(row: MoveRow): { href: string; title: React.ReactNode; detail: string; location: string } {
    switch (row.type) {
      case 'away':
        return {
          href: `/bin/${row.bin_id}`,
          title: <BinTitle bin={{ short_code: row.bin_code, name: row.bin_name }} hideStatus />,
          detail: `From ${row.home_location_name}, now in ${row.area_name ? `${row.area_name}, ` : ''}${row.location_name}${row.back_by ? `, back by ${formatDate(row.back_by)}` : ''}`,
          location: row.location_name,
        };
      case 'lent':
        return {
          href: `/bin/${row.bin_id}`,
          title: <BinTitle bin={{ short_code: row.bin_code, name: row.bin_name }} hideStatus />,
          detail: `Lent to ${row.checked_out_to}${row.checked_out_at ? ` since ${formatDate(row.checked_out_at)}` : ''}${row.back_by ? `, back by ${formatDate(row.back_by)}` : ''}`,
          location: row.location_name,
        };
      case 'transit':
        return {
          href: `/bin/${row.bin_id}`,
          title: <span className="font-medium">{row.item_name}</span>,
          detail: `From ${row.location_name} (${row.bin_code}) to ${row.to_location_name}`,
          location: row.location_name,
        };
      case 'checkout':
        return {
          href: `/bin/${row.origin_bin_id}`,
          title: <span className="font-medium">{row.item_name}</span>,
          detail: `Checked out of ${row.origin_bin_code} by ${row.checked_out_by_name || 'someone'} on ${formatDate(row.checked_out_at)}`,
          location: row.location_name,
        };
    }
  }

  return (
    <section aria-labelledby="dash-move" className="flex flex-col gap-2 min-w-0" data-testid="block-on-the-move">
      <SectionHeader id="dash-move" icon={ArrowRightLeft} title={total > 0 ? `On the move (${total})` : 'On the move'} />
      <BlockCard>
        {rows.length === 0 ? (
          <EmptyLine>Nothing on the move</EmptyLine>
        ) : (
          <ul className="flex flex-col">
            {shown.map((row) => {
              const l = lines(row);
              return (
                <li key={row.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-2.5 py-2 min-h-[52px]" data-testid="move-row" data-type={row.type}>
                  <button type="button" onClick={() => navigate(l.href)} className="flex-1 min-w-[180px] text-left flex flex-col items-start gap-1 rounded-[var(--radius-sm)] focus-visible:ring-2 focus-visible:ring-[var(--accent)] outline-none">
                    <span className="max-w-full text-[13.5px] text-[var(--text-primary)] truncate">{l.title}</span>
                    <span className="max-w-full text-[12px] text-[var(--text-tertiary)]">{l.detail}</span>
                    <span className="flex flex-wrap gap-1.5">
                      <Chip tone={row.type === 'transit' ? 'info' : 'warning'}>{TYPE_LABEL[row.type]}</Chip>
                      {row.overdue && <Chip tone="danger">Overdue</Chip>}
                      <LocationChip name={l.location} />
                    </span>
                  </button>
                  {canWrite && row.type === 'away' && (
                    <Button size="sm" variant="outline" onClick={() => void run(() => returnBinHome(row.bin_id), `${row.bin_code} is back home`)}>Return home</Button>
                  )}
                  {canWrite && row.type === 'lent' && (
                    <Button size="sm" variant="outline" onClick={() => void run(() => returnLentBin(row.bin_id), `${row.bin_code} is back`)}>Returned</Button>
                  )}
                  {canWrite && row.type === 'checkout' && (
                    <Button size="sm" variant="outline" onClick={() => setReturning(row)}>Return</Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {toggle}
      </BlockCard>
      {returning && (
        <ReturnItemDialog
          open
          onOpenChange={(o) => { if (!o) setReturning(null); }}
          itemName={returning.item_name}
          binId={returning.origin_bin_id}
          itemId={returning.item_id}
          originBinName={returning.checkout.origin_bin_name}
        />
      )}
    </section>
  );
}
