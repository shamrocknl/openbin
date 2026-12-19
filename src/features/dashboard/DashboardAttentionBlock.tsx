import { AlertTriangle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { BinTitle } from '@/features/bins/BinTitle';
import { returnLentBin } from '@/features/bins/lendAndReminder';
import { moveBin, returnBinHome } from '@/features/bins/useBins';
import { addToShoppingList } from '@/features/shopping-list/useShoppingList';
import { setBringToLocation } from '@/features/stock/crossLocation';
import { markItemUsedUp } from '@/features/stock/itemActions';
import { useAuth } from '@/lib/auth';
import { cn, formatDate, getErrorMessage } from '@/lib/utils';
import { BlockCard, Chip, EmptyLine, LocationChip, SectionHeader, useShowAll } from './DashboardWidgets';
import type { AttentionRow } from './useDashboardSummary';

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

function days(n: number): string {
  return plural(Math.abs(n), 'day');
}

interface RowParts {
  /** Where the row opens. */
  href: string;
  title: React.ReactNode;
  detail: React.ReactNode;
  chips: React.ReactNode;
  actions: React.ReactNode;
}

function binTitle(r: { bin_code: string; bin_name: string }) {
  return <BinTitle bin={{ short_code: r.bin_code, name: r.bin_name }} hideStatus />;
}

function useRowActions() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { setActiveLocationId } = useAuth();

  async function run(label: string, fn: () => Promise<unknown>, done: string) {
    try {
      await fn();
      showToast({ message: done });
    } catch (err) {
      showToast({ message: getErrorMessage(err, `Failed to ${label}`), variant: 'error' });
    }
  }

  return { navigate, run, setActiveLocationId };
}

function useParts(canWrite: boolean) {
  const { navigate, run, setActiveLocationId } = useRowActions();

  return function parts(row: AttentionRow): RowParts {
    switch (row.type) {
      case 'overdue_away':
        return {
          href: `/bin/${row.bin_id}`,
          title: binTitle(row),
          detail: `Away from ${row.home_location_name}, now in ${row.area_name ? `${row.area_name}, ` : ''}${row.location_name}. Back by ${formatDate(row.back_by)}, ${days(row.days_overdue)} overdue`,
          chips: (<><Chip tone="danger">Overdue away</Chip><LocationChip name={row.home_location_name ?? row.location_name} /></>),
          actions: canWrite && (
            <Button size="sm" onClick={() => void run('return home', () => returnBinHome(row.bin_id), `${row.bin_code} is back home`)}>Return home</Button>
          ),
        };
      case 'overdue_lent':
        return {
          href: `/bin/${row.bin_id}`,
          title: binTitle(row),
          detail: `Lent to ${row.checked_out_to}${row.checked_out_at ? ` since ${formatDate(row.checked_out_at)}` : ''}. Back by ${formatDate(row.back_by)}, ${days(row.days_overdue)} overdue`,
          chips: (<><Chip tone="danger">Lent, overdue</Chip><LocationChip name={row.location_name} /></>),
          actions: canWrite && (
            <Button size="sm" onClick={() => void run('mark as returned', () => returnLentBin(row.bin_id), `${row.bin_code} is back`)}>Returned</Button>
          ),
        };
      case 'below_minimum': {
        const spare = row.spare[0];
        const canBring = canWrite && !!spare?.bin_id && !!spare.item_id && !row.planned;
        return {
          href: row.bin_id ? `/bin/${row.bin_id}` : `/search?q=${encodeURIComponent(row.name)}`,
          title: <span className="font-medium">{row.name}</span>,
          detail: (
            <>
              {row.stock} of {row.min_stock} at {row.location_name}
              {spare ? `. ${spare.spare} spare in ${row.spare.map((s) => s.location_name).join(', ')}` : '. Nothing spare elsewhere'}
            </>
          ),
          chips: (
            <>
              <Chip tone="warning">Below minimum</Chip>
              {row.planned && <Chip tone="info">Bring planned</Chip>}
              {row.on_shopping_list && <Chip tone="info">On shopping list</Chip>}
              <LocationChip name={row.location_name} />
            </>
          ),
          actions: (
            <>
              {canBring && (
                <Button size="sm" variant="outline" onClick={() => void run('plan the trip', () => setBringToLocation(spare.bin_id as string, spare.item_id as string, row.location_id), `${row.name} will come along next trip`)}>
                  Bring next trip
                </Button>
              )}
              {canWrite && !row.on_shopping_list && (
                <Button size="sm" onClick={() => void run('add to the list', () => addToShoppingList(row.location_id, row.name, null, row.product_id), `${row.name} added to the shopping list`)}>
                  Buy
                </Button>
              )}
              {row.on_shopping_list && (
                <Button size="sm" variant="outline" onClick={() => { setActiveLocationId(row.location_id); navigate('/shopping-list'); }}>Open list</Button>
              )}
            </>
          ),
        };
      }
      case 'expiring':
        return {
          href: `/bin/${row.bin_id}`,
          title: <span className="font-medium">{row.item_name}{row.quantity > 1 ? ` × ${row.quantity}` : ''}</span>,
          detail: (
            <>
              <BinTitle bin={{ short_code: row.bin_code, name: row.bin_name }} hideStatus className="text-[12px]" />
              {' · '}
              {row.expired ? `expired ${formatDate(row.expiry_date)} (${days(row.days_left)} ago)` : row.days_left === 0 ? `expires today (${formatDate(row.expiry_date)})` : `expires ${formatDate(row.expiry_date)} (in ${days(row.days_left)})`}
            </>
          ),
          chips: (<><Chip tone={row.expired ? 'danger' : 'warning'}>{row.expired ? 'Expired' : 'Expires soon'}</Chip><LocationChip name={row.location_name} /></>),
          actions: (
            <>
              <Button size="sm" variant="outline" onClick={() => navigate(`/bin/${row.bin_id}`)}>Open bin</Button>
              {canWrite && (
                <Button size="sm" onClick={() => void run('mark as used up', () => markItemUsedUp(row.bin_id, row.item_id), `${row.item_name} marked as used up`)}>Used up</Button>
              )}
            </>
          ),
        };
      case 'reminder':
        return {
          href: `/bin/${row.bin_id}`,
          title: <span className="font-medium">{row.message}</span>,
          detail: (
            <>
              {binTitle(row)} → {row.target_area_name ? `${row.target_area_name}, ` : ''}{row.target_location_name}
            </>
          ),
          chips: (<><Chip tone="info">Reminder due</Chip><LocationChip name={row.location_name} /></>),
          actions: canWrite && (
            <Button
              size="sm"
              onClick={() => void run('move', () => moveBin(row.bin_id, { mode: 'temporary', locationId: row.target_location_id, areaId: row.target_area_id }), `${row.bin_code} moved to ${row.target_area_name || row.target_location_name}`)}
            >
              Move
            </Button>
          ),
        };
    }
  };
}

