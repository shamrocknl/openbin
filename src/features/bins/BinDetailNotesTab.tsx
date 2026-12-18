import { lazy, Suspense, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import type { Bin } from '@/types';
import type { useAutoSaveBin } from './useAutoSaveBin';

const BinNotesEditor = lazy(() => import('./BinNotesEditor').then((m) => ({ default: m.BinNotesEditor })));

interface BinDetailNotesTabProps {
  bin: Bin;
  autoSave: ReturnType<typeof useAutoSaveBin>;
  canEdit: boolean;
}

export function BinDetailNotesTab({ bin, autoSave, canEdit }: BinDetailNotesTabProps) {
  // Keep the editor's value in step with the bin (an AI apply can change notes from outside).
  const [local, setLocal] = useState(bin.notes);
  const prev = useRef(bin.notes);
  if (bin.notes !== prev.current) {
    prev.current = bin.notes;
    setLocal(bin.notes);
  }

  return (
    <div className={cn(autoSave.savedFields.has('notes') && 'animate-save-flash')}>
      <Suspense fallback={<div className="min-h-[50vh] rounded-[var(--radius-sm)] border border-[var(--border-flat)] bg-[var(--bg-input)]" aria-busy="true" />}>
        <BinNotesEditor
          value={local}
          editable={canEdit}
          onChange={(md) => {
            setLocal(md);
            autoSave.saveNotes(md.slice(0, 10000));
          }}
        />
      </Suspense>
    </div>
  );
}
