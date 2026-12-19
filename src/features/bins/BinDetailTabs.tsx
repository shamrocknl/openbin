import { useCallback, useEffect, useId, useState } from 'react';
import { OptionGroup, type OptionGroupOption } from '@/components/ui/option-group';
import type { useDictation } from '@/lib/useDictation';
import type { Bin, CustomField, ItemCheckout, Photo } from '@/types';
import { BinDetailContentsTab } from './BinDetailContentsTab';
import { BinDetailFilesTab } from './BinDetailFilesTab';
import { BinDetailHistoryTab } from './BinDetailHistoryTab';
import { BinDetailInformationTab } from './BinDetailInformationTab';
import { BinDetailNotesTab } from './BinDetailNotesTab';
import type { useAutoSaveBin } from './useAutoSaveBin';
import type { useQuickAdd } from './useQuickAdd';

export type BinDetailTab = 'contents' | 'notes' | 'files' | 'information' | 'history';

const TAB_OPTIONS: OptionGroupOption<BinDetailTab>[] = [
  { key: 'contents', label: 'Contents' },
  { key: 'notes', label: 'Notes' },
  { key: 'files', label: 'Files' },
  { key: 'information', label: 'Info' },
  { key: 'history', label: 'History' },
];

interface BinDetailTabsProps {
  bin: Bin;
  autoSave: ReturnType<typeof useAutoSaveBin>;
  canEdit: boolean;
  quickAdd: ReturnType<typeof useQuickAdd>;
  dictation: ReturnType<typeof useDictation>;
  canTranscribe: boolean;
  aiEnabled: boolean;
  aiGated?: boolean;
  onUpgrade?: () => void;
  onAddFromPhotos?: (files: File[]) => void;
  isAnalyzing?: boolean;
  customFields: CustomField[];
  photos: Photo[];
  checkouts?: ItemCheckout[];
}

export function BinDetailTabs({
  bin,
  autoSave,
  canEdit,
  quickAdd,
  dictation,
  canTranscribe,
  aiEnabled,
  aiGated,
  onUpgrade,
  onAddFromPhotos,
  isAnalyzing,
  customFields,
  photos,
  checkouts,
}: BinDetailTabsProps) {
  const [tab, setTab] = useState<BinDetailTab>('contents');
  const tabsId = useId();

  const handleChange = useCallback((next: BinDetailTab) => {
    setTab(next);
  }, []);

  // A bin always opens on Contents, also when moving from one bin to another.
  useEffect(() => {
    setTab('contents');
  }, [bin.id]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT'
      )
        return;
      if (target.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!/^[1-9]$/.test(e.key)) return;
      const idx = Number(e.key);
      if (idx < 1 || idx > TAB_OPTIONS.length) return;
      e.preventDefault();
      handleChange(TAB_OPTIONS[idx - 1].key);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleChange]);

  return (
    <div>
      <div data-tour="bin-tabs">
        <OptionGroup
          options={TAB_OPTIONS}
          value={tab}
          onChange={handleChange}
          size="lg"
          variant="tabs"
          aria-label="Bin sections"
          idPrefix={tabsId}
        />
      </div>
      <div
        key={tab}
        role="tabpanel"
        id={`${tabsId}-panel-${tab}`}
        aria-labelledby={`${tabsId}-tab-${tab}`}
        className="pt-4 motion-safe:animate-fade-in"
      >
        {tab === 'contents' && (
          <BinDetailContentsTab
            bin={bin}
            autoSave={autoSave}
            canEdit={canEdit}
            quickAdd={quickAdd}
            dictation={dictation}
            canTranscribe={canTranscribe}
            aiEnabled={aiEnabled}
            aiGated={aiGated}
            onUpgrade={onUpgrade}
            onAddFromPhotos={onAddFromPhotos}
            isAnalyzing={isAnalyzing}
            customFields={customFields}
            checkouts={checkouts}
          />
        )}
        {tab === 'notes' && <BinDetailNotesTab bin={bin} autoSave={autoSave} canEdit={canEdit} />}
        {tab === 'files' && (
          <BinDetailFilesTab binId={bin.id} photos={photos} canEdit={canEdit} />
        )}
        {tab === 'information' && <BinDetailInformationTab bin={bin} />}
        {tab === 'history' && <BinDetailHistoryTab binId={bin.id} />}
      </div>
    </div>
  );
}
