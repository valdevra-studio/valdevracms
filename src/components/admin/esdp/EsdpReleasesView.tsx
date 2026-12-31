import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Play, RefreshCw } from '@/src/valdevra/iconsReact';
import {
  PROJECT_LIFECYCLE_LABELS,
  type EsdpWorkflowRun,
} from '@/src/core/esdpTypes';
import {
  advanceEsdpWorkflow,
  createEsdpWorkflow,
  fetchEsdpProjects,
  fetchEsdpWorkflows,
  type EsdpEnrichedProject,
} from '@/src/core/esdpClient';
import { useValdevraRouter } from '@/src/core/navigation';
import { cmsRoutes } from '@/src/core/routes';
import {
  EsdpActionButton,
  EsdpErrorNotice,
  EsdpLoadingState,
  EsdpPageHeader,
  cardSurfaceStyle,
  formatShortTime,
  humanizeToken,
  statusTextTone,
} from './EsdpUiPrimitives';

const RELEASE_TEMPLATES = new Set(['build', 'security_testing', 'release']);

export function EsdpReleasesView() {
  const router = useValdevraRouter();
  const [projects, setProjects] = useState<EsdpEnrichedProject[]>([]);
  const [runs, setRuns] = useState<EsdpWorkflowRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [projRes, wfRes] = await Promise.all([
        fetchEsdpProjects(),
        fetchEsdpWorkflows(),
      ]);
      setProjects(projRes.projects);
      setRuns(wfRes.workflows.filter((w) => RELEASE_TEMPLATES.has(w.templateId)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load build and release status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([fetchEsdpProjects(), fetchEsdpWorkflows()])
      .then(([projRes, wfRes]) => {
        if (cancelled) return;
        setProjects(projRes.projects);
        setRuns(wfRes.workflows.filter((w) => RELEASE_TEMPLATES.has(w.templateId)));
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load build and release status.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleStart = async (projectId: string, templateId: 'build' | 'release') => {
    const key = `${projectId}:${templateId}`;
    setBusyKey(key);
    setError(null);
    try {
      await createEsdpWorkflow({
        projectId,
        templateId,
        title: `${templateId === 'build' ? 'Build' : 'Release'} pipeline`,
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start pipeline.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRunAction = async (runId: string, action: 'advance' | 'approve') => {
    setBusyKey(runId);
    setError(null);
    try {
      await advanceEsdpWorkflow(runId, { action });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pipeline action failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const readyCount = projects.filter((p) => p.registry.lifecycleState === 'ready_for_release').length;
  const releasedCount = projects.filter((p) => p.registry.lifecycleState === 'released').length;
  const pendingGates = runs.filter((r) => r.status === 'awaiting_approval').length;

  return (
    <div className="space-y-6">
      <EsdpPageHeader
        eyebrow="Delivery Control"
        title="Builds & Releases"
        description="Track project build, security-testing, and release lifecycle readiness across all authorized projects. Approval gates enforce explicit sign-off before release promotion."
        actions={
          <EsdpActionButton onClick={() => void load()} loading={loading}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </EsdpActionButton>
        }
      />

      {error ? <EsdpErrorNotice message={error} onRetry={() => void load()} /> : null}
      {loading && projects.length === 0 ? <EsdpLoadingState label="Loading project release readiness…" /> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
          <p className="text-xs opacity-65">Projects</p>
          <p className="text-2xl font-semibold tabular-nums">{projects.length}</p>
        </div>
        <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
          <p className="text-xs opacity-65">Ready for Release</p>
          <p className="text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">{readyCount}</p>
        </div>
        <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
          <p className="text-xs opacity-65">Released</p>
          <p className="text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{releasedCount}</p>
        </div>
        <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
          <p className="text-xs opacity-65">Approval Gates Open</p>
          <p className="text-2xl font-semibold tabular-nums">{pendingGates}</p>
        </div>
      </div>

      <section className="rounded-xl border overflow-hidden" style={cardSurfaceStyle}>
        <div className="px-5 py-3.5 border-b" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
          <h2 className="text-sm font-semibold">Project Readiness Matrix</h2>
        </div>
        {projects.length === 0 ? (
          <p className="px-5 py-6 text-xs opacity-65">No projects registered yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                  <th className="px-5 py-2.5 font-medium">Project</th>
                  <th className="px-4 py-2.5 font-medium">Version</th>
                  <th className="px-4 py-2.5 font-medium">Lifecycle</th>
                  <th className="px-4 py-2.5 font-medium">Stack</th>
                  <th className="px-4 py-2.5 font-medium">Updated</th>
                  <th className="px-5 py-2.5 font-medium text-right">Pipelines</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                {projects.map(({ project, registry }) => (
                  <tr key={project.id}>
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        onClick={() => router.push(cmsRoutes.project(project.id))}
                        className="font-medium hover:underline cursor-pointer text-left"
                      >
                        {project.name}
                      </button>
                      <p className="font-mono text-[11px] opacity-60">{project.slug}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] tabular-nums">{registry.version}</td>
                    <td className={`px-4 py-3 font-medium whitespace-nowrap ${statusTextTone(registry.lifecycleState)}`}>
                      {PROJECT_LIFECYCLE_LABELS[registry.lifecycleState]}
                    </td>
                    <td className="px-4 py-3 opacity-75 whitespace-nowrap">
                      {humanizeToken(registry.technology.category)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums opacity-70">
                      {formatShortTime(registry.updatedAt)}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <EsdpActionButton
                          loading={busyKey === `${project.id}:build`}
                          onClick={() => void handleStart(project.id, 'build')}
                        >
                          <Play className="h-3.5 w-3.5" />
                          Build Run
                        </EsdpActionButton>
                        <EsdpActionButton
                          variant="primary"
                          loading={busyKey === `${project.id}:release`}
                          onClick={() => void handleStart(project.id, 'release')}
                        >
                          Release Run
                        </EsdpActionButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border overflow-hidden" style={cardSurfaceStyle}>
        <div className="px-5 py-3.5 border-b flex items-center justify-between" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
          <h2 className="text-sm font-semibold">Build, Security & Release Runs</h2>
          <button
            type="button"
            onClick={() => router.push(cmsRoutes.workflows())}
            className="text-xs font-medium opacity-75 hover:opacity-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            All Workflows →
          </button>
        </div>
        {runs.length === 0 ? (
          <p className="px-5 py-6 text-xs opacity-65">No build, security, or release runs recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                  <th className="px-5 py-2 font-medium">Run</th>
                  <th className="px-4 py-2 font-medium">Project</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Started</th>
                  <th className="px-5 py-2 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                {runs.map((run) => (
                  <tr key={run.id}>
                    <td className="px-5 py-2.5">
                      <p className="font-medium">{humanizeToken(run.title)}</p>
                      <p className="text-[11px] opacity-60">{humanizeToken(run.templateId)}</p>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{run.projectId}</td>
                    <td className={`px-4 py-2.5 font-medium whitespace-nowrap ${statusTextTone(run.status)}`}>
                      {humanizeToken(run.status)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap tabular-nums opacity-70">
                      {formatShortTime(run.createdAt)}
                    </td>
                    <td className="px-5 py-2.5">
                      <div className="flex items-center justify-end gap-1.5">
                        {run.status === 'awaiting_approval' ? (
                          <EsdpActionButton
                            variant="primary"
                            loading={busyKey === run.id}
                            onClick={() => void handleRunAction(run.id, 'approve')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve Gate
                          </EsdpActionButton>
                        ) : run.status === 'running' || run.status === 'queued' ? (
                          <EsdpActionButton
                            loading={busyKey === run.id}
                            onClick={() => void handleRunAction(run.id, 'advance')}
                          >
                            Advance
                          </EsdpActionButton>
                        ) : (
                          <span className="text-[11px] opacity-50">{humanizeToken(run.status)}</span>
                        )}
                      </div>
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
