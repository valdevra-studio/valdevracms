import { useCallback, useEffect, useState } from 'react';

export type DashboardSectionDisplayMode = 'grid' | 'line' | 'boxed';

export const DASHBOARD_DISPLAY_MODES: readonly DashboardSectionDisplayMode[] = [
  'grid',
  'line',
  'boxed',
] as const;

export const DASHBOARD_DISPLAY_MODE_STORAGE_KEY = 'valdevra.dashboard.sectionDisplayMode';
export const DASHBOARD_DISPLAY_MODE_EVENT = 'valdevra:dashboard-display-mode-change';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function normalizeDashboardDisplayMode(
  raw: unknown,
  fallback: DashboardSectionDisplayMode = 'grid'
): DashboardSectionDisplayMode {
  if (raw === 'grid' || raw === 'line' || raw === 'boxed') return raw;
  // Treat legacy "list" preference as "line" for seamless migration.
  if (raw === 'list') return 'line';
  return fallback;
}

export function readDashboardDisplayMode(
  storage: StorageLike | null | undefined,
  storageKey: string = DASHBOARD_DISPLAY_MODE_STORAGE_KEY,
  fallback: DashboardSectionDisplayMode = 'grid'
): DashboardSectionDisplayMode {
  if (!storage) return fallback;
  try {
    return normalizeDashboardDisplayMode(storage.getItem(storageKey), fallback);
  } catch {
    return fallback;
  }
}

export function writeDashboardDisplayMode(
  storage: StorageLike | null | undefined,
  mode: DashboardSectionDisplayMode,
  storageKey: string = DASHBOARD_DISPLAY_MODE_STORAGE_KEY
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(storageKey, normalizeDashboardDisplayMode(mode));
    return true;
  } catch {
    return false;
  }
}

function getBrowserStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Shared persisted display mode hook (`grid` | `line` | `boxed`) synchronized
 * across all front dashboards and project overview panes.
 */
export function useDashboardDisplayMode(
  storageKey: string = DASHBOARD_DISPLAY_MODE_STORAGE_KEY,
  fallback: DashboardSectionDisplayMode = 'grid'
): [DashboardSectionDisplayMode, (next: DashboardSectionDisplayMode) => void] {
  const [mode, setModeState] = useState<DashboardSectionDisplayMode>(() =>
    readDashboardDisplayMode(getBrowserStorage(), storageKey, fallback)
  );

  useEffect(() => {
    const handleCustom = (ev: Event) => {
      const detail = (ev as CustomEvent<{ key?: string; mode?: unknown }>).detail;
      if (!detail || (detail.key && detail.key !== storageKey)) return;
      setModeState(normalizeDashboardDisplayMode(detail.mode, fallback));
    };

    const handleStorage = (ev: StorageEvent) => {
      if (ev.key !== storageKey) return;
      setModeState(normalizeDashboardDisplayMode(ev.newValue, fallback));
    };

    window.addEventListener(DASHBOARD_DISPLAY_MODE_EVENT, handleCustom);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(DASHBOARD_DISPLAY_MODE_EVENT, handleCustom);
      window.removeEventListener('storage', handleStorage);
    };
  }, [storageKey, fallback]);

  const setMode = useCallback(
    (next: DashboardSectionDisplayMode) => {
      const normalized = normalizeDashboardDisplayMode(next, fallback);
      setModeState(normalized);
      writeDashboardDisplayMode(getBrowserStorage(), normalized, storageKey);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(DASHBOARD_DISPLAY_MODE_EVENT, {
            detail: { key: storageKey, mode: normalized },
          })
        );
      }
    },
    [storageKey, fallback]
  );

  return [mode, setMode];
}
