import { PackageOpen, PackageX } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { LabelThreshold } from '@/components/ui/ai-progress-bar';
import { AiProgressBar } from '@/components/ui/ai-progress-bar';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { useToast } from '@/components/ui/toast';
import { AiSetupDialog } from '@/features/ai/AiSetupDialog';
import { useCheckouts } from '@/features/checkouts/useCheckouts';
import { TourLauncher } from '@/features/tour/TourLauncher';
import { binLabel } from '@/lib/binLabel';
import { resolveBinIcon } from '@/lib/iconMap';
import { useTerminology } from '@/lib/terminology';
import { usePermissions } from '@/lib/usePermissions';
import { usePlan } from '@/lib/usePlan';
import { AwayPill } from './AwayPill';
import { BinAppearanceDialog } from './BinAppearanceDialog';
import { BinDetailContent } from './BinDetailContent';
import { BinDetailSkeleton } from './BinDetailSkeleton';
import { BinDetailToolbar } from './BinDetailToolbar';
import { LentBanner, ReminderCard } from './BinStatusBanners';
import { ChangeCodeDialog } from './ChangeCodeDialog';
import { generateBinName } from './generateBinName';
import { LendBinDialog } from './LendBinDialog';
import { lendBin, returnLentBin } from './lendAndReminder';
import { MoveBinDialog } from './MoveBinDialog';
import { ShareBinDialog } from './ShareBinDialog';
import { useAutoSaveBin } from './useAutoSaveBin';
import { useBinDetailActions } from './useBinDetailActions';
import type { BinFilters, SortOption } from './useBins';
import { useAllTags, useBin, useBinList } from './useBins';
import { useCustomFields } from './useCustomFields';

const UpgradeDialog = __EE__
  ? lazy(() => import('@/ee/UpgradeDialog').then(m => ({ default: m.UpgradeDialog })))
  : (() => null) as React.FC<Record<string, unknown>>;

interface BinDetailLocationState {
  backPath?: string;
  backLabel?: string;
  searchQuery?: string;
  sort?: SortOption;
  filters?: BinFilters;
}

