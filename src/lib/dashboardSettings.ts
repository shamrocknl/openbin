import { useCallback } from 'react';
import type { UserPreferences } from './userPreferences';
import { DEFAULT_PREFERENCES, useUserPreferences } from './userPreferences';

export interface DashboardSettings {
  showChecklist: boolean;
  showNeedsOrganizing: boolean;
  showSavedViews: boolean;
  showActivity: boolean;
  /** Days ahead in which an expiry date counts as needing attention (default 14). */
  expiryDays: number;
}

export const DASHBOARD_LIMITS = {
  expiryDays: { min: 1, max: 90 },
} as const;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function useDashboardSettings() {
  const { preferences, isLoading, updatePreferences } = useUserPreferences();

  const settings: DashboardSettings = {
    showChecklist: preferences.dashboard_show_checklist,
    showNeedsOrganizing: preferences.dashboard_show_needs_organizing,
    showSavedViews: preferences.dashboard_show_saved_views,
    showActivity: preferences.dashboard_show_activity,
    expiryDays: clamp(
      Number(preferences.dashboard_expiry_days ?? DEFAULT_PREFERENCES.dashboard_expiry_days),
      DASHBOARD_LIMITS.expiryDays.min,
      DASHBOARD_LIMITS.expiryDays.max,
    ),
  };

  const updateSettings = useCallback((patch: Partial<DashboardSettings>) => {
    const dbPatch: Partial<UserPreferences> = {};
    if (patch.showChecklist !== undefined) dbPatch.dashboard_show_checklist = patch.showChecklist;
    if (patch.showNeedsOrganizing !== undefined) dbPatch.dashboard_show_needs_organizing = patch.showNeedsOrganizing;
    if (patch.showSavedViews !== undefined) dbPatch.dashboard_show_saved_views = patch.showSavedViews;
    if (patch.showActivity !== undefined) dbPatch.dashboard_show_activity = patch.showActivity;
    if (patch.expiryDays !== undefined) {
      dbPatch.dashboard_expiry_days = clamp(patch.expiryDays, DASHBOARD_LIMITS.expiryDays.min, DASHBOARD_LIMITS.expiryDays.max);
    }
    updatePreferences(dbPatch);
  }, [updatePreferences]);

  const resetSettings = useCallback(() => {
    updatePreferences({
      dashboard_show_checklist: DEFAULT_PREFERENCES.dashboard_show_checklist,
      dashboard_show_needs_organizing: DEFAULT_PREFERENCES.dashboard_show_needs_organizing,
      dashboard_show_saved_views: DEFAULT_PREFERENCES.dashboard_show_saved_views,
      dashboard_show_activity: DEFAULT_PREFERENCES.dashboard_show_activity,
      dashboard_expiry_days: DEFAULT_PREFERENCES.dashboard_expiry_days,
    });
  }, [updatePreferences]);

  return { settings, isLoading, updateSettings, resetSettings };
}
