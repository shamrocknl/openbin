import { LentBinsList } from '@/features/bins/LentBinsList';
import { useLentBins } from '@/features/bins/useLentBins';

export function DashboardLentBins({ locationId, canWrite }: { locationId: string; canWrite: boolean }) {
  const { lent } = useLentBins(locationId);
  return <LentBinsList lent={lent} canWrite={canWrite} heading="Lent out" />;
}
