// Plan/subscription types
export type PlanTier = 'free' | 'plus' | 'pro';
export type SubscriptionStatus = 'inactive' | 'active' | 'trial';

export interface User {
  id: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
  createdAt: string;
  updatedAt: string;
  plan?: PlanTier;
  subscriptionStatus?: SubscriptionStatus;
  activeUntil?: string | null;
  isAdmin?: boolean;
  hasPassword?: boolean;
  deletionRequestedAt?: string | null;
  deletionScheduledAt?: string | null;
  currentTosVersion?: string | null;
  currentPrivacyVersion?: string | null;
  marketingOptIn?: boolean;
}

export interface Location {
  id: string;
  name: string;
  created_by: string;
  invite_code: string;
  activity_retention_days: number;
  trash_retention_days: number;
  app_name: string;
  term_bin: string;
  term_location: string;
  term_area: string;
  default_join_role: 'member' | 'viewer';
  role?: 'admin' | 'member' | 'viewer';
  member_count?: number;
  viewer_count?: number;
  area_count?: number;
  bin_count?: number;
  created_at: string;
  updated_at: string;
}

export interface LocationMember {
  id: string;
  location_id: string;
  user_id: string;
  role: 'admin' | 'member' | 'viewer';
  joined_at: string;
  display_name?: string;
  email?: string;
}

export interface ActivityLogEntry {
  id: string;
  location_id: string;
  user_id: string | null;
  user_name: string;
  display_name: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  entity_name: string | null;
  changes: Record<string, { old: unknown; new: unknown }> | null;
  auth_method: 'jwt' | 'api_key' | null;
  api_key_name: string | null;
  created_at: string;
}

