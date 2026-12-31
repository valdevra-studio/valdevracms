import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from '@/src/valdevra/iconsReact';
import type { EsdpProjectDependencyInventory } from '@/src/core/esdpTypes';
import { fetchEsdpProjectDependencies } from '@/src/core/esdpClient';
import { useValdevraStore } from '@/src/core/store';
import {
  EsdpActionButton,
  EsdpErrorNotice,
  EsdpLoadingState,
  EsdpPageHeader,
  cardSurfaceStyle,
  mutedSurfaceStyle,
} from './EsdpUiPrimitives';

export function EsdpDependenciesView() {
  const { snapshot } = useValdevraStore();
  const projects = useMemo(() => snapshot?.projects ?? [], [snapshot?.projects]);

  const [selectedProjectId, setSelectedProjectId] = useState('');
  const effectiveProjectId = selectedProjectId || projects[0]?.id || '';
  const [inventory, setInventory] = useState<EsdpProjectDependencyInventory | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!effectiveProjectId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEsdpProjectDependencies(effectiveProjectId);
      setInventory(res.inventory);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to inspect dependency inventory.');
    } finally {
      setLoading(false);
    }
  }, [effectiveProjectId]);

  useEffect(() => {
    if (!effectiveProjectId) return;
    let cancelled = false;
    void fetchEsdpProjectDependencies(effectiveProjectId)
      .then((res) => {
        if (cancelled) return;
        setInventory(res.inventory);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to inspect dependency inventory.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveProjectId]);

  const conflictCount = inventory?.conflicts.length ?? 0;

  return (
    <div className="space-y-6">
      <EsdpPageHeader
        eyebrow="Domain Separation"
        title="Dependency & Environment Inventory"
        description="Inspect separated dependency graphs for Studio Core, the selected Project workspace, and its copy-on-install Catalog resources. Highlights version mismatches between Studio and Project manifests."
        actions={
          <>
            <select
              value={effectiveProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="rounded-lg border px-2.5 py-1.5 text-xs bg-transparent"
              style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
            >
              {projects.length === 0 ? <option value="">No projects</option> : null}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <EsdpActionButton onClick={() => void load()} loading={loading} disabled={!effectiveProjectId}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </EsdpActionButton>
          </>
        }
      />

      {error ? <EsdpErrorNotice message={error} onRetry={() => void load()} /> : null}
      {loading && !inventory ? <EsdpLoadingState label="Analyzing Studio vs Project vs Catalog dependencies…" /> : null}

      {inventory ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Studio Core</p>
              <p className="text-2xl font-semibold tabular-nums">{inventory.studio.totalCount}</p>
              <p className="text-[11px] opacity-60">Read-only control plane deps</p>
            </div>
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Project Workspace</p>
              <p className="text-2xl font-semibold tabular-nums">{inventory.project.totalCount}</p>
              <p className="text-[11px] opacity-60">
                {inventory.project.hasManifest ? 'Isolated project package.json' : 'No package.json in workspace'}
              </p>
            </div>
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Catalog Copies</p>
              <p className="text-2xl font-semibold tabular-nums">{inventory.catalog.totalCount}</p>
              <p className="text-[11px] opacity-60">Independent copy-on-install records</p>
            </div>
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Version Conflicts</p>
              <p className={`text-2xl font-semibold tabular-nums ${conflictCount > 0 ? 'text-amber-700 dark:text-amber-400' : ''}`}>
                {conflictCount}
              </p>
              <p className="text-[11px] opacity-60">Studio vs project specifier diffs</p>
            </div>
          </div>

          <div className="rounded-lg border px-4 py-3 text-xs opacity-80" style={mutedSurfaceStyle}>
            {inventory.isolationNote}
          </div>

          {inventory.conflicts.length > 0 ? (
            <section className="rounded-xl border overflow-hidden" style={cardSurfaceStyle}>
              <div className="px-5 py-3.5 border-b" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                <h2 className="text-sm font-semibold text-amber-700 dark:text-amber-400">
                  Studio vs Project Version Differences
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                      <th className="px-5 py-2 font-medium">Package</th>
                      <th className="px-4 py-2 font-medium">Studio Version</th>
                      <th className="px-4 py-2 font-medium">Project Version</th>
                      <th className="px-5 py-2 font-medium">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                    {inventory.conflicts.map((m) => (
                      <tr key={m.name}>
                        <td className="px-5 py-2.5 font-mono text-[11px] font-medium">{m.name}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums">{m.studioSpecifier}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums">{m.projectSpecifier}</td>
                        <td className="px-5 py-2.5 opacity-75">{m.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="rounded-xl border overflow-hidden" style={cardSurfaceStyle}>
              <div className="px-5 py-3.5 border-b flex items-center justify-between" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                <h2 className="text-sm font-semibold">Project Dependencies</h2>
                <span className="text-xs opacity-65 tabular-nums">{inventory.project.totalCount}</span>
              </div>
              {inventory.project.entries.length === 0 ? (
                <p className="px-5 py-6 text-xs opacity-65">
                  No <code className="font-mono">package.json</code> dependencies detected inside this project workspace.
                </p>
              ) : (
                <div className="max-h-96 overflow-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                        <th className="px-5 py-2 font-medium">Package</th>
                        <th className="px-4 py-2 font-medium">Version</th>
                        <th className="px-5 py-2 font-medium">Section</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                      {inventory.project.entries.map((d) => (
                        <tr key={`${d.section}:${d.name}`}>
                          <td className="px-5 py-2 font-mono text-[11px]">{d.name}</td>
                          <td className="px-4 py-2 font-mono text-[11px] tabular-nums">{d.specifier}</td>
                          <td className="px-5 py-2 opacity-65">{d.section}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rounded-xl border overflow-hidden" style={cardSurfaceStyle}>
              <div className="px-5 py-3.5 border-b flex items-center justify-between" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                <h2 className="text-sm font-semibold">Catalog Copy-on-Install Records</h2>
                <span className="text-xs opacity-65 tabular-nums">{inventory.catalog.totalCount}</span>
              </div>
              {inventory.catalog.resources.length === 0 ? (
                <p className="px-5 py-6 text-xs opacity-65">
                  No Catalog resources have been copied into this project workspace yet.
                </p>
              ) : (
                <div className="max-h-96 overflow-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                        <th className="px-5 py-2 font-medium">Resource</th>
                        <th className="px-4 py-2 font-medium">Kind</th>
                        <th className="px-5 py-2 font-medium">SHA-256</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                      {inventory.catalog.resources.map((c) => (
                        <tr key={`${c.kind}:${c.id}`}>
                          <td className="px-5 py-2 font-medium">{c.name}</td>
                          <td className="px-4 py-2 opacity-75">{c.kind}</td>
                          <td className="px-5 py-2 font-mono text-[11px] opacity-65">
                            {c.sha256.slice(0, 12)}…
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <section className="rounded-xl border overflow-hidden" style={cardSurfaceStyle}>
            <div className="px-5 py-3.5 border-b flex items-center justify-between" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
              <h2 className="text-sm font-semibold">Studio Core Dependencies (Read-Only Reference)</h2>
              <span className="text-xs opacity-65 tabular-nums">{inventory.studio.totalCount}</span>
            </div>
            <div className="max-h-80 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                    <th className="px-5 py-2 font-medium">Package</th>
                    <th className="px-4 py-2 font-medium">Version</th>
                    <th className="px-5 py-2 font-medium">Section</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                  {inventory.studio.entries.map((d) => (
                    <tr key={`${d.section}:${d.name}`}>
                      <td className="px-5 py-2 font-mono text-[11px]">{d.name}</td>
                      <td className="px-4 py-2 font-mono text-[11px] tabular-nums">{d.specifier}</td>
                      <td className="px-5 py-2 opacity-65">{d.section}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
