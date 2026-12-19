import { Skeleton } from '@/components/ui/skeleton';

const ROWS = ['a', 'b', 'c', 'd'];

function BlockSkeleton({ rows }: { rows: number }) {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-5 w-32" />
      <div className="flat-card rounded-[var(--radius-lg)] p-2 flex flex-col">
        {ROWS.slice(0, rows).map((i) => (
          <div key={i} className="flex items-center gap-3 px-2.5 py-2 min-h-[52px]">
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {['x', 'y', 'z'].map((i) => <Skeleton key={i} className="h-[92px] rounded-[var(--radius-md)]" />)}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2"><BlockSkeleton rows={3} /><BlockSkeleton rows={2} /></div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3"><BlockSkeleton rows={2} /><BlockSkeleton rows={2} /><BlockSkeleton rows={2} /></div>
    </div>
  );
}