export interface Area {
  id: string;
  location_id: string;
  name: string;
  parent_id: string | null;
  bin_count: number;
  descendant_bin_count: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type BinVisibility = 'location' | 'private';

export type ItemKind = 'durable' | 'consumable' | 'perishable';

export type ItemStatus = 'in_stock' | 'out_of_stock';

export interface BinItem {
  id: string;
  name: string;
  /** Whole number, 0 = out of stock. Older servers and unsaved form items may send null. */
  quantity: number | null;
  /** Older servers omit the stock fields (treat as a durable item in stock). */
  kind?: ItemKind;
  category_id?: string | null;
  unit_id?: string | null;
  status?: ItemStatus;
  size?: string | null;
  owner_user_id?: string | null;
  /** An owner without an account (family member); empty when owner_user_id is set. */
  owner_name?: string | null;
  notes?: string;
  photo_id?: string | null;
  product_id?: string | null;
  /** YYYY-MM-DD, perishable items only. */
  expiry_date?: string | null;
  /** Location this item should be brought to on the next trip. */
  bring_to_location_id?: string | null;
  /** Minimum stock of this item's product at the bin's location. */
  min_stock?: number | null;
}

/** Shared (all locations) maintained lists */
export interface Category {
  id: string;
  name: string;
  color: string;
  icon: string;
  item_count: number;
}

export interface Unit {
  id: string;
  name: string;
  abbreviation: string;
  item_count: number;
}

export interface BinType {
  id: string;
  name: string;
  icon: string;
  color: string;
  default_item_kind: ItemKind;
  bin_count: number;
}

export interface ItemEvent {
  id: string;
  bin_id: string;
  item_id: string | null;
  item_name: string;
  action: 'added' | 'used' | 'restocked' | 'used_up' | 'removed' | 'moved' | 'edited' | 'bin_moved' | 'bin_lent' | 'bin_returned';
  quantity_delta: number | null;
  quantity_after: number | null;
  detail: string | null;
  user_name: string;
  created_at: string;
}

export interface ItemCheckout {
  id: string;
  item_id: string;
  origin_bin_id: string;
  location_id: string;
  checked_out_by: string;
  checked_out_by_name: string;
  checked_out_at: string;
  returned_at: string | null;
  returned_by: string | null;
  return_bin_id: string | null;
}

export interface ItemCheckoutWithContext extends ItemCheckout {
  item_name: string;
  origin_bin_name: string;
  origin_bin_icon: string;
  origin_bin_color: string;
}

export type BinStatus = 'active' | 'inactive';

export interface Bin {
  id: string;
  short_code: string;
  location_id: string;
  /** Name of the location the bin is in now. */
  location_name?: string;
  name: string;
  area_id: string | null;
  area_name: string;
  items: BinItem[];
  notes: string;
  tags: string[];
  icon: string;
  color: string;
  card_style: string;
  created_by: string;
  created_by_name: string;
  visibility: BinVisibility;
  /** 'inactive' = folded / out of use. Older servers omit it (treat as active). */
  status?: BinStatus;
  /** Earliest expiry date (YYYY-MM-DD) among in-stock perishable items. */
  earliest_expiry?: string | null;
  /** Set only while the bin is away from its home location. */
  home_location_id?: string | null;
  home_location_name?: string | null;
  home_area_id?: string | null;
  home_area_name?: string | null;
  /** YYYY-MM-DD, optional, only while away. */
  back_by_date?: string | null;
  /** Lent to a person (empty = in the house). */
  checked_out_to?: string | null;
  checked_out_at?: string | null;
  checked_out_by_name?: string | null;
  checked_out_back_by?: string | null;
  /** JSON, see parseSeasonReminder. */
  season_reminder?: string | null;
  type_id?: string | null;
  type_name?: string | null;
  type_icon?: string | null;
  type_color?: string | null;
  custom_fields: Record<string, string>;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
  is_pinned?: boolean;
  /** First photo in packing order; used as the list thumbnail. */
  first_photo_id?: string | null;
}

export interface CustomField {
  id: string;
  location_id: string;
  name: string;
  position: number;
  created_at: string;
  updated_at: string;
}

/** Generic list response envelope from API */
export interface ListResponse<T> {
  results: T[];
  count: number;
}

export interface Photo {
  id: string;
  bin_id: string;
  filename: string;
  mime_type: string;
  size: number;
  created_by: string;
  created_at: string;
}

export interface Attachment {
  id: string;
  bin_id: string;
  filename: string;
  mime_type: string;
  size: number;
  created_by: string;
  created_at: string;
}

/** List response — trimmed projection (GET /api/tag-colors). */
export interface TagColorSummary {
  tag: string;
  color: string;
  parent_tag: string | null;
}

/** Full row — mutation responses (PUT/DELETE). */
export interface TagColor extends TagColorSummary {
  id: string;
  location_id: string;
  created_at: string;
  updated_at: string;
}

export interface ExportedPhoto {
  id: string;
  binId: string;
  dataBase64: string;
  filename: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

/** V2 export format (current: discrete items + notes + optional location) */
export interface ExportBinV2 {
  id: string;
  name: string;
  location?: string;
  type?: string;
  items: Array<string | {
    name: string;
    quantity?: number | null;
    kind?: ItemKind;
    category?: string;
    unit?: string;
    size?: string;
    owner?: string;
  }>;
  notes: string;
  tags: string[];
  icon?: string;
  color?: string;
  cardStyle?: string;
  visibility?: 'location' | 'private';
  customFields?: Record<string, string>;
  shortCode?: string;
  createdBy?: string;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  photos?: ExportBinPhoto[];
}

/** Photo embedded in a bin export (server format) */
export interface ExportBinPhoto {
  id: string;
  filename: string;
  mimeType: string;
  data: string;
  createdBy?: string;
  createdAt?: string;
}

export interface ExportDataV2 {
  version: 2;
  exportedAt: string;
  locationName?: string;
  locationSettings?: {
    activityRetentionDays: number;
    trashRetentionDays: number;
    appName: string;
    termBin: string;
    termLocation: string;
    termArea: string;
    defaultJoinRole: 'member' | 'viewer';
  };
  bins: ExportBinV2[];
  trashedBins?: ExportBinV2[];
  areas?: Array<{ path: string; createdBy?: string }>;
  tagColors?: Array<{ tag: string; color: string }>;
  customFieldDefinitions?: Array<{ name: string; position: number }>;
  pinnedBins?: Array<{ userId: string; binId: string; position: number }>;
  savedViews?: Array<{ userId: string; name: string; searchQuery: string; sort: string; filters: string }>;
  members?: Array<{ userId: string; email: string; role: string; joinedAt: string }>;
  photos?: ExportedPhoto[];
}

export type ExportData = ExportDataV2;

export type AiProvider = 'openai' | 'anthropic' | 'gemini' | 'openai-compatible';

export type AiTaskGroup = 'vision' | 'quickText' | 'deepText';

export interface AiTaskOverride {
  provider: AiProvider | null;
  model: string | null;
  endpointUrl: string | null;
  source: 'env' | 'user';
}

export interface AiSettings {
  id: string;
  provider: AiProvider;
  apiKey: string;
  model: string;
  endpointUrl: string | null;
  customPrompt: string | null;
  commandPrompt: string | null;
  queryPrompt: string | null;
  structurePrompt: string | null;
  reorganizationPrompt: string | null;
  tagSuggestionPrompt: string | null;
  temperature: number | null;
  maxTokens: number | null;
  topP: number | null;
  requestTimeout: number | null;
  providerConfigs?: Partial<Record<AiProvider, {
    apiKey: string;
    model: string;
    endpointUrl: string | null;
  }>>;
  source?: 'user' | 'env';
  taskOverrides?: Partial<Record<AiTaskGroup, AiTaskOverride | null>>;
  taskOverridesEnvLocked?: AiTaskGroup[];
}

export interface ApiKey {
  id: string;
  key_prefix: string;
  name: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface AiSuggestedItem {
  name: string;
  quantity?: number | null;
  /** YYYY-MM-DD, read from a printed expiry or best-before date in a photo. */
  expiry_date?: string | null;
}

export interface AiSuggestions {
  name: string;
  items: AiSuggestedItem[];
}

export interface PlanFeatures {
  ai: boolean;
  apiKeys: boolean;
  customFields: boolean;
  fullExport: boolean;
  reorganize: boolean;
  binSharing: boolean;
  attachments: boolean;
  maxBins: number | null;
  maxLocations: number | null;
  maxPhotoStorageMb: number | null;
  maxMembersPerLocation: number | null;
  activityRetentionDays: number | null;
  aiCreditsPerMonth: number | null;
  reorganizeMaxBins: number | null;
}

export interface OverLimits {
  locations: boolean;
  photos: boolean;
  members: string[];
}

export interface PlanUsage {
  binCount: number;
  locationCount: number;
  photoStorageMb: number;
  memberCounts: Record<string, number>;
  viewerCounts: Record<string, number>;
  overLimits: OverLimits;
}

// CheckoutAction is a structured form-target shape that lets the client
// render a form-POST (token in body, never in URL/log/Referer/history)
// for billing endpoints we control. Backwards-compat URL fields are
// derived from the same action and remain on PlanInfo for older consumers
// and email templates that still need a plain href.
//
// The /plans page is GET-only because it's a static VitePress build that
// reads the token from its own query string. Other surfaces (/auth/openbin
// with a plan, /portal) are POST so the JWT never appears in the URL bar.
//
// Threat-model context: see openbin-deploy/SECURITY.md ("Token redaction
// in logs") and the 2026-04-26 hardening pass DEPLOY-LOG entry.
export interface CheckoutAction {
  url: string;
  method: 'GET' | 'POST';
  fields: Record<string, string>;
}

export interface PlanInfo {
  plan: PlanTier;
  status: SubscriptionStatus;
  activeUntil: string | null;
  previousSubStatus: 'trial' | 'active' | null;
  selfHosted: boolean;
  locked: boolean;
  features: PlanFeatures;
  // Legacy URL fields. Kept for emails and back-compat. Prefer *Action
  // for any new code that renders a button or programmatically opens a
  // billing flow — *Action keeps the JWT out of the URL when POST-able.
  upgradeUrl: string | null;
  upgradePlusUrl: string | null;
  upgradeProUrl: string | null;
  portalUrl: string | null;
  subscribePlanUrl: string | null;
  // Preferred shape for new consumers. Render with `<CheckoutLink>` from
  // src/lib/checkoutAction.tsx. Either-or fields will both be null on
  // self-hosted or in plan states where the surface doesn't apply.
  upgradeAction: CheckoutAction | null;
  upgradePlusAction: CheckoutAction | null;
  upgradeProAction: CheckoutAction | null;
  subscribePlanAction: CheckoutAction | null;
  portalAction: CheckoutAction | null;
  canDowngradeToFree: boolean;
  aiCredits: { used: number; limit: number; resetsAt: string | null } | null;
  // ISO timestamp when the subscription will cancel at period end (set by
  // billing webhook on `customer.subscription.updated` with
  // cancel_at_period_end=true). null when the subscription is active and
  // not scheduled to cancel.
  cancelAtPeriodEnd: string | null;
  // Current billing cadence on the subscription. null on free / inactive
  // plans or when the value has not yet been set by the billing webhook.
  billingPeriod: 'quarterly' | 'annual' | null;
  // Trial total length in days, sourced from `config.trialPeriodDays` on the
  // server. Surfaces here so the client trial bar uses the same denominator
  // as billing instead of hardcoding 7.
  trialPeriodDays: number;
}

export interface CatalogPlan {
  id: 'free' | 'plus' | 'pro';
  name: string;
  prices: {
    quarterly: number;        // cents; 0 for free
    annual: number | null;    // cents/year; null for free
  };
  features: PlanFeatures;
}

export interface PlanCatalog {
  plans: CatalogPlan[];
}

export interface DowngradeWarning {
  kind: 'usage-exceeded' | 'feature-loss';
  title: string;
  description: string;
}

export interface DowngradeImpact {
  targetPlan: 'free' | 'plus';
  warnings: DowngradeWarning[];
}

export interface UsageDay {
  date: string;       // 'YYYY-MM-DD' UTC
  count: number;
}

export type UsageGranularity = 'daily' | 'weekly' | 'monthly';

export interface ShoppingListEntry {
  id: string;
  location_id: string;
  name: string;
  origin_bin_id: string | null;
  origin_bin_name: string | null;
  origin_bin_icon: string | null;
  origin_bin_color: string | null;
  origin_bin_trashed: boolean;
  location_name?: string;
  product_id?: string | null;
  amount_needed?: number;
  source?: 'manual' | 'used_up' | 'automatic';
  target_bin_id?: string | null;
  target_bin_name?: string | null;
  /** Stock above the minimum at the user's other locations. */
  spare_elsewhere?: { location_id: string; location_name: string; spare: number; bin_id: string | null; bin_name: string | null }[];
  category_id?: string | null;
  category_name?: string | null;
  unit_name?: string | null;
  unit_abbreviation?: string | null;
  created_by: string;
  created_by_name: string;
  created_at: string;
}