export function BinDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { bin, isLoading } = useBin(id);
  const { checkouts } = useCheckouts(id);
  const allTags = useAllTags();
  const t = useTerminology();
  const backState = location.state as BinDetailLocationState | null;
  const actions = useBinDetailActions(bin, id);
  const autoSave = useAutoSaveBin(bin ?? null);
  const { fields: customFieldDefs } = useCustomFields(bin?.location_id);
  const { isLocked } = usePlan();
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [generatingName, setGeneratingName] = useState(false);
  const [lendOpen, setLendOpen] = useState(false);
  const { showToast } = useToast();
  const { canWrite } = usePermissions();
  const showShareButton = actions.isAdmin && !isLocked;

  // Fetch the bin list matching the sort/search/filters the user had active
  const hasBinListContext = !!backState?.backPath;
  const { bins: binList, isLoading: binListLoading } = useBinList(
    backState?.searchQuery,
    backState?.sort,
    backState?.filters,
    !hasBinListContext,
  );

  // Derive prev/next bin IDs
  const currentIndex = hasBinListContext && !binListLoading ? binList.findIndex((b) => b.id === id) : -1;
  const prevBinId = currentIndex > 0 ? binList[currentIndex - 1].id : null;
  const nextBinId = currentIndex >= 0 && currentIndex < binList.length - 1 ? binList[currentIndex + 1].id : null;

  // Keyboard shortcuts — prev/next only (no edit mode shortcuts)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.key === 'j' || e.key === 'ArrowLeft') && prevBinId) {
        e.preventDefault();
        navigate(`/bin/${prevBinId}`, { state: { ...backState } });
      }
      if ((e.key === 'k' || e.key === 'ArrowRight') && nextBinId) {
        e.preventDefault();
        navigate(`/bin/${nextBinId}`, { state: { ...backState } });
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [prevBinId, nextBinId, navigate, backState]);

  // Browser tab: the code first, then the optional name
  const tabCode = bin?.short_code;
  const tabName = bin?.name;
  useEffect(() => {
    if (!tabCode) return;
    const previous = document.title;
    document.title = binLabel({ short_code: tabCode, name: tabName ?? '' });
    return () => {
      document.title = previous;
    };
  }, [tabCode, tabName]);

  if (isLoading && bin === undefined) {
    return <BinDetailSkeleton />;
  }

  if (!bin) {
    return (
      <EmptyState icon={PackageOpen} title={`${t.Bin} not found`} subtitle="It may have been deleted or moved to another location.">
        <Button variant="outline" onClick={() => navigate('/bins')}>
          Back to {t.bins}
        </Button>
      </EmptyState>
    );
  }

  const HeaderIcon = resolveBinIcon(bin);
  const isInactive = bin.status === 'inactive';

  async function handleGenerateName() {
    if (!bin || bin.items.length === 0) return;
    setGeneratingName(true);
    try {
      const { name, source } = await generateBinName(bin, actions.aiConfigured);
      if (name && name !== bin.name) {
        autoSave.saveName(name);
        showToast({ message: source === 'ai' ? 'Display name generated' : 'Display name set from items' });
      }
    } finally {
      setGeneratingName(false);
    }
  }

  function handleLend() {
    if (!bin) return;
    if (bin.checked_out_to) {
      returnLentBin(bin.id).catch(() => showToast({ message: 'Failed to return', variant: 'error' }));
    } else {
      setLendOpen(true);
    }
  }

  function handleToggleStatus() {
    if (!bin) return;
    if (!isInactive && bin.items.length > 0) {
      showToast({ message: 'Remove all items before marking this bin inactive', variant: 'error' });
      return;
    }
    autoSave.saveStatus(isInactive ? 'active' : 'inactive');
  }

  function handleClose() {
    if (backState?.backPath && backState.backPath.startsWith('/')) navigate(backState.backPath);
    else if (window.history.length > 1) navigate(-1);
    else navigate('/bins');
  }

  const detailLabels: LabelThreshold[] = actions.isReanalysis
    ? [[0, 'Preparing reanalysis...'], [15, 'Comparing changes...'], [45, 'Updating suggestions...'], [75, 'Almost done...']]
    : [[0, 'Uploading photos...'], [15, 'Identifying items...'], [45, 'Generating details...'], [75, 'Almost done...']];

  return (
    <div className="page-content max-w-5xl">
      <div className="flex items-center gap-1">
        <div className="flex-1 min-w-0">
          <BinDetailToolbar
            bin={bin}
            canEdit={actions.canEdit}
            canPin={actions.canPin}
            canDelete={actions.canDelete}
            binIcon={HeaderIcon}
            showAiButton={actions.showAiButton}
            isAnalyzing={actions.isAnalyzing}
            isReanalysis={actions.isReanalysis}
            analyzePhotoCount={actions.photos.length}
            onClose={handleClose}
            onPrev={prevBinId ? () => navigate(`/bin/${prevBinId}`, { state: { ...backState } }) : null}
            onNext={nextBinId ? () => navigate(`/bin/${nextBinId}`, { state: { ...backState } }) : null}
            hasBinListContext={hasBinListContext}
            onAnalyze={actions.aiGated ? () => setUpgradeOpen(true) : actions.handleAnalyzeClick}
            onTogglePin={actions.handleTogglePin}
            onCustomize={() => setAppearanceOpen(true)}
            onPrint={() => navigate(`/print?ids=${id}`)}
            onDuplicate={actions.handleDuplicate}
            onMove={() => actions.setMoveOpen(true)}
            onLend={canWrite ? handleLend : undefined}
            onDelete={actions.handleDelete}
            onShare={() => setShareOpen(true)}
            showShareButton={showShareButton}
            onSaveName={autoSave.saveName}
            nameSaved={autoSave.savedFields.has('name')}
            onGenerateName={handleGenerateName}
            isGeneratingName={generatingName}
            onToggleStatus={canWrite ? handleToggleStatus : undefined}
          />
        </div>
        <TourLauncher tourId="bin-anatomy" />
      </div>

      {bin.home_location_id && (
        <div className="mt-2 flex items-center gap-3 rounded-[var(--radius-lg)] bg-[var(--bg-input)] px-3.5 py-2.5" aria-live="polite">
          <AwayPill bin={bin} />
          <p className="flex-1 min-w-0 text-[13px] text-[var(--text-secondary)]">
            {`Belongs in ${bin.home_location_name || 'its home location'}${bin.home_area_name ? ` (${bin.home_area_name})` : ''}.`}
          </p>
          {canWrite && (
            <Button size="sm" onClick={() => actions.handleMove({ mode: 'home', locationId: null, areaId: null, backBy: '' })}>
              Return home
            </Button>
          )}
        </div>
      )}

      <LentBanner bin={bin} canWrite={canWrite} />
      <ReminderCard bin={bin} canWrite={canWrite} />

      {isInactive && (
        <div className="mt-2 flex items-center gap-3 rounded-[var(--radius-lg)] bg-[var(--bg-input)] px-3.5 py-2.5" aria-live="polite">
          <PackageX className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" />
          <p className="flex-1 min-w-0 text-[13px] text-[var(--text-secondary)]">
            {`This ${t.bin} is inactive (not in use). It's hidden from your ${t.bin} list until you activate it.`}
          </p>
          {canWrite && (
            <Button size="sm" onClick={handleToggleStatus} disabled={autoSave.savingFields.has('status')}>
              Activate
            </Button>
          )}
        </div>
      )}

      {actions.isAnalyzing && (
        <AiProgressBar
          compact
          active
          labels={detailLabels}
          className="mt-2 mb-1"
        />
      )}

      <BinDetailContent
        bin={bin}
        autoSave={autoSave}
        canEdit={actions.canEdit}
        canChangeVisibility={actions.canChangeVisibility(bin.created_by)}
        canChangeCode={actions.isAdmin}
        onChangeCode={() => actions.setChangeCodeOpen(true)}
        quickAdd={actions.quickAdd}
        allTags={allTags}
        aiEnabled={actions.aiEnabled}
        aiGated={actions.aiGated}
        onUpgrade={() => setUpgradeOpen(true)}
        aiError={actions.aiError}
        suggestions={actions.suggestions}
        previousResult={actions.lastSuggestions}
        customFields={customFieldDefs}
        photos={actions.photos}
        activeLocationId={actions.activeLocationId ?? undefined}
        dictation={actions.dictation}
        canTranscribe={actions.canTranscribe}
        checkouts={checkouts}
        suggestionMode={actions.addMode ? 'add' : 'replace'}
        onAddFromPhotos={actions.handleAddFromPhotos}
        isAnalyzing={actions.isAnalyzing}
        onApplySuggestions={actions.handleApplySuggestions}
        onClearSuggestions={actions.clearSuggestions}
      />

      <MoveBinDialog
        open={actions.moveOpen}
        onOpenChange={actions.setMoveOpen}
        binName={bin.name}
        locations={actions.allLocations}
        currentLocationId={bin.location_id}
        homeName={bin.home_location_id ? bin.home_location_name : null}
        onConfirm={actions.handleMove}
      />

      <LendBinDialog open={lendOpen} onOpenChange={setLendOpen} binName={bin.name} onConfirm={(to, backBy) => lendBin(bin.id, to, backBy)} />

      <AiSetupDialog open={actions.aiSetupOpen} onOpenChange={actions.setAiSetupOpen} />

      {__EE__ && (
        <Suspense fallback={null}>
          <UpgradeDialog
            open={upgradeOpen}
            onOpenChange={setUpgradeOpen}
            feature="AI Features"
            description="AI-powered analysis and suggestions are available on the Pro plan."
          />
        </Suspense>
      )}

      <ChangeCodeDialog
        open={actions.changeCodeOpen}
        onOpenChange={actions.setChangeCodeOpen}
        currentBin={{ id: bin.id, short_code: bin.short_code, name: bin.name }}
      />

      <BinAppearanceDialog
        open={appearanceOpen}
        onOpenChange={setAppearanceOpen}
        bin={bin}
        autoSave={autoSave}
        photos={actions.photos}
      />

      {showShareButton && (
        <ShareBinDialog
          binId={bin.id}
          open={shareOpen}
          onOpenChange={setShareOpen}
        />
      )}
    </div>
  );
}
