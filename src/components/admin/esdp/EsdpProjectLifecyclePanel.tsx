import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Copy,
  Download,
  RefreshCw,
  Save,
  ShieldCheck,
} from '@/src/valdevra/iconsReact';
import {
  ALLOWED_LIFECYCLE_TRANSITIONS,
  PROJECT_LIFECYCLE_LABELS,
  type EsdpProjectIsolationReport,
  type EsdpProjectRegistryMeta,
  type ProjectLifecycleState,
} from '@/src/core/esdpTypes';
import {
  duplicateEsdpProject,
  exportEsdpProject,
  fetchEsdpProjectRegistry,
  transitionEsdpProjectLifecycle,
  updateEsdpProjectRegistry,
  verifyEsdpProjectIsolation,
} from '@/src/core/esdpClient';
import { useValdevraRouter } from '@/src/core/navigation';
import { cmsRoutes } from '@/src/core/routes';
import {
  EsdpActionButton,
  cardSurfaceStyle,
  formatShortTime,
  humanizeToken,
  statusTextTone,
} from './EsdpUiPrimitives';

interface EsdpProjectLifecyclePanelProps {
  projectId: string;
}

export function EsdpProjectLifecyclePanel({ projectId }: EsdpProjectLifecyclePanelProps) {
  const router = useValdevraRouter();
  const [registry, setRegistry] = useState<EsdpProjectRegistryMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [nextState, setNextState] = useState<ProjectLifecycleState | ''>('');
  const [reason, setReason] = useState('');
  const [approved, setApproved] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [dupOpen, setDupOpen] = useState(false);
  const [dupName, setDupName] = useState('');
  const [dupSlug, setDupSlug] = useState('');
  const [duplicating, setDuplicating] = useState(false);

  const [metaOpen, setMetaOpen] = useState(false);
  const [metaVersion, setMetaVersion] = useState('');
  const [metaRepoUrl, setMetaRepoUrl] = useState('');
  const [metaBranch, setMetaBranch] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  const [verifying, setVerifying] = useState(false);
  const [isolationReport, setIsolationReport] = useState<EsdpProjectIsolationReport | null>(null);
  const [exporting, setExporting] = useState(false);

  const syncMetaDraft = useCallback((reg: EsdpProjectRegistryMeta) => {
    setMetaVersion(reg.version || '');
    setMetaRepoUrl(reg.repositoryUrl || '');
    setMetaBranch(reg.defaultBranch || '');
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchEsdpProjectRegistry(projectId);
      setRegistry(data.registry);
      syncMetaDraft(data.registry);
      const options = ALLOWED_LIFECYCLE_TRANSITIONS[data.registry.lifecycleState] ?? [];
      setNextState(options[0] ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load lifecycle metadata.');
    } finally {
      setLoading(false);
    }
  }, [projectId, syncMetaDraft]);

  useEffect(() => {
    let cancelled = false;
    void fetchEsdpProjectRegistry(projectId)
      .then((data) => {
        if (cancelled) return;
        setRegistry(data.registry);
        syncMetaDraft(data.registry);
        const options = ALLOWED_LIFECYCLE_TRANSITIONS[data.registry.lifecycleState] ?? [];
        setNextState(options[0] ?? '');
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load lifecycle metadata.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, syncMetaDraft]);

  const handleTransition = async () => {
    if (!nextState) return;
    setTransitioning(true);
    setFeedback(null);
    try {
      const res = await transitionEsdpProjectLifecycle(projectId, {
        nextState,
        reason: reason.trim() || undefined,
        approved,
      });
      setRegistry(res.registry);
      const nextOpts = ALLOWED_LIFECYCLE_TRANSITIONS[res.registry.lifecycleState] ?? [];
      setNextState(nextOpts[0] ?? '');
      setReason('');
      setApproved(false);
      setFeedback({
        kind: 'ok',
        text: `Lifecycle moved to ${PROJECT_LIFECYCLE_LABELS[res.registry.lifecycleState]}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Lifecycle transition rejected.',
      });
    } finally {
      setTransitioning(false);
    }
  };

  const handleDuplicate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dupName.trim() || !dupSlug.trim()) return;
    setDuplicating(true);
    setFeedback(null);
    try {
      const res = await duplicateEsdpProject(projectId, {
        name: dupName.trim(),
        slug: dupSlug.trim().toLowerCase(),
      });
      setDupOpen(false);
      setDupName('');
      setDupSlug('');
      setFeedback({
        kind: 'ok',
        text: `Created independent copy "${res.project.name}" (${res.copiedFiles} files copied, zero secrets copied).`,
      });
      router.push(cmsRoutes.project(res.project.id));
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Project duplication failed.',
      });
    } finally {
      setDuplicating(false);
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMeta(true);
    setFeedback(null);
    try {
      const res = await updateEsdpProjectRegistry(projectId, {
        version: metaVersion.trim() || undefined,
        repositoryUrl: metaRepoUrl.trim(),
        defaultBranch: metaBranch.trim() || undefined,
      });
      setRegistry(res.registry);
      syncMetaDraft(res.registry);
      setMetaOpen(false);
      setFeedback({ kind: 'ok', text: 'Project registry metadata saved.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to update registry metadata.',
      });
    } finally {
      setSavingMeta(false);
    }
  };

  const handleVerifyIsolation = async () => {
    setVerifying(true);
    setFeedback(null);
    try {
      const res = await verifyEsdpProjectIsolation(projectId);
      setIsolationReport(res.report);
      setFeedback({
        kind: res.report.status === 'failed' ? 'err' : 'ok',
        text: `Isolation scan: ${humanizeToken(res.report.status)} (${res.report.findings.length} finding${res.report.findings.length === 1 ? '' : 's'}).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Isolation verification failed.',
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    setFeedback(null);
    try {
      const res = await exportEsdpProject(projectId);
      const blob = new Blob([JSON.stringify(res.bundle, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${projectId}-esdp-export.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setFeedback({
        kind: 'ok',
        text: `Exported safe manifest (${res.bundle.fileInventory.length} files hashed, zero secrets included).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Project export failed.',
      });
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <section className="rounded-xl border p-5" style={cardSurfaceStyle}>
        <div className="flex items-center gap-2 text-xs opacity-70">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          <span>Loading enterprise lifecycle & isolation metadata…</span>
        </div>
      </section>
    );
  }

  if (error || !registry) {
    return (
      <section className="rounded-xl border p-5" style={cardSurfaceStyle}>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="opacity-75">
            {error ?? 'Sign in to manage enterprise lifecycle and project duplication.'}
          </span>
          <EsdpActionButton onClick={() => void load()}>Retry</EsdpActionButton>
        </div>
      </section>
    );
  }

  const allowedTargets = ALLOWED_LIFECYCLE_TRANSITIONS[registry.lifecycleState] ?? [];
  const needsApproval = nextState === 'released';
  const lastEvent = registry.transitionHistory[0];

  return (
    <section className="rounded-xl border p-5 space-y-4" style={cardSurfaceStyle}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <ShieldCheck className="h-4 w-4 opacity-70" />
            <span className="font-semibold">Enterprise Lifecycle & Isolation</span>
            <span className="opacity-40">·</span>
            <span className={`font-semibold ${statusTextTone(registry.lifecycleState)}`}>
              {PROJECT_LIFECYCLE_LABELS[registry.lifecycleState]}
            </span>
          </div>
          <p className="text-xs opacity-70">
            Stack: <span className="font-medium">{humanizeToken(registry.technology.category)}</span>
            {registry.technology.frameworks.length > 0
              ? ` (${registry.technology.frameworks.join(', ')})`
              : ''}
            {' · '}
            Version: <span className="font-mono">{registry.version}</span>
            {' · '}
            Isolation: Logical single-process confinement (not OS container)
            {registry.duplicatedFromProjectId ? ` · Duplicated from ${registry.duplicatedFromProjectId}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <EsdpActionButton loading={verifying} onClick={() => void handleVerifyIsolation()}>
            <ShieldCheck className="h-3.5 w-3.5" />
            Verify Isolation
          </EsdpActionButton>
          <EsdpActionButton loading={exporting} onClick={() => void handleExport()}>
            <Download className="h-3.5 w-3.5" />
            Export Manifest
          </EsdpActionButton>
          <EsdpActionButton onClick={() => { setMetaOpen((v) => !v); setDupOpen(false); }}>
            <Save className="h-3.5 w-3.5" />
            Registry Meta
          </EsdpActionButton>
          <EsdpActionButton onClick={() => { setDupOpen((v) => !v); setMetaOpen(false); }}>
            <Copy className="h-3.5 w-3.5" />
            Duplicate
          </EsdpActionButton>
          <EsdpActionButton onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </EsdpActionButton>
        </div>
      </div>

      {feedback ? (
        <p
          className={`text-xs font-medium ${
            feedback.kind === 'ok'
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-rose-700 dark:text-rose-400'
          }`}
        >
          {feedback.text}
        </p>
      ) : null}

      {allowedTargets.length > 0 ? (
        <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
          <label className="text-xs opacity-70 shrink-0">Transition to</label>
          <select
            value={nextState}
            onChange={(e) => setNextState(e.target.value as ProjectLifecycleState)}
            className="rounded-lg border px-2.5 py-1.5 text-xs bg-transparent"
            style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
          >
            {allowedTargets.map((state) => (
              <option key={state} value={state}>
                {PROJECT_LIFECYCLE_LABELS[state]}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason or note (optional)"
            className="min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs bg-transparent"
            style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
          />
          {needsApproval ? (
            <label className="inline-flex items-center gap-1.5 text-xs opacity-80 whitespace-nowrap shrink-0 cursor-pointer">
              <input
                type="checkbox"
                checked={approved}
                onChange={(e) => setApproved(e.target.checked)}
              />
              Release approved
            </label>
          ) : null}
          <EsdpActionButton
            variant="primary"
            loading={transitioning}
            disabled={!nextState}
            onClick={() => void handleTransition()}
          >
            Apply
            <ArrowRight className="h-3.5 w-3.5" />
          </EsdpActionButton>
        </div>
      ) : (
        <p className="border-t pt-3 text-xs opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
          No further lifecycle transitions available from this state.
        </p>
      )}

      {dupOpen ? (
        <form
          onSubmit={(e) => void handleDuplicate(e)}
          className="border-t pt-3 grid grid-cols-1 gap-2 sm:grid-cols-4 sm:items-end"
          style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
        >
          <div className="space-y-1 sm:col-span-1">
            <label className="block text-[11px] font-medium opacity-70">New project name</label>
            <input
              type="text"
              required
              value={dupName}
              onChange={(e) => {
                const v = e.target.value;
                setDupName(v);
                if (!dupSlug) {
                  setDupSlug(
                    v
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/^-|-$/g, '')
                      .slice(0, 48)
                  );
                }
              }}
              placeholder="Portal Clone"
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs bg-transparent"
              style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
            />
          </div>
          <div className="space-y-1 sm:col-span-1">
            <label className="block text-[11px] font-medium opacity-70">Unique slug</label>
            <input
              type="text"
              required
              value={dupSlug}
              onChange={(e) => setDupSlug(e.target.value)}
              placeholder="portal-clone"
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-mono bg-transparent"
              style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
            />
          </div>
          <div className="text-[11px] opacity-65 sm:col-span-1 pb-1.5">
            Creates a new project ID and copies workspace files only. Secrets and API keys are never copied.
          </div>
          <div className="flex items-center gap-2 sm:justify-end">
            <EsdpActionButton onClick={() => setDupOpen(false)}>Cancel</EsdpActionButton>
            <EsdpActionButton type="submit" variant="primary" loading={duplicating}>
              Create Copy
            </EsdpActionButton>
          </div>
        </form>
      ) : null}

      {metaOpen ? (
        <form
          onSubmit={(e) => void handleSaveMeta(e)}
          className="border-t pt-3 grid grid-cols-1 gap-2 sm:grid-cols-4 sm:items-end"
          style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
        >
          <div className="space-y-1">
            <label className="block text-[11px] font-medium opacity-70">Version</label>
            <input
              type="text"
              value={metaVersion}
              onChange={(e) => setMetaVersion(e.target.value)}
              placeholder="1.0.0"
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-mono bg-transparent"
              style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-medium opacity-70">Repository URL</label>
            <input
              type="url"
              value={metaRepoUrl}
              onChange={(e) => setMetaRepoUrl(e.target.value)}
              placeholder="https://github.com/org/repo"
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs bg-transparent"
              style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-medium opacity-70">Default branch</label>
            <input
              type="text"
              value={metaBranch}
              onChange={(e) => setMetaBranch(e.target.value)}
              placeholder="main"
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-mono bg-transparent"
              style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
            />
          </div>
          <div className="flex items-center gap-2 sm:justify-end">
            <EsdpActionButton onClick={() => setMetaOpen(false)}>Cancel</EsdpActionButton>
            <EsdpActionButton type="submit" variant="primary" loading={savingMeta}>
              Save Meta
            </EsdpActionButton>
          </div>
        </form>
      ) : null}

      {isolationReport ? (
        <div
          className="border-t pt-3 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums"
          style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
        >
          <span>
            Last isolation scan:{' '}
            <span className={`font-semibold ${statusTextTone(isolationReport.status)}`}>
              {humanizeToken(isolationReport.status)}
            </span>
            {' · '}
            {isolationReport.scannedFiles} files scanned · {isolationReport.findings.length} finding
            {isolationReport.findings.length === 1 ? '' : 's'}
            {' · '}
            {formatShortTime(isolationReport.checkedAt)}
          </span>
          <button
            type="button"
            onClick={() => router.push(cmsRoutes.security())}
            className="text-xs font-medium opacity-75 hover:opacity-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Security Center →
          </button>
        </div>
      ) : null}

      {lastEvent ? (
        <div className="border-t pt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] opacity-65 tabular-nums" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
          <span>
            Last transition: {PROJECT_LIFECYCLE_LABELS[lastEvent.to]} ·{' '}
            {formatShortTime(lastEvent.timestamp)}
          </span>
          <span>by {lastEvent.actorId}</span>
        </div>
      ) : null}
    </section>
  );
}
