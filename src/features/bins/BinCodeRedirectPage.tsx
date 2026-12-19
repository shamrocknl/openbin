import { PackageOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { useTerminology } from '@/lib/terminology';
import { lookupBinByCodeSafe } from './useBins';

type Result = { status: 'loading' } | { status: 'found'; id: string } | { status: 'not_found' | 'deleted' | 'forbidden' | 'error' };

/**
 * Landing page for printed QR labels (<base>/b/<short code>). Signed-out users
 * are sent to login first by AuthGuard and come back here. The lookup only finds
 * bins the user can see, so access rules match the normal bin page.
 */
export function BinCodeRedirectPage() {
  const { code = '' } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const t = useTerminology();
  const [result, setResult] = useState<Result>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setResult({ status: 'loading' });
    lookupBinByCodeSafe(code)
      .then((r) => {
        if (cancelled) return;
        setResult(r.status === 'found' && r.bin ? { status: 'found', id: r.bin.id } : { status: r.status === 'found' ? 'not_found' : r.status });
      })
      .catch(() => {
        if (!cancelled) setResult({ status: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  if (result.status === 'found') {
    return <Navigate to={`/bin/${result.id}`} replace />;
  }

  if (result.status === 'loading') {
    return (
      <div className="flex min-h-[40dvh] items-center justify-center">
        <div className="h-8 w-8 rounded-full border-2 border-[var(--bg-active)] border-t-[var(--accent)] animate-spin" />
      </div>
    );
  }

  const subtitle =
    result.status === 'forbidden'
      ? `You don't have access to this ${t.bin}.`
      : result.status === 'deleted'
        ? `This ${t.bin} was deleted.`
        : result.status === 'error'
          ? 'Something went wrong. Try again.'
          : `It may have been deleted or belong to another account.`;

  return (
    <EmptyState icon={PackageOpen} title={`${t.Bin} not found`} subtitle={subtitle}>
      <Button variant="outline" onClick={() => navigate('/bins')}>
        Back to {t.bins}
      </Button>
    </EmptyState>
  );
}
