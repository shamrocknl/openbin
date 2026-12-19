import { Bookmark, MapPin, Package, Plane, Plus, Printer, QrCode, ScanLine, Sparkles } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { SavedViewChips } from '@/components/saved-view-chips';
import { Button } from '@/components/ui/button';
import { Crossfade } from '@/components/ui/crossfade';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { SearchInput } from '@/components/ui/search-input';
import { useToast } from '@/components/ui/toast';
import { Tooltip } from '@/components/ui/tooltip';
import { useBinCreateFromCapture } from '@/features/bins/useBinCreateFromCapture';
import { buildViewSearchParams } from '@/features/bins/useBinSearchParams';
import { useAllTags } from '@/features/bins/useBins';
import { DashboardChecklist } from '@/features/checklist/DashboardChecklist';
import { useScanDialog } from '@/features/qrcode/ScanDialogContext';
import { ScanMoveDialog } from '@/features/qrcode/ScanMoveDialog';
import { TourLauncher } from '@/features/tour/TourLauncher';
import { getCommandInputRef } from '@/features/tour/TourProvider';
import { useAiEnabled } from '@/lib/aiToggle';
import { useAuth } from '@/lib/auth';
import { useDashboardSettings } from '@/lib/dashboardSettings';
import { deleteView, useSavedViews } from '@/lib/savedViews';
import { useTerminology } from '@/lib/terminology';
import { useDebounce } from '@/lib/useDebounce';
import { usePermissions } from '@/lib/usePermissions';
import { usePlan } from '@/lib/usePlan';
import { getErrorMessage } from '@/lib/utils';
import { DashboardAttentionBlock } from './DashboardAttentionBlock';
import { DashboardDialogs } from './DashboardDialogs';
import { LocationPills, LocationTiles, OrganizeBanner } from './DashboardHeaderBlocks';
import { DashboardOnTheMoveBlock, DashboardTripsBlock } from './DashboardMoveBlocks';
import { DashboardSettingsMenu } from './DashboardSettingsMenu';
import { DashboardActivityBlock, DashboardShoppingBlock } from './DashboardShoppingActivity';
import { DashboardSkeleton } from './DashboardSkeleton';
import { SectionHeader } from './DashboardWidgets';
import { type ActivityFilter, useDashboardSummary } from './useDashboardSummary';

const UpgradeDialog = __EE__
  ? lazy(() => import('@/ee/UpgradeDialog').then(m => ({ default: m.UpgradeDialog })))
  : (() => null) as React.FC<Record<string, unknown>>;

