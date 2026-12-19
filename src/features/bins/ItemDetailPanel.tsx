import { Camera, ImageIcon, Minus, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { OptionGroup } from '@/components/ui/option-group';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { useLocationMembers } from '@/features/locations/useLocations';
import { addPhoto, getPhotoThumbUrl, usePhotos } from '@/features/photos/usePhotos';
import { fetchProductStock, updateItemDetails } from '@/features/stock/itemActions';
import { fieldsForKind } from '@/features/stock/itemKindFields';
import { createCategory, useCategories, useUnits } from '@/features/stock/useStockLists';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { getErrorMessage } from '@/lib/utils';
import type { Bin, BinItem, ItemKind } from '@/types';
import { ProductEverywhere, saveMinimumDrafts } from './ProductEverywhere';

const KIND_OPTIONS = [
  { key: 'durable' as const, label: 'Durable' },
  { key: 'consumable' as const, label: 'Consumable' },
  { key: 'perishable' as const, label: 'Perishable' },
];

const NEW_CATEGORY = '__new__';
const OTHER_OWNER = '__other_owner__';
const NOTES_MAX = 2000;

interface ItemDetailPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  binId: string;
  item: BinItem | null;
}

/** Side panel (full screen on a phone) where every field of one item is edited. */
export function ItemDetailPanel({ open, onOpenChange, binId, item }: ItemDetailPanelProps) {
  const { showToast } = useToast();
  const { activeLocationId } = useAuth();
  const { categories } = useCategories();
  const { units } = useUnits();
  const { members } = useLocationMembers(open ? activeLocationId : null);
  const { photos } = usePhotos(open ? binId : undefined);
  // Stock and minimum belong to the location the bin is in, which can differ from the active one.
  const [panelBin, setPanelBin] = useState<Pick<Bin, 'location_id' | 'items'> | null>(null);
  useEffect(() => {
    if (!open || !binId) return;
    let cancelled = false;
    Promise.resolve(apiFetch<Bin>(`/api/bins/${binId}`))
      .then((b) => { if (!cancelled && b?.location_id) setPanelBin(b); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [open, binId]);
  const binLocationId = panelBin?.location_id ?? activeLocationId;
  const fileRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [kind, setKind] = useState<ItemKind>('durable');
  const [quantity, setQuantity] = useState(1);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [unitId, setUnitId] = useState<string | null>(null);
  const [size, setSize] = useState('');
  const [ownerId, setOwnerId] = useState<string | null>(null);
  // Owner without an account (family member): a free-text name
  const [ownerName, setOwnerName] = useState('');
  const [otherOwner, setOtherOwner] = useState(false);
  const [notes, setNotes] = useState('');
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [pickingPhoto, setPickingPhoto] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [expiry, setExpiry] = useState('');
  const [minStock, setMinStock] = useState('');
  // Minimums typed for the other locations in the Everywhere list; stored by the one Save
  const [otherMinimums, setOtherMinimums] = useState<Record<string, string>>({});
  const [stockNow, setStockNow] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && item) {
      setName(item.name);
      setKind(item.kind ?? 'durable');
      setQuantity(item.quantity ?? 1);
      setCategoryId(item.category_id ?? null);
      setUnitId(item.unit_id ?? null);
      setSize(item.size ?? '');
      setOwnerId(item.owner_user_id ?? null);
      setOwnerName(item.owner_name ?? '');
      setOtherOwner(!!item.owner_name);
      setNotes(item.notes ?? '');
      setPhotoId(item.photo_id ?? null);
      setExpiry(item.expiry_date ?? '');
      setMinStock(item.min_stock != null ? String(item.min_stock) : '');
      setOtherMinimums({});
      setStockNow(null);
      setPickingPhoto(false);
      setNewCategory(null);
      setBusy(false);
    }
  }, [open, item]);

  const fields = fieldsForKind(kind);

  // Total stock of this product at the location, to put the minimum in context.
  const productId = item?.product_id ?? null;
  useEffect(() => {
    if (!open || !productId || !binLocationId) return;
    let cancelled = false;
    fetchProductStock(productId, binLocationId)
      .then((r) => { if (!cancelled) setStockNow(r.total); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [open, productId, binLocationId]);

  function changeKind(next: ItemKind) {
    setKind(next);
    // A durable item cannot be at 0; raise it so the form stays valid.
    setQuantity((q) => Math.max(q, fieldsForKind(next).minQuantity));
  }

  async function addCategory() {
    const trimmed = (newCategory ?? '').trim();
    if (!trimmed) return;
    try {
      const created = await createCategory(trimmed);
      setCategoryId(created.id);
      setNewCategory(null);
    } catch (err) {
      showToast({ message: getErrorMessage(err, 'Failed to create category'), variant: 'error' });
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      setPhotoId(await addPhoto(binId, file));
    } catch (err) {
      showToast({ message: getErrorMessage(err, 'Failed to upload photo'), variant: 'error' });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const minValid = !fields.minimumStock || minStock.trim() === '' || Number.isFinite(Number.parseInt(minStock, 10));
  const valid = name.trim().length > 0 && quantity >= fields.minQuantity && minValid;

  async function save() {
    if (!item || !valid || busy) return;
    setBusy(true);
    try {
      // Other locations first: the item's own minimum (below) is the last word for the bin's location
      if (fields.minimumStock && productId && Object.keys(otherMinimums).length > 0) {
        await saveMinimumDrafts(productId, otherMinimums);
      }
      await updateItemDetails(binId, item.id, {
        name: name.trim(),
        quantity,
        kind,
        categoryId,
        unitId,
        size: size.trim() || null,
        ownerUserId: otherOwner ? null : ownerId,
        ownerName: otherOwner ? ownerName.trim() || null : null,
        notes,
        photoId,
        expiryDate: fields.expiry ? (expiry || null) : undefined,
        minStock: fields.minimumStock ? (minStock.trim() === '' ? null : Number.parseInt(minStock, 10)) : null,
      });
      onOpenChange(false);
    } catch (err) {
      showToast({ message: getErrorMessage(err, 'Failed to save item'), variant: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const categoryOptions = [
    { value: null as string | null, label: 'No category' },
    ...categories.map((c) => ({ value: c.id as string | null, label: c.name })),
    { value: NEW_CATEGORY as string | null, label: '+ New category' },
  ];
  const unitOptions = [
    { value: null as string | null, label: 'pcs' },
    ...units.filter((u) => u.name !== 'pcs').map((u) => ({ value: u.id as string | null, label: u.name })),
  ];
  const ownerOptions = [
    { value: null as string | null, label: 'Nobody' },
    ...members.map((m) => ({ value: m.user_id as string | null, label: m.display_name || m.email || m.user_id })),
    { value: OTHER_OWNER as string | null, label: 'Someone without an account…' },
  ];
  // Names already used in this bin, offered as quick picks
  const knownOwnerNames = [...new Set((panelBin?.items ?? []).map((i) => i.owner_name).filter((n): n is string => !!n))];
  const stepBtn = 'flex items-center justify-center size-10 rounded-full border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-active)] disabled:opacity-30 transition-colors';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent side>
        <DialogHeader>
          <DialogTitle>Item details</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <FormField label="Name" htmlFor="item-name">
            <Input id="item-name" value={name} onChange={(e) => setName(e.target.value)} />
          </FormField>

          <FormField label="Photo">
            <div className="flex items-center gap-3">
              {photoId ? (
                <img src={getPhotoThumbUrl(photoId)} alt="" className="size-16 rounded-[var(--radius-sm)] object-cover" />
              ) : (
                <div className="size-16 rounded-[var(--radius-sm)] bg-[var(--bg-active)] flex items-center justify-center text-[var(--text-tertiary)]">
                  <ImageIcon className="h-5 w-5" />
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" disabled={uploading} onClick={() => fileRef.current?.click()}>
                  <Camera className="h-4 w-4 mr-1.5" />
                  {uploading ? 'Uploading…' : 'Take or upload'}
                </Button>
                {photos.length > 0 && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => setPickingPhoto((v) => !v)}>
                    From this bin
                  </Button>
                )}
                {photoId && (
                  <Button type="button" size="sm" variant="ghost" aria-label="Remove photo" onClick={() => setPhotoId(null)}>
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                aria-label="Item photo file"
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
            </div>
            {pickingPhoto && (
              <div className="mt-2 flex flex-wrap gap-2">
                {photos.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-label="Use this photo"
                    onClick={() => { setPhotoId(p.id); setPickingPhoto(false); }}
                    className={`rounded-[var(--radius-sm)] overflow-hidden border-2 ${p.id === photoId ? 'border-[var(--accent)]' : 'border-transparent'}`}
                  >
                    <img src={getPhotoThumbUrl(p.id)} alt="" className="size-14 object-cover" />
                  </button>
                ))}
              </div>
            )}
          </FormField>

          <FormField label="Kind" hint={fields.hint}>
            <OptionGroup options={KIND_OPTIONS} value={kind} onChange={changeKind} aria-label="Kind" />
          </FormField>

          <FormField label="Category" htmlFor="item-category">
            <Select
              id="item-category"
              ariaLabel="Category"
              value={newCategory != null ? NEW_CATEGORY : categoryId}
              options={categoryOptions}
              onChange={(v) => (v === NEW_CATEGORY ? setNewCategory('') : (setNewCategory(null), setCategoryId(v)))}
            />
            {newCategory != null && (
              <div className="mt-2 flex gap-2">
                <Input aria-label="New category name" value={newCategory} autoFocus onChange={(e) => setNewCategory(e.target.value)} />
                <Button type="button" size="sm" onClick={() => void addCategory()} disabled={!newCategory.trim()}>Add</Button>
              </div>
            )}
          </FormField>

          <div className="flex items-end gap-3">
            <FormField label="Quantity" htmlFor="item-qty">
              <div className="flex items-center gap-2">
                <button type="button" aria-label="Decrease quantity" className={stepBtn} disabled={quantity <= fields.minQuantity} onClick={() => setQuantity((q) => Math.max(fields.minQuantity, q - 1))}>
                  <Minus className="h-4 w-4" />
                </button>
                <Input
                  id="item-qty"
                  inputMode="numeric"
                  className="w-16 text-center"
                  value={String(quantity)}
                  onChange={(e) => setQuantity(Number.parseInt(e.target.value.replace(/[^0-9]/g, ''), 10) || 0)}
                />
                <button type="button" aria-label="Increase quantity" className={stepBtn} onClick={() => setQuantity((q) => q + 1)}>
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </FormField>
            <FormField label="Unit" htmlFor="item-unit" className="flex-1">
              <Select id="item-unit" ariaLabel="Unit" value={unitId} options={unitOptions} onChange={setUnitId} />
            </FormField>
          </div>

          {fields.minimumStock && (
            <FormField
              label="Minimum stock"
              htmlFor="item-min"
              hint={stockNow != null
                ? `Counted over all bins at this location. Now ${stockNow} in total. Below the minimum it goes on the shopping list.`
                : 'Counted over all bins at this location. Below the minimum it goes on the shopping list.'}
            >
              <Input id="item-min" inputMode="numeric" className="w-28" value={minStock} onChange={(e) => setMinStock(e.target.value.replace(/[^0-9]/g, ''))} />
            </FormField>
          )}
          {fields.minimumStock && productId && <ProductEverywhere productId={productId} currentLocationId={binLocationId} currentMinimum={minStock} onDraftsChange={setOtherMinimums} />}
          {!fields.expiry && expiry && (
            <p role="alert" className="rounded-[var(--radius-sm)] bg-[var(--bg-input)] px-3 py-2 text-[13px] text-amber-600 dark:text-amber-400">
              Saving as {kind} removes the expiry date ({expiry}). Switch back to Perishable to keep it.
            </p>
          )}
          {fields.expiry && (
            <FormField label="Expiry date" htmlFor="item-expiry">
              <Input id="item-expiry" type="date" className="w-48" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
            </FormField>
          )}

          <div className="flex gap-3">
            <FormField label="Size" htmlFor="item-size" hint="e.g. 40, M, 152" className="flex-1">
              <Input id="item-size" value={size} maxLength={40} onChange={(e) => setSize(e.target.value)} />
            </FormField>
            <FormField label="Owner" htmlFor="item-owner" className="flex-1">
              <Select
                id="item-owner"
                ariaLabel="Owner"
                value={otherOwner ? OTHER_OWNER : ownerId}
                options={ownerOptions}
                onChange={(v) => {
                  if (v === OTHER_OWNER) {
                    setOtherOwner(true);
                    setOwnerId(null);
                  } else {
                    setOtherOwner(false);
                    setOwnerName('');
                    setOwnerId(v);
                  }
                }}
              />
              {otherOwner && (
                <>
                  <Input
                    aria-label="Owner name"
                    className="mt-2"
                    placeholder="Name, e.g. Emma"
                    maxLength={60}
                    list="item-owner-names"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                  />
                  <datalist id="item-owner-names">
                    {knownOwnerNames.map((n) => <option key={n} value={n} />)}
                  </datalist>
                </>
              )}
            </FormField>
          </div>

          <FormField label="Notes" htmlFor="item-notes">
            <Textarea id="item-notes" rows={3} maxLength={NOTES_MAX} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void save()} disabled={!valid || busy}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
