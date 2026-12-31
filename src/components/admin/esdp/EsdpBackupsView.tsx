import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from '@/src/valdevra/iconsReact';
import type { EsdpBackupOverviewItem } from '@/src/core/esdpTypes';
import { fetchEsdpBackupsOverview } from '@/src/core/esdpClient';
import { useValdevraRouter } from '@/src/core/navigation';
import { cmsRoutes } from '@/src/core/routes';
import {
  EsdpActionButton,
  EsdpErrorNotice,
  EsdpLoadingState,
  EsdpPageHeader,
  cardSurfaceStyle,
  formatShortTime,
  mutedSurfaceStyle,
} from './EsdpUiPrimitives';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function EsdpBackupsView() {
  const router = useValdevraRouter();
  const [backups, setBackups] = useState<EsdpBackupOverviewItem[]>([]);
  const [isolationNote, setIsolationNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEsdpBackupsOverview();
      setBackups(res.backups);
      setIsolationNote(res.isolationNote);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load backup inventory.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchEsdpBackupsOverview()
      .then((res) => {
        if (cancelled) return;
        setBackups(res.backups);
        setIsolationNote(res.isolationNote);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load backup inventory.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const totalBytes = backups.reduce((sum, b) => sum + b.totalBytes, 0);
  const verifiedCount = backups.filter((b) => b.checksumPresent).length;
  const projectCount = new Set(backups.map((b) => b.projectId)).size;

  return (
    <div className="space-y-6">
      <EsdpPageHeader
        eyebrow="Resilience"
        title="Backups & Recovery"
        description="Consolidated index of independent project workspace snapshots stored on disk. Restoration and downloads execute strictly inside the owning project context."
        actions={
          <EsdpActionButton onClick={() => void load()} loading={loading}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </EsdpActionButton>
        }
      />

      {error ? <EsdpErrorNotice message={error} onRetry={() => void load()} /> : null}
      {loading && backups.length === 0 ? <EsdpLoadingState label="Scanning project backup manifests…" /> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
          <p className="text-xs opacity-65">Snapshots</p>
          <p className="text-2xl font-semibold tabular-nums">{backups.length}</p>
        </div>
        <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
          <p className="text-xs opacity-65">Projects Covered</p>
          <p className="text-2xl font-semibold tabular-nums">{projectCount}</p>
        </div>
        <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
          <p className="text-xs opacity-65">SHA-256 Present</p>
          <p className="text-2xl font-semibold tabular-nums">
            {verifiedCount}
            <span className="text-base font-normal opacity-50">/{backups.length}</span>
          </p>
        </div>
        <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
          <p className="text-xs opacity-65">Total Stored Size</p>
          <p className="text-2xl font-semibold tabular-nums">{formatBytes(totalBytes)}</p>
        </div>
      </div>

      {isolationNote ? (
        <div className="rounded-lg border px-4 py-3 text-xs opacity-80" style={mutedSurfaceStyle}>
          {isolationNote}
        </div>
      ) : null}

      <section className="rounded-xl border overflow-hidden" style={cardSurfaceStyle}>
        <div className="px-5 py-3.5 border-b flex items-center justify-between" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
          <h2 className="text-sm font-semibold">Project Snapshot Inventory</h2>
          <span className="text-xs opacity-65 tabular-nums">{backups.length} snapshot(s)</span>
        </div>
        {backups.length === 0 ? (
          <p className="px-5 py-6 text-xs opacity-65">
            No workspace backups recorded yet. Backups are created automatically prior to Catalog installs or manually inside any project&apos;s Source &amp; Imports → Backups tab.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                  <th className="px-5 py-2.5 font-medium">Snapshot</th>
                  <th className="px-4 py-2.5 font-medium">Project</th>
                  <th className="px-4 py-2.5 font-medium">Files</th>
                  <th className="px-4 py-2.5 font-medium">Size</th>
                  <th className="px-4 py-2.5 font-medium">SHA-256</th>
                  <th className="px-4 py-2.5 font-medium">Created</th>
                  <th className="px-5 py-2.5 font-medium text-right">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                {backups.map((b) => (
                  <tr key={`${b.projectId}:${b.id}`}>
                    <td className="px-5 py-3">
                      <p className="font-medium">{b.label}</p>
                      <p className="text-[11px] opacity-65">{b.reason}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{b.projectName}</p>
                      <p className="font-mono text-[11px] opacity-60">{b.projectId}</p>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{b.fileCount}</td>
                    <td className="px-4 py-3 tabular-nums whitespace-nowrap">{formatBytes(b.totalBytes)}</td>
                    <td className="px-4 py-3 font-mono text-[11px] opacity-75">
                      {b.checksumPresent ? `${b.sha256.slice(0, 12)}…` : 'Missing'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums opacity-70">
                      {formatShortTime(b.createdAt)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <EsdpActionButton
                        onClick={() => router.push(cmsRoutes.projectSource(b.projectId, { tab: 'backups' }))}
                      >
                        Manage
                      </EsdpActionButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