export function DashboardPage() {
  const t = useTerminology();
  const navigate = useNavigate();
  const { activeLocationId } = useAuth();
  const { openScanDialog } = useScanDialog();
  const { aiEnabled, aiGated } = useAiEnabled();
  const { isGated, isSelfHosted } = usePlan();
  const aiAvailable = aiEnabled && (isSelfHosted || !isGated('ai'));
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const { showToast } = useToast();
  const { settings: dashSettings, updateSettings: updateDashSettings, resetSettings: resetDashSettings } = useDashboardSettings();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const { views: savedViews } = useSavedViews();
  const { createOpen, setCreateOpen, createInitialPhotos, createInitialGroups, onCreateInitialPhotosConsumed } =
    useBinCreateFromCapture();

  const { canWrite, canCreateBin } = usePermissions();
  const [scanMoveOpen, setScanMoveOpen] = useState(false);
  const allTags = useAllTags();
  // The dashboard always opens on All locations; the pills and tiles narrow it for this visit only.
  const [scope, setScope] = useState<string | null>(null);
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('moves');
  const { summary, isLoading, error } = useDashboardSummary(scope, dashSettings.expiryDays, activityFilter);
  const totalBins = summary ? summary.locations.reduce((sum, l) => sum + l.bins, 0) : 0;

  useEffect(() => {
    if (debouncedSearch.trim()) {
      navigate(`/bins?q=${encodeURIComponent(debouncedSearch.trim())}`);
    }
  }, [debouncedSearch, navigate]);

  if (!activeLocationId) {
    return (
      <div className="page-content-wide">
        <PageHeader title="Dashboard" />
        <EmptyState
          icon={MapPin}
          title={`No ${t.location} selected`}
          subtitle={`Create or join a ${t.location} to start organizing ${t.bins}`}
          variant="onboard"
        >
          <Button
            onClick={() => navigate('/locations')}
            className="mt-1"
          >
            <MapPin className="h-4 w-4 mr-2" />
            {`Manage ${t.Locations}`}
          </Button>
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="page-content-wide">
      <PageHeader
        title="Dashboard"
        actions={
          <div className="row">
            <div className="flex items-center gap-1">
              <TourLauncher tourId="highlights" />
              <DashboardSettingsMenu settings={dashSettings} onUpdate={updateDashSettings} onReset={resetDashSettings} />
              <Tooltip content="Scan QR code" side="bottom">
                <Button
                  onClick={() => openScanDialog()}
                  size="icon"
                  variant="ghost"
                  className="hidden lg:inline-flex h-10 w-10 rounded-[var(--radius-sm)]"
                  aria-label="Scan QR code"
                  data-tour="scan-button"
                >
                  <ScanLine className="h-5 w-5" />
                </Button>
              </Tooltip>
              {canWrite && (
                <Tooltip content="Scan to move bins" side="bottom">
                  <Button
                    onClick={() => setScanMoveOpen(true)}
                    size="icon"
                    variant="ghost"
                    className="hidden lg:inline-flex h-10 w-10 rounded-[var(--radius-sm)]"
                    aria-label="Scan to move bins"
                  >
                    <Plane className="h-5 w-5" />
                  </Button>
                </Tooltip>
              )}
              {(aiAvailable || aiGated) && (
                <Tooltip content={`${/Mac|iPhone|iPad/.test(navigator.userAgent) ? '\u2318' : 'Ctrl+'}J`} side="bottom">
                  <Button
                    onClick={() => aiGated ? setUpgradeOpen(true) : getCommandInputRef().current?.open()}
                    variant="ghost"
                    size="sm"
                    className="hidden lg:inline-flex h-10 gap-1.5 rounded-[var(--radius-sm)] bg-[var(--ai-accent)]/10 text-[var(--ai-accent)] hover:bg-[var(--ai-accent)]/15 active:bg-[var(--ai-accent)]/20 ai-shimmer"
                    aria-label="Ask AI"
                    data-tour="ask-ai-button"
                  >
                    <Sparkles className="h-4 w-4" />
                    Ask AI
                  </Button>
                </Tooltip>
              )}
            </div>
            {canCreateBin && (
              <Tooltip content={`New ${t.bin}`} side="bottom">
                <Button
                  onClick={() => setCreateOpen(true)}
                  size="icon"
                  className="h-10 w-10 rounded-[var(--radius-sm)]"
                  aria-label={`New ${t.bin}`}
                  data-tour="new-bin-button"
                >
                  <Plus className="h-5 w-5" />
                </Button>
              </Tooltip>
            )}
          </div>
        }
      />

      {/* Search */}
      <SearchInput
        data-shortcut-search
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={`Search ${t.bins}...`}
        aria-label={`Search ${t.bins}`}
        containerClassName="flex-1"
      />

      <div className="flex flex-col gap-2">
        <p className="text-[13px] text-[var(--text-tertiary)]" data-testid="dashboard-date">{summary?.today ?? new Date().toISOString().slice(0, 10)}</p>
        {summary && <LocationPills tiles={summary.locations} scope={scope} onChange={setScope} />}
      </div>

      <Crossfade isLoading={isLoading && !summary} skeleton={<DashboardSkeleton />}>
        {error && !summary && <p className="text-[13px] text-[var(--color-warning)]">{error}</p>}

        {dashSettings.showChecklist && (
          <DashboardChecklist
            totalBins={totalBins}
            setCreateOpen={setCreateOpen}
            onUpgradeClick={() => setUpgradeOpen(true)}
          />
        )}

        {summary && dashSettings.showNeedsOrganizing && <OrganizeBanner organize={summary.organize} />}

        {dashSettings.showSavedViews && savedViews.length > 0 && (
          <section aria-labelledby="dash-saved-views" className="flex flex-col gap-2 min-w-0">
            <SectionHeader id="dash-saved-views" icon={Bookmark} title="Saved searches" />
            <SavedViewChips
              views={savedViews}
              onApply={(view) => {
                const qs = buildViewSearchParams(view);
                navigate(qs ? `/bins?${qs}` : '/bins');
              }}
              onDelete={(viewId) => {
                deleteView(viewId).catch((err) => {
                  showToast({ message: getErrorMessage(err, 'Failed to delete saved view'), variant: 'error' });
                });
              }}
            />
          </section>
        )}

        {summary && totalBins > 0 && (
          <>
            <LocationTiles tiles={summary.locations} scope={scope} onChange={setScope} />

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start" data-testid="row-attention">
              <DashboardAttentionBlock rows={summary.attention.rows} total={summary.attention.total} canWrite={canWrite} />
              <DashboardShoppingBlock rows={summary.shopping} />
            </div>

            <div className={`grid grid-cols-1 gap-4 lg:items-start ${dashSettings.showActivity ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`} data-testid="row-moves">
              <DashboardTripsBlock trips={summary.trips} />
              <DashboardOnTheMoveBlock rows={summary.on_the_move.rows} total={summary.on_the_move.total} canWrite={canWrite} />
              {dashSettings.showActivity && (
                <DashboardActivityBlock rows={summary.activity.rows} filter={activityFilter} onFilter={setActivityFilter} />
              )}
            </div>
          </>
        )}

        {summary && totalBins === 0 && (
          <div className="flex flex-col items-center justify-center gap-6 py-16">
            <div className="h-20 w-20 rounded-[var(--radius-xl)] bg-[var(--accent)]/10 flex items-center justify-center">
              <Package aria-hidden className="h-10 w-10 text-[var(--accent)] opacity-80" />
            </div>
            <div className="text-center space-y-1.5">
              <h3 className="text-[19px] font-semibold text-[var(--text-secondary)]">
                Get started with {t.Bins}
              </h3>
              <p className="text-[14px] text-[var(--text-tertiary)] max-w-xs mx-auto">
                Create your first {t.bin} and print a QR label — next time, just scan to see what's inside.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              {canCreateBin && (
                <Button onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Create {t.bin}
                </Button>
              )}
              <Button variant="outline" onClick={() => navigate('/print')}>
                <Printer className="h-4 w-4 mr-2" />
                Print labels
              </Button>
              <Button variant="outline" onClick={() => openScanDialog()}>
                <QrCode className="h-4 w-4 mr-2" />
                Scan QR
              </Button>
            </div>
          </div>
        )}
      </Crossfade>

      {scanMoveOpen && <ScanMoveDialog open onOpenChange={setScanMoveOpen} />}
      <DashboardDialogs
        createOpen={createOpen} setCreateOpen={setCreateOpen}
        createInitialPhotos={createInitialPhotos}
        createInitialGroups={createInitialGroups}
        onCreateInitialPhotosConsumed={onCreateInitialPhotosConsumed}
        allTags={allTags}
      />

      {__EE__ && (
        <Suspense fallback={null}>
          <UpgradeDialog
            open={upgradeOpen}
            onOpenChange={setUpgradeOpen}
            feature="AI Features"
            description="AI-powered commands, analysis, and suggestions are available on the Pro plan."
          />
        </Suspense>
      )}
    </div>
  );
}
