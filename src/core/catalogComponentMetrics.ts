import { useEffect, useSyncExternalStore } from 'react';
import type { ProjectCatalogResourceKind } from './projectDomainPolicy';

export interface CatalogComponentMetric {
  id: string;
  kind: ProjectCatalogResourceKind;
  fileCount: number;
  totalBytes: number;
  sourceType: 'directory' | 'single-file' | 'catalog-descriptor';
}

export type CatalogComponentMetricsMap = Readonly<Record<string, CatalogComponentMetric>>;

const EMPTY_METRICS: CatalogComponentMetricsMap = Object.freeze({});

export function buildCatalogMetricKey(kind: ProjectCatalogResourceKind, id: string): string {
  return `${kind}:${id}`;
}

export function formatComponentBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatComponentFileCount(fileCount: number): string {
  const count = Math.max(0, Math.round(fileCount));
  return `${count} ${count === 1 ? 'file' : 'files'}`;
}

export function formatComponentFootprint(metric: Pick<CatalogComponentMetric, 'fileCount' | 'totalBytes'>): string {
  return `${formatComponentFileCount(metric.fileCount)} · ${formatComponentBytes(metric.totalBytes)}`;
}

export function lookupCatalogMetric(
  metrics: CatalogComponentMetricsMap | null | undefined,
  kind: ProjectCatalogResourceKind,
  id: string,
  aliases?: readonly string[]
): CatalogComponentMetric | null {
  if (!metrics) return null;
  const direct = metrics[buildCatalogMetricKey(kind, id)];
  if (direct) return direct;

  if (kind === 'plugin') {
    const dash = metrics[buildCatalogMetricKey('dashboard-plugin', id)];
    if (dash) return dash;
  } else if (kind === 'dashboard-plugin') {
    const regular = metrics[buildCatalogMetricKey('plugin', id)];
    if (regular) return regular;
  }

  if (aliases) {
    for (const alias of aliases) {
      if (!alias) continue;
      const found = metrics[buildCatalogMetricKey(kind, alias)];
      if (found) return found;
    }
  }
  return null;
}

export function sumCatalogMetrics(
  metrics: CatalogComponentMetricsMap | null | undefined,
  entries: ReadonlyArray<{ kind: ProjectCatalogResourceKind; id: string }>
): { fileCount: number; totalBytes: number } | null {
  if (!metrics || entries.length === 0) return null;
  let fileCount = 0;
  let totalBytes = 0;
  let matched = 0;
  for (const entry of entries) {
    const m = lookupCatalogMetric(metrics, entry.kind, entry.id);
    if (m) {
      fileCount += m.fileCount;
      totalBytes += m.totalBytes;
      matched += 1;
    }
  }
  return matched > 0 ? { fileCount, totalBytes } : null;
}

let cachedMetrics: CatalogComponentMetricsMap | null = null;
let inflightPromise: Promise<CatalogComponentMetricsMap> | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

export function resetCatalogComponentMetricsCache(): void {
  cachedMetrics = null;
  inflightPromise = null;
}

export async function fetchCatalogComponentMetrics(
  options?: { force?: boolean }
): Promise<CatalogComponentMetricsMap> {
  if (!options?.force && cachedMetrics) {
    return cachedMetrics;
  }
  if (!options?.force && inflightPromise) {
    return inflightPromise;
  }

  const req = (async () => {
    try {
      const res = await fetch('/api/studio/catalogs/metrics', {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return cachedMetrics ?? EMPTY_METRICS;
      const data = (await res.json()) as {
        ok?: boolean;
        metrics?: CatalogComponentMetric[];
      };
      if (!data?.ok || !Array.isArray(data.metrics)) {
        return cachedMetrics ?? EMPTY_METRICS;
      }
      const next: Record<string, CatalogComponentMetric> = {};
      for (const item of data.metrics) {
        if (!item || typeof item.id !== 'string' || typeof item.kind !== 'string') continue;
        next[buildCatalogMetricKey(item.kind, item.id)] = {
          id: item.id,
          kind: item.kind,
          fileCount: Number(item.fileCount) || 0,
          totalBytes: Number(item.totalBytes) || 0,
          sourceType: item.sourceType ?? 'catalog-descriptor',
        };
      }
      cachedMetrics = Object.freeze(next);
      notifyListeners();
      return cachedMetrics;
    } catch {
      return cachedMetrics ?? EMPTY_METRICS;
    } finally {
      inflightPromise = null;
    }
  })();

  inflightPromise = req;
  return req;
}

function subscribeCatalogMetrics(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getCatalogMetricsSnapshot(): CatalogComponentMetricsMap {
  return cachedMetrics ?? EMPTY_METRICS;
}

export function useCatalogComponentMetrics(): CatalogComponentMetricsMap {
  const metrics = useSyncExternalStore(
    subscribeCatalogMetrics,
    getCatalogMetricsSnapshot,
    () => EMPTY_METRICS
  );

  useEffect(() => {
    if (!cachedMetrics && typeof fetch === 'function') {
      void fetchCatalogComponentMetrics();
    }
  }, []);

  return metrics;
}
