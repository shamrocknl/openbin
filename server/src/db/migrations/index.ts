import { legacy } from './0001_legacy.js';
import { shareExpires } from './0002_share_expires.js';
import { binUsageDays } from './0003_bin_usage_days.js';
import { tagSuggestionPrompt } from './0004_tag_suggestion_prompt.js';
import { binItemSoftDelete } from './0005_bin_item_soft_delete.js';
import { webhookJtiSeen } from './0006_webhook_jti_seen.js';
import { subscriptionState } from './0007_subscription_state.js';
import { deletionLifecycle } from './0008_deletion_lifecycle.js';
import { drainDeleteUserOutbox } from './0009_drain_delete_user_outbox.js';
import { relaxCreatedByFks } from './0010_relax_created_by_fks.js';
import { clearLegacyMonthlyBillingPeriod } from './0011_clear_legacy_monthly_billing_period.js';
import { resetAiCreditPeriods } from './0012_reset_ai_credit_periods.js';
import { userConsent } from './0013_user_consent.js';
import { binStatus } from './0014_bin_status.js';
import { lookupLists } from './0015_lookup_lists.js';
import { itemStockFields } from './0016_item_stock_fields.js';
import { binTypeId } from './0017_bin_type_id.js';
import { itemEvents } from './0018_item_events.js';
import { itemNotesPhoto } from './0019_item_notes_photo.js';
import { products } from './0020_products.js';
import { locationMinimums } from './0021_location_minimums.js';
import { itemExpiry } from './0022_item_expiry.js';
import { shoppingListStock } from './0023_shopping_list_stock.js';
import { binHome } from './0024_bin_home.js';
import { itemBring } from './0025_item_bring.js';
import { lendAndReminders } from './0026_lend_and_reminders.js';
import { itemOwnerName } from './0027_item_owner_name.js';
import { pruneOrphanProductsMigration } from './0028_prune_orphan_products.js';
import { photoPosition } from './0029_photo_position.js';
import type { Migration } from './types.js';

/**
 * Ordered list of all migrations. The runner processes these in array order.
 * New migrations are appended here.
 */
export const migrations: Migration[] = [
  legacy,
  shareExpires,
  binUsageDays,
  tagSuggestionPrompt,
  binItemSoftDelete,
  webhookJtiSeen,
  subscriptionState,
  deletionLifecycle,
  drainDeleteUserOutbox,
  relaxCreatedByFks,
  clearLegacyMonthlyBillingPeriod,
  resetAiCreditPeriods,
  userConsent,
  binStatus,
  lookupLists,
  itemStockFields,
  binTypeId,
  itemEvents,
  itemNotesPhoto,
  products,
  locationMinimums,
  itemExpiry,
  shoppingListStock,
  binHome,
  itemBring,
  lendAndReminders,
  itemOwnerName,
  pruneOrphanProductsMigration,
  photoPosition,
];