/** Everything that needs doing: overdue first, then below minimum, expiring, reminders. */
export function DashboardAttentionBlock({ rows, total, canWrite }: { rows: AttentionRow[]; total: number; canWrite: boolean }) {
  const navigate = useNavigate();
  const parts = useParts(canWrite);
  const { shown, toggle } = useShowAll(rows, 5);

  return (
    <section aria-labelledby="dash-attention" className="flex flex-col gap-2 min-w-0" data-testid="block-attention">
      <SectionHeader id="dash-attention" icon={AlertTriangle} title={total > 0 ? `Needs attention (${total})` : 'Needs attention'} />
      <BlockCard>
        {rows.length === 0 ? (
          <EmptyLine>Nothing needs attention</EmptyLine>
        ) : (
          <ul className="flex flex-col">
            {shown.map((row) => {
              const p = parts(row);
              return (
                <li key={row.key} className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 px-2.5 py-2 min-h-[52px] rounded-[var(--radius-sm)]')} data-testid="attention-row" data-type={row.type}>
                  <button
                    type="button"
                    onClick={() => navigate(p.href)}
                    className="flex-1 min-w-[200px] text-left flex flex-col items-start gap-1 rounded-[var(--radius-sm)] focus-visible:ring-2 focus-visible:ring-[var(--accent)] outline-none"
                  >
                    <span className="max-w-full text-[13.5px] text-[var(--text-primary)] truncate">{p.title}</span>
                    <span className="max-w-full text-[12px] text-[var(--text-tertiary)]">{p.detail}</span>
                    <span className="flex flex-wrap gap-1.5">{p.chips}</span>
                  </button>
                  <div className="flex flex-wrap gap-1.5 shrink-0">{p.actions}</div>
                </li>
              );
            })}
          </ul>
        )}
        {toggle}
      </BlockCard>
    </section>
  );
}
