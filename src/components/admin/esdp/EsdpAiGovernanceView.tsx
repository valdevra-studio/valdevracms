import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw } from '@/src/valdevra/iconsReact';
import type {
  AiOperationLifecycleState,
  EsdpAiOperationRecord,
} from '@/src/core/esdpTypes';
import {
  createEsdpAiOperation,
  fetchEsdpAiOperations,
  transitionEsdpAiOperation,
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
  mutedSurfaceStyle,
  statusTextTone,
} from './EsdpUiPrimitives';

const TASK_TYPES: EsdpAiOperationRecord['taskType'][] = [
  'architecture_analysis',
  'source_analysis',
  'code_generation',
  'refactoring',
  'dependency_analysis',
  'test_generation',
  'documentation',
  'security_analysis',
  'source_reconstruction',
];

const NEXT_STATUS_MAP: Record<AiOperationLifecycleState, AiOperationLifecycleState[]> = {
  planned: ['authorized', 'rejected'],
  authorized: ['completed', 'rejected', 'rolled_back'],
  completed: ['rolled_back'],
  rejected: [],
  rolled_back: [],
};

export function EsdpAiGovernanceView() {
  const { snapshot } = useValdevraStore();
  const projects = useMemo(() => snapshot?.projects ?? [], [snapshot?.projects]);

  const [items, setItems] = useState<EsdpAiOperationRecord[]>([]);
  const [executionMode, setExecutionMode] = useState('governance-ledger-only');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const [projectId, setProjectId] = useState('');
  const effectiveProjectId = projectId || projects[0]?.id || '';
  const [taskTitle, setTaskTitle] = useState('');
  const [taskType, setTaskType] = useState<EsdpAiOperationRecord['taskType']>('source_analysis');
  const [readScope, setReadScope] = useState('src/');
  const [writeScope, setWriteScope] = useState('');
  const [planSummary, setPlanSummary] = useState('');
  const [rollbackRef, setRollbackRef] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEsdpAiOperations();
      setItems(res.operations);
      setExecutionMode(res.executionMode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load AI governance ledger.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchEsdpAiOperations()
      .then((res) => {
        if (cancelled) return;
        setItems(res.operations);
        setExecutionMode(res.executionMode);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load AI governance ledger.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveProjectId || !taskTitle.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await createEsdpAiOperation({
        projectId: effectiveProjectId,
        taskTitle: taskTitle.trim(),
        taskType,
        readScope: readScope
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        writeScope: writeScope
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        planSummary: planSummary.trim() || undefined,
        rollbackRef: rollbackRef.trim() || undefined,
      });
      setTaskTitle('');
      setPlanSummary('');
      setRollbackRef('');
      setFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to plan AI operation.');
    } finally {
      setSaving(false);
    }
  };

  const handleTransition = async (opId: string, status: AiOperationLifecycleState) => {
    setError(null);
    try {
      await transitionEsdpAiOperation(opId, { status });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transition failed.');
    }
  };

  return (
    <div className="space-y-6">
      <EsdpPageHeader
        eyebrow="AI Engineering Governance"
        title="AI Operations & Scope Ledger"
        description="Declare explicit project boundaries and read/write path scopes for engineering changes before authorizing, verifying, rejecting, or rolling back operations."
        actions={
          <>
            <EsdpActionButton onClick={() => void load()} loading={loading}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </EsdpActionButton>
            <EsdpActionButton variant="primary" onClick={() => setFormOpen((v) => !v)}>
              <Plus className="h-3.5 w-3.5" />
              Plan Operation
            </EsdpActionButton>
          </>
        }
      />

      <div className="rounded-lg border px-4 py-3 text-xs opacity-80" style={mutedSurfaceStyle}>
        Execution mode: <span className="font-mono font-semibold">{executionMode}</span>. This workspace records authorization, path confinement, verification notes, and rollback references — it does not fabricate model outputs. Path traversal segments (<code className="font-mono">..</code>) and absolute paths are rejected server-side.
      </div>

      {error ? <EsdpErrorNotice message={error} onRetry={() => void load()} /> : null}

      {formOpen ? (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="rounded-xl border p-5 space-y-3"
          style={cardSurfaceStyle}
        >
          <h2 className="text-sm font-semibold">Plan Scoped Engineering Operation</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Target project</label>
              <select
                required
                value={effectiveProjectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Task type</label>
              <select
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as EsdpAiOperationRecord['taskType'])}
                className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              >
                {TASK_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {humanizeToken(t)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Task title</label>
              <input
                type="text"
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Validate API route input guards"
                className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Rollback ref (optional)</label>
              <input
                type="text"
                value={rollbackRef}
                onChange={(e) => setRollbackRef(e.target.value)}
                placeholder="backup-id or tag"
                className="w-full rounded-lg border px-2.5 py-2 text-xs font-mono bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Read scope paths (comma-sep)</label>
              <input
                type="text"
                value={readScope}
                onChange={(e) => setReadScope(e.target.value)}
                placeholder="src/, docs/"
                className="w-full rounded-lg border px-2.5 py-2 text-xs font-mono bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Write scope paths (comma-sep)</label>
              <input
                type="text"
                value={writeScope}
                onChange={(e) => setWriteScope(e.target.value)}
                placeholder="src/routes/"
                className="w-full rounded-lg border px-2.5 py-2 text-xs font-mono bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Plan summary</label>
              <input
                type="text"
                value={planSummary}
                onChange={(e) => setPlanSummary(e.target.value)}
                placeholder="Expected changes and verification checks"
                className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <EsdpActionButton onClick={() => setFormOpen(false)}>Cancel</EsdpActionButton>
            <EsdpActionButton type="submit" variant="primary" loading={saving}>
              Create Plan
            </EsdpActionButton>
          </div>
        </form>
      ) : null}

      {loading && items.length === 0 ? (
        <EsdpLoadingState label="Loading AI governance operations…" />
      ) : items.length === 0 ? (
        <div className="rounded-xl border p-8 text-center text-sm opacity-70" style={cardSurfaceStyle}>
          No scoped AI operations recorded yet.
        </div>
      ) : (
        <section className="rounded-xl border overflow-hidden" style={cardSurfaceStyle}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                  <th className="px-5 py-2.5 font-medium">Operation</th>
                  <th className="px-4 py-2.5 font-medium">Project</th>
                  <th className="px-4 py-2.5 font-medium">Read / Write Scope</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Updated</th>
                  <th className="px-5 py-2.5 font-medium text-right">Transitions</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                {items.map((op) => {
                  const nextStates = NEXT_STATUS_MAP[op.status] ?? [];
                  return (
                    <tr key={op.id}>
                      <td className="px-5 py-3">
                        <p className="font-medium">{op.taskTitle}</p>
                        <p className="text-[11px] opacity-65">
                          {humanizeToken(op.taskType)}
                          {op.rollbackRef ? ` · rollback: ${op.rollbackRef}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] whitespace-nowrap">{op.projectId}</td>
                      <td className="px-4 py-3 font-mono text-[11px] opacity-80">
                        <div>R: {op.readScope.length > 0 ? op.readScope.join(', ') : '—'}</div>
                        <div>W: {op.writeScope.length > 0 ? op.writeScope.join(', ') : '—'}</div>
                      </td>
                      <td className={`px-4 py-3 whitespace-nowrap font-medium ${statusTextTone(op.status)}`}>
                        {humanizeToken(op.status)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums opacity-70">
                        {formatShortTime(op.updatedAt)}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {nextStates.length === 0 ? (
                            <span className="text-[11px] opacity-50">Terminal</span>
                          ) : (
                            nextStates.map((st) => (
                              <EsdpActionButton
                                key={st}
                                variant={st === 'authorized' || st === 'completed' ? 'primary' : st === 'rejected' ? 'danger' : 'secondary'}
                                onClick={() => void handleTransition(op.id, st)}
                              >
                                {humanizeToken(st)}
                              </EsdpActionButton>
                            ))
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
