import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { createBinType, useBinTypes } from '@/features/stock/useStockLists';
import { resolveIcon } from '@/lib/iconMap';
import { getErrorMessage } from '@/lib/utils';

const NEW_TYPE = '__new__';

interface BinTypePickerProps {
  value: string | null;
  onChange: (typeId: string | null) => void;
}

/** Dropdown over the shared bin types, with "+ New type" at the end. */
export function BinTypePicker({ value, onChange }: BinTypePickerProps) {
  const { binTypes } = useBinTypes();
  const { showToast } = useToast();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');

  const options = [
    { value: '' as string, label: <span className="text-[var(--text-tertiary)]">No type</span> },
    ...binTypes.map((t) => {
      const Icon = resolveIcon(t.icon);
      return {
        value: t.id as string,
        label: (
          <span className="inline-flex items-center gap-2">
            <Icon className="h-4 w-4 text-[var(--text-tertiary)]" />
            {t.name}
          </span>
        ),
      };
    }),
    { value: NEW_TYPE, label: <span className="text-[var(--accent)]">+ New type</span> },
  ];

  async function create() {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      const type = await createBinType({ name: trimmed });
      setCreating(false);
      setName('');
      onChange(type.id);
    } catch (err) {
      showToast({ message: getErrorMessage(err, 'Failed to create type'), variant: 'error' });
    }
  }

  return (
    <>
      <Select
        ariaLabel="Bin type"
        value={value ?? ''}
        options={options}
        placeholder="No type"
        onChange={(v) => {
          if (v === NEW_TYPE) setCreating(true);
          else onChange(v === '' ? null : v);
        }}
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>New bin type</DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            aria-label="Type name"
            value={name}
            maxLength={60}
            placeholder="e.g. Garage shelf"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void create();
              }
            }}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>
            <Button onClick={() => void create()} disabled={!name.trim()}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
