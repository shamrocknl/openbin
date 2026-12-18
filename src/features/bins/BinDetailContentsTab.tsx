import { Camera, Image as ImageIcon, Loader2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { useDictation } from '@/lib/useDictation';
import type { Bin, CustomField, ItemCheckout } from '@/types';
import { CustomFieldsEditCard } from './CustomFieldsEditCard';
import { CustomFieldsViewCard } from './CustomFieldsViewCard';
import { ItemList } from './ItemList';
import { QuickAddWidget } from './QuickAddWidget';
import type { useAutoSaveBin } from './useAutoSaveBin';
import type { useQuickAdd } from './useQuickAdd';

const SUBGROUP_DIVIDER = 'mt-6';

interface BinDetailContentsTabProps {
  bin: Bin;
  autoSave: ReturnType<typeof useAutoSaveBin>;
  canEdit: boolean;
  quickAdd: ReturnType<typeof useQuickAdd>;
  dictation: ReturnType<typeof useDictation>;
  canTranscribe: boolean;
  aiEnabled: boolean;
  aiGated?: boolean;
  onUpgrade?: () => void;
  customFields: CustomField[];
  checkouts?: ItemCheckout[];
  onAddFromPhotos?: (files: File[]) => void;
  isAnalyzing?: boolean;
}

export function BinDetailContentsTab({
  bin,
  autoSave,
  canEdit,
  quickAdd,
  dictation,
  canTranscribe,
  aiEnabled,
  aiGated,
  onUpgrade,
  customFields,
  checkouts,
  onAddFromPhotos,
  isAnalyzing,
}: BinDetailContentsTabProps) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);
  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length > 0) onAddFromPhotos?.(files);
  }
  const [localCustomFields, setLocalCustomFields] = useState(bin.custom_fields || {});
  const prevCustomFields = useRef(bin.custom_fields);

  if (bin.custom_fields !== prevCustomFields.current) {
    prevCustomFields.current = bin.custom_fields;
    setLocalCustomFields(bin.custom_fields || {});
  }

  const showCustomFields = canEdit
    ? customFields.length > 0
    : customFields.some((f) => bin.custom_fields[f.id]?.trim());

  return (
    <div>
      <ItemList
        items={bin.items}
        binId={bin.id}
        readOnly={!canEdit}
        hideHeader
        checkouts={checkouts}
        footerSlot={
          canEdit ? (
            <>
            <QuickAddWidget
              quickAdd={quickAdd}
              aiEnabled={aiEnabled}
              aiGated={aiGated}
              onUpgrade={onUpgrade}
              dictation={dictation}
              canTranscribe={canTranscribe}
              variant="inline"
              isEmptyList={bin.items.length === 0}
            />
            {onAddFromPhotos && aiEnabled && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-[13px] text-[var(--text-tertiary)]">Add items from photos with AI</span>
                <Button type="button" variant="secondary" size="sm" disabled={isAnalyzing} onClick={() => cameraRef.current?.click()}>
                  {isAnalyzing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Camera className="h-4 w-4" aria-hidden="true" />}
                  Take photo
                </Button>
                <Button type="button" variant="secondary" size="sm" disabled={isAnalyzing} onClick={() => libraryRef.current?.click()}>
                  <ImageIcon className="h-4 w-4" aria-hidden="true" />
                  Choose photos
                </Button>
                <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" data-testid="ai-photo-camera" onChange={pick} />
                <input ref={libraryRef} type="file" accept="image/*" multiple className="hidden" data-testid="ai-photo-library" onChange={pick} />
              </div>
            )}
            </>
          ) : undefined
        }
      />

      {showCustomFields && (
        <div className={SUBGROUP_DIVIDER}>
          {canEdit ? (
            <CustomFieldsEditCard
              fields={customFields}
              values={localCustomFields}
              onChange={(values) => {
                setLocalCustomFields(values);
                autoSave.saveCustomFields(values);
              }}
            />
          ) : (
            <CustomFieldsViewCard fields={customFields} values={bin.custom_fields} />
          )}
        </div>
      )}
    </div>
  );
}
