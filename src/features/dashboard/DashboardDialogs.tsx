import { lazy, Suspense } from 'react';
import { useMountOnOpen } from '@/lib/useMountOnOpen';

const BinCreateDialog = lazy(() =>
  import('@/features/bins/BinCreateDialog').then((m) => ({ default: m.BinCreateDialog })),
);

interface DashboardDialogsProps {
  createOpen: boolean;
  setCreateOpen: (v: boolean) => void;
  createInitialPhotos: File[] | null;
  createInitialGroups: number[] | null;
  onCreateInitialPhotosConsumed: () => void;
  allTags: string[];
}

export function DashboardDialogs({
  createOpen, setCreateOpen,
  createInitialPhotos, createInitialGroups, onCreateInitialPhotosConsumed,
  allTags,
}: DashboardDialogsProps) {
  // Mount the lazy dialog after its first open and keep it mounted so the exit animation can play.
  const createMounted = useMountOnOpen(createOpen);
  if (!createMounted) return null;
  return (
    <Suspense fallback={null}>
      <BinCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        initialPhotos={createInitialPhotos}
        initialGroups={createInitialGroups}
        onInitialPhotosConsumed={onCreateInitialPhotosConsumed}
        allTags={allTags}
      />
    </Suspense>
  );
}
