import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  XCircle,
} from '@/src/valdevra/iconsReact';
import {
  WORKFLOW_STAGE_BLUEPRINTS,
  type EsdpWorkflowRun,
  type WorkflowTemplateId,
} from '@/src/core/esdpTypes';
import {
  advanceEsdpWorkflow,
  createEsdpWorkflow,
  fetchEsdpWorkflows,
} from '@/src/core/esdpClient';
import { useValdevraStore } from '@/src/core/store';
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

export function EsdpWorkflowsView() {
  const { snapshot } = useValdevraStore();
  const projects = useMemo(() => snapshot?.projects ?? [], [snapshot?.projects]);

  const [projectFilter, setProjectFilter] = useState('');
  const [runs, setRuns] = useState<EsdpWorkflowRun[]>([]);
  const [templates, setTemplates] = useState<WorkflowTemplateId[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [createProjectId, setCreateProjectId] = useState('');
  const effectiveCreateProjectId = createProjectId || projects[0]?.id || '';
  const [templateId, setTemplateId] = useState<WorkflowTemplateId>('project_initialization');
  const [title, setTitle] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEsdpWorkflows(projectFilter || undefined);
      setRuns(res.workflows);
      setTemplates(res.templates);
      if (res.templates.length > 0 && !res.templates.includes(templateId)) {
        setTemplateId(res.templates[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workflows.');
    } finally {
      setLoading(false);
    }
  }, [projectFilter, templateId]);

  useEffect(() => {
    let cancelled = false;
    void fetchEsdpWorkflows(projectFilter || undefined)
      .then((res) => {
        if (cancelled) return;
        setRuns(res.workflows);
        setTemplates(res.templates);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load workflows.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectFilter]);

  const handleLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveCreateProjectId) return;
    setCreating(true);
    setError(null);
    try {
      await createEsdpWorkflow({
        projectId: effectiveCreateProjectId,
        templateId,
        title: title.trim() || undefined,
      });
      setTitle('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start workflow.');
    } finally {
      setCreating(false);
    }
  };

  const handleAction = async (
    runId: string,
    action: 'advance' | 'approve' | 'fail' | 'cancel' | 'retry'
  ) => {
    setBusyId(runId);
    setError(null);
    try {
      await advanceEsdpWorkflow(runId, { action });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Workflow action "${action}" failed.`);
    } finally {
      setBusyId(null);
    }
  };

  const projectName = (id: string) =>
    projects.find((p) => p.id === id)?.name ?? id;

  return (
    <div className="space-y-6">
      <EsdpPageHeader
        eyebrow="Automation & Delivery"
        title="Workflow Orchestration"
        description="Run structured project workflows with stage tracking, approval gates, failure handling, and retries. Workflows record orchestration state and audit history without executing unverified external runners."
        actions={
          <EsdpActionButton onClick={() => void load()} loading={loading}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </EsdpActionButton>
        }
      />

      {error ? <EsdpErrorNotice message={error} onRetry={() => void load()} /> : null}

      <form
        onSubmit={(e) => void handleLaunch(e)}
        className="rounded-xl border p-5 space-y-3"
        style={cardSurfaceStyle}
      >
        <h2 className="text-sm font-semibold">Launch Workflow Run</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4 md:items-end">
          <div className="space-y-1">
            <label className="block text-[11px] font-medium opacity-70">Target project</label>
            <select
              value={effectiveCreateProjectId}
              onChange={(e) => setCreateProjectId(e.target.value)}
              className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
              style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              required
            >
              {projects.length === 0 ? <option value="">No projects</option> : null}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-medium opacity-70">Workflow template</label>
            <select
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value as WorkflowTemplateId)}
              className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
              style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
            >
              {templates.map((tpl) => {
                const hasGate = (WORKFLOW_STAGE_BLUEPRINTS[tpl] ?? []).some((s) => s.requiresApproval);
                return (
                  <option key={tpl} value={tpl}>
                    {humanizeToken(tpl)}
                    {hasGate ? ' (Approval Gate)' : ''}
                  </option>
                );
              })}
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-medium opacity-70">Run title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Optional custom title"
              className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
              style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
            />
          </div>
          <div className="flex justify-end md:justify-start">
            <EsdpActionButton
              type="submit"
              variant="primary"
              loading={creating}
              disabled={!effectiveCreateProjectId}
            >
              <Plus className="h-3.5 w-3.5" />
              Start Workflow
            </EsdpActionButton>
          </div>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          <span className="opacity-70">Filter project:</span>
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="rounded-lg border px-2.5 py-1.5 text-xs bg-transparent"
            style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
          >
            <option value="">All accessible projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <span className="text-xs opacity-65 tabular-nums">{runs.length} run(s)</span>
      </div>

      {loading && runs.length === 0 ? (
        <EsdpLoadingState label="Loading workflow runs…" />
      ) : runs.length === 0 ? (
        <div className="rounded-xl border p-8 text-center text-sm opacity-70" style={cardSurfaceStyle}>
          No workflow runs recorded yet. Launch a template above to begin tracking delivery stages.
        </div>
      ) : (
        <div className="space-y-3">
          {runs.map((run) => {
            const isBusy = busyId === run.id;
            const activeStage = run.stages.find((s) => s.status === 'running' || s.status === 'awaiting_approval');
            const canAdvance = run.status === 'running' || run.status === 'queued';
            const canApprove = run.status === 'awaiting_approval';
            const canRetry = run.status === 'failed' || run.status === 'cancelled';

            return (
              <article key={run.id} className="rounded-xl border p-5 space-y-3" style={cardSurfaceStyle}>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold">{humanizeToken(run.title)}</span>
                      <span className="opacity-40">·</span>
                      <span className={`text-xs font-semibold ${statusTextTone(run.status)}`}>
                        {humanizeToken(run.status)}
                      </span>
                    </div>
                    <p className="text-xs opacity-70 tabular-nums">
                      Project: <span className="font-medium">{projectName(run.projectId)}</span>
                      {' · '}
                      Template: {humanizeToken(run.templateId)}
                      {' · '}
                      Started {formatShortTime(run.createdAt)} by {run.triggeredBy}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {canApprove ? (
                      <EsdpActionButton
                        variant="primary"
                        loading={isBusy}
                        onClick={() => void handleAction(run.id, 'approve')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve Gate
                      </EsdpActionButton>
                    ) : null}
                    {canAdvance ? (
                      <EsdpActionButton
                        variant="primary"
                        loading={isBusy}
                        onClick={() => void handleAction(run.id, 'advance')}
                      >
                        <Play className="h-3.5 w-3.5" />
                        Advance
                      </EsdpActionButton>
                    ) : null}
                    {canAdvance || canApprove ? (
                      <>
                        <EsdpActionButton
                          variant="danger"
                          loading={isBusy}
                          onClick={() => void handleAction(run.id, 'fail')}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Fail
                        </EsdpActionButton>
                        <EsdpActionButton
                          loading={isBusy}
                          onClick={() => void handleAction(run.id, 'cancel')}
                        >
                          Cancel
                        </EsdpActionButton>
                      </>
                    ) : null}
                    {canRetry ? (
                      <EsdpActionButton
                        loading={isBusy}
                        onClick={() => void handleAction(run.id, 'retry')}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Retry
                      </EsdpActionButton>
                    ) : null}
                  </div>
                </div>

                <div
                  className="grid grid-cols-1 gap-2 border-t pt-3 sm:grid-cols-2 lg:grid-cols-4"
                  style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
                >
                  {run.stages.map((stage, idx) => (
                    <div key={stage.id} className="text-xs space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="tabular-nums opacity-50">{idx + 1}.</span>
                        <span className={stage.id === activeStage?.id ? 'font-semibold' : 'opacity-85'}>
                          {stage.name}
                        </span>
                      </div>
                      <p className={`pl-4 text-[11px] font-medium ${statusTextTone(stage.status)}`}>
                        {humanizeToken(stage.status)}
                        {stage.requiresApproval ? ' · approval required' : ''}
                      </p>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
