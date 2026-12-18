import type { ItemKind } from '@/types';

/** What the item detail panel shows and allows for each kind. */
export interface KindFields {
  /** Lowest quantity the panel allows. Durable items never drop to 0 (use Used up or Remove). */
  minQuantity: number;
  /** Consumable and perishable items are used up and restocked. */
  tracksStock: boolean;
  /** Minimum stock level (consumable and perishable). */
  minimumStock: boolean;
  /** Expiry date (perishable). */
  expiry: boolean;
  hint: string;
}

export function fieldsForKind(kind: ItemKind): KindFields {
  switch (kind) {
    case 'consumable':
      return { minQuantity: 0, tracksStock: true, minimumStock: true, expiry: false, hint: 'Gets used up. 0 means out of stock.' };
    case 'perishable':
      return { minQuantity: 0, tracksStock: true, minimumStock: true, expiry: true, hint: 'Gets used up and can expire. 0 means out of stock.' };
    default:
      return { minQuantity: 1, tracksStock: false, minimumStock: false, expiry: false, hint: 'Kept for good and can be checked out.' };
  }
}
