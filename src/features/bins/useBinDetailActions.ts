import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '@/components/ui/toast';
import { useAiSettings } from '@/features/ai/useAiSettings';
import { useAiStream } from '@/features/ai/useAiStream';
import { useLocationList } from '@/features/locations/useLocations';
import { compressImage } from '@/features/photos/compressImage';
import { addPhoto, notifyPhotosChanged, usePhotos } from '@/features/photos/usePhotos';
import { pinBin, unpinBin } from '@/features/pins/usePins';
import { useAiEnabled } from '@/lib/aiToggle';
import { isRecordingSupported } from '@/lib/audioRecorder';
import { useAuth } from '@/lib/auth';
import { useTerminology } from '@/lib/terminology';
import { useDictation } from '@/lib/useDictation';
import { usePermissions } from '@/lib/usePermissions';
import type { AiSuggestions, Bin } from '@/types';
import type { MoveChoice } from './MoveFields';
import { addBin, addItemsToBin, deleteBin, moveBin, restoreBin, returnBinHome, updateBin } from './useBins';
import { useQuickAdd } from './useQuickAdd';

export function useBinDetailActions(bin: Bin | null | undefined, id: string | undefined) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { activeLocationId } = useAuth();
  const { isAdmin, canWrite, canChangeVisibility, canDeleteBin, canPin } = usePermissions();
  const { aiEnabled, aiGated } = useAiEnabled();
  const t = useTerminology();

  const { locations } = useLocationList();
  const allLocations = locations;

  const { photos } = usePhotos(id);
  const { settings: aiSettings } = useAiSettings();
  const [uploadingForAi, setUploadingForAi] = useState(false);
  const analyze = useAiStream<AiSuggestions>('/api/ai/analyze/stream', "Couldn't analyze the photo — try again");
  const reanalyze = useAiStream<AiSuggestions>('/api/ai/reanalyze/stream', "Couldn't reanalyze the photo — try again");
  const suggestions = analyze.result ?? reanalyze.result;
  const isAnalyzing = analyze.isStreaming || reanalyze.isStreaming || uploadingForAi;
  const aiError = analyze.error ?? reanalyze.error;
  const [addMode, setAddMode] = useState(false);
  const clearSuggestions = useCallback(() => { analyze.clear(); reanalyze.clear(); setAddMode(false); }, [analyze.clear, reanalyze.clear]);
  const [lastSuggestions, setLastSuggestions] = useState<AiSuggestions | null>(null);

  const [moveOpen, setMoveOpen] = useState(false);
  const [aiSetupOpen, setAiSetupOpen] = useState(false);
  const [changeCodeOpen, setChangeCodeOpen] = useState(false);

  const quickAdd = useQuickAdd({
    binId: id,
    binName: bin?.name ?? '',
    existingItems: bin?.items.map((i) => i.name) ?? [],
    activeLocationId: activeLocationId ?? undefined,
    aiConfigured: aiEnabled && !!aiSettings,
    onNavigateAiSetup: () => setAiSetupOpen(true),
  });

  const dictation = useDictation({
    binId: id,
    binName: bin?.name ?? '',
    existingItems: bin?.items.map((i) => i.name) ?? [],
    locationId: activeLocationId ?? undefined,
  });

  const canTranscribe = aiEnabled && !!aiSettings && aiSettings.provider !== 'anthropic' && isRecordingSupported();

  async function handleDelete() {
    if (!id || !bin) return;
    try {
      const snapshot: Bin = { ...bin };
      await deleteBin(id);
      navigate('/bins');
      showToast({
        message: `Deleted "${snapshot.name}"`,
        duration: 8000,
        action: {
          label: 'Undo',
          onClick: () => restoreBin(snapshot),
        },
      });
    } catch {
      showToast({ message: 'Failed to delete' });
    }
  }

  async function handleMove(choice: MoveChoice) {
    if (!id || !bin) return;
    try {
      const originalLocationId = bin.location_id;
      const originalAreaId = bin.area_id;
      const wasAway = !!bin.home_location_id;
      const targetLoc = locations.find((l) => l.id === choice.locationId);
      const sameLocation = choice.mode !== 'home' && choice.locationId === originalLocationId;
      await moveBin(id, choice);
      setMoveOpen(false);
      // Returning home or changing the area stays on the bin; a move to another location leaves it.
      if (choice.mode !== 'home' && !sameLocation) navigate('/bins');
      showToast({
        message: choice.mode === 'home'
          ? `Back home in ${bin.home_location_name ?? t.location}`
          : sameLocation
            ? `Moved to another ${t.area}${choice.mode === 'temporary' ? ' for a while' : ''}`
            : `Moved to ${targetLoc?.name ?? t.location}${choice.mode === 'temporary' ? ' for a while' : ''}`,
        action: choice.mode === 'home' ? undefined : {
          label: 'Undo',
          onClick: async () => {
            if (choice.mode === 'temporary' && !wasAway) await returnBinHome(id);
            else await moveBin(id, { mode: 'permanent', locationId: originalLocationId, areaId: originalAreaId });
          },
        },
      });
    } catch {
      showToast({ message: 'Failed to move' });
    }
  }

  function handleAnalyzeClick() {
    if (!aiSettings) {
      setAiSetupOpen(true);
      return;
    }
    if (photos.length > 0) {
      const photoIds = photos.map((p) => p.id);
      const context = lastSuggestions ?? (bin && (bin.name || bin.items.length > 0)
        ? { name: bin.name, items: bin.items.map((i) => ({ name: i.name, quantity: i.quantity })) }
        : null);
      if (context) {
        analyze.clear();
        reanalyze.stream({ photoIds, previousResult: context });
      } else {
        reanalyze.clear();
        analyze.stream({ photoIds });
      }
    }
  }

  /** Take or choose photos, save them on this bin, and let the AI find items to add. Existing items stay. */
  async function handleAddFromPhotos(files: File[]) {
    if (!id || files.length === 0) return;
    if (!aiSettings) {
      setAiSetupOpen(true);
      return;
    }
    setUploadingForAi(true);
    try {
      const photoIds: string[] = [];
      for (const file of files.slice(0, 5)) {
        const compressed = await compressImage(file);
        photoIds.push(await addPhoto(id, new File([compressed], file.name, { type: compressed.type }), { silent: true }));
      }
      notifyPhotosChanged();
      clearSuggestions();
      setAddMode(true);
      analyze.stream({ photoIds });
    } catch {
      showToast({ message: "Couldn't upload the photos — try again", variant: 'error' });
    } finally {
      setUploadingForAi(false);
    }
  }

  async function handleApplySuggestions(changes: Partial<{ name: string; items: { name: string; quantity?: number | null; expiry_date?: string | null }[] }>) {
    if (!id || Object.keys(changes).length === 0) return;
    if (addMode) {
      try {
        const items = (changes.items ?? []).map((i) => ({
          name: i.name,
          quantity: i.quantity ?? null,
          ...(i.expiry_date ? { kind: 'perishable' as const, expiryDate: i.expiry_date } : {}),
        }));
        if (items.length > 0) await addItemsToBin(id, items);
        clearSuggestions();
        showToast({ message: `Added ${items.length} ${items.length === 1 ? 'item' : 'items'}` });
      } catch {
        showToast({ message: 'Failed to add items', variant: 'error' });
      }
      return;
    }
    try {
      await updateBin(id, changes);
      if (suggestions) setLastSuggestions(suggestions);
      clearSuggestions();
      showToast({ message: 'Applied AI suggestions' });
    } catch {
      showToast({ message: 'Failed to apply suggestions' });
    }
  }

  async function handleDuplicate() {
    if (!bin || !activeLocationId) return;
    try {
      const newBin = await addBin({
        name: `${bin.name} (copy)`,
        locationId: activeLocationId,
        items: bin.items.map((i) => i.name),
        notes: bin.notes,
        tags: [...bin.tags],
        areaId: bin.area_id,
        icon: bin.icon,
        color: bin.color,
        cardStyle: bin.card_style,
        visibility: bin.visibility,
        customFields: bin.custom_fields ? { ...bin.custom_fields } : undefined,
      });
      navigate(`/bin/${newBin.id}`);
      showToast({ message: photos.length > 0 ? `Duplicated "${bin.name}" (photos not copied)` : `Duplicated "${bin.name}"` });
    } catch {
      showToast({ message: 'Failed to duplicate' });
    }
  }

  async function handleTogglePin() {
    if (!bin) return;
    try {
      if (bin.is_pinned) {
        await unpinBin(bin.id);
        showToast({ message: 'Unpinned' });
      } else {
        await pinBin(bin.id);
        showToast({ message: 'Pinned' });
      }
    } catch {
      showToast({ message: 'Failed to update pin' });
    }
  }

  const canEdit = bin ? canWrite : false;
  const canDelete = bin ? canDeleteBin(bin.created_by) : false;
  const showAiButton = canWrite && (aiEnabled || aiGated) && photos.length > 0;
  const isReanalysis = !!(lastSuggestions || (bin && (bin.name || bin.items.length > 0)));

  return {
    // Actions
    handleDelete,
    handleMove,
    handleAnalyzeClick,
    handleAddFromPhotos,
    addMode,
    handleApplySuggestions,
    handleDuplicate,
    handleTogglePin,
    // AI state
    suggestions,
    isAnalyzing,
    aiError,
    clearSuggestions,
    isReanalysis,
    lastSuggestions,
    // Data
    photos,
    allLocations,
    quickAdd,
    dictation,
    canTranscribe,
    // Flags
    canEdit,
    canDelete,
    canPin,
    canChangeVisibility,
    showAiButton,
    aiEnabled,
    aiConfigured: aiEnabled && !!aiSettings,
    aiGated,
    activeLocationId,
    // Dialog state
    moveOpen, setMoveOpen,
    aiSetupOpen, setAiSetupOpen,
    changeCodeOpen, setChangeCodeOpen,
    isAdmin,
  };
}
