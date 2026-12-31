import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Eye,
  FolderOpen,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from '@/src/valdevra/iconsReact';
import {
  buildInternalProjectIR,
  pickAndReadDirectoryReadOnly,
  supportsDirectoryPicker,
  validateInternalProjectIR,
  type IRFileRecord,
} from '@/src/core/projectReconstructionEngine';
import {
  SECURITY_DISCLAIMER,
  type FileSecurityReport,
  type SecurityClassification,
  type SecurityInspectionReport,
} from '@/src/core/projectReconstructionSecurity';
import {
  createReconstructionSession,
  deleteReconstructionSession,
  executeProjectReconstruction,
  fetchReconstructionFileDetail,
  fetchReconstructionManifest,
  fetchReconstructionSession,
  fetchReconstructionSessions,
  previewProjectReconstruction,
  readLocalProjectReadOnly,
  verifyProjectReconstruction,
  type ReconstructionEngineManifest,
  type ReconstructionIRSummary,
  type ReconstructionPreviewResponse,
  type ReconstructionSessionSummary,
  type ReconstructionVerificationReport,
} from '@/src/core/projectReconstructionClient';
import type { SourceConflictStrategy } from '@/src/core/projectSourceValidation';

interface ProjectReconstructionTabProps {
  projectId: string;
  onReconstructed: () => void;
  onNavigateTab: (tab: 'files' | 'backups') => void;
}

type StageId = 'read' | 'ir' | 'security' | 'verify';

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function classBadge(cls: SecurityClassification): { label: string; style: string } {
  switch (cls) {
    case 'approved':
      return { label: 'Approved', style: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200' };
    case 'approved_with_warnings':
      return { label: 'Warnings', style: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200' };
    case 'requires_manual_review':
      return { label: 'Manual Review', style: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200' };
    case 'suspicious':
      return { label: 'Suspicious', style: 'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-200' };
    case 'blocked':
      return { label: 'Blocked', style: 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200' };
    case 'unsupported':
      return { label: 'Unsupported', style: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300' };
  }
}

export function ProjectReconstructionTab({
  projectId,
  onReconstructed,
  onNavigateTab,
}: ProjectReconstructionTabProps) {
  const [localSourcePath, setLocalSourcePath] = useState('');

  const [manifest, setManifest] = useState<ReconstructionEngineManifest | null>(null);
  const [sessions, setSessions] = useState<ReconstructionSessionSummary[]>([]);
  const [activeSession, setActiveSession] = useState<ReconstructionSessionSummary | null>(null);
  const [irSummary, setIrSummary] = useState<ReconstructionIRSummary | null>(null);
  const [securityReport, setSecurityReport] = useState<SecurityInspectionReport | null>(null);
  const [verificationReport, setVerificationReport] = useState<ReconstructionVerificationReport | null>(null);
  const [validationWarnings, setValidationWarnings] = useState<string[]>([]);

  const [stage, setStage] = useState<StageId>('read');
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Approval & filtering state
  const [filterClass, setFilterClass] = useState<'all' | SecurityClassification>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [approvedManualPaths, setApprovedManualPaths] = useState<Set<string>>(new Set());
  const [excludedPaths, setExcludedPaths] = useState<Set<string>>(new Set());
  const [rejectedDeps, setRejectedDeps] = useState<Set<string>>(new Set());
  const [destinationPrefix, setDestinationPrefix] = useState('');
  const [conflictStrategy, setConflictStrategy] = useState<SourceConflictStrategy>('preserve-existing');
  const [dryRunPreview, setDryRunPreview] = useState<ReconstructionPreviewResponse | null>(null);
  const [outcomeStatusFilter, setOutcomeStatusFilter] = useState<string>('all');

  // File inspector state
  const [inspectedFile, setInspectedFile] = useState<{
    file: IRFileRecord & { contentTruncated?: boolean };
    security: FileSecurityReport | null;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const [mRes, sRes] = await Promise.all([
        fetchReconstructionManifest(projectId),
        fetchReconstructionSessions(projectId),
      ]);
      if (cancelled) return;
      if (mRes.ok) setManifest(mRes.engine);
      if (sRes.ok) setSessions(sRes.sessions);
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const refreshSessions = async () => {
    const sRes = await fetchReconstructionSessions(projectId);
    if (sRes.ok) setSessions(sRes.sessions);
  };

  const applySessionPayload = (payload: {
    session: ReconstructionSessionSummary;
    irSummary: ReconstructionIRSummary;
    securityReport: SecurityInspectionReport;
    verificationReport?: ReconstructionVerificationReport | null;
    validationWarnings?: string[];
  }) => {
    setActiveSession(payload.session);
    setIrSummary(payload.irSummary);
    setSecurityReport(payload.securityReport);
    setVerificationReport(payload.verificationReport ?? null);
    setValidationWarnings(payload.validationWarnings ?? []);
    setApprovedManualPaths(new Set(payload.session.approvedPaths));
    setExcludedPaths(new Set(payload.session.excludedPaths));
    setRejectedDeps(new Set(payload.session.rejectedDependencies));
    setDestinationPrefix(payload.session.destinationPrefix || '');
    setConflictStrategy(payload.session.conflictStrategy || 'preserve-existing');
    setDryRunPreview(null);
    setOutcomeStatusFilter('all');
    setInspectedFile(null);
    setStage(payload.verificationReport ? 'verify' : 'security');
  };

  const ingestDiscoveredFiles = async (
    rawFiles: Awaited<ReturnType<typeof pickAndReadDirectoryReadOnly>>['files'],
    sourceName: string,
    stripCommonRoot: boolean,
    skippedReadErrors: Array<{ path: string; reason: string }> = []
  ) => {
    setProgressText('Converting discovered source files into internal JSON representation…');
    const ir = buildInternalProjectIR(rawFiles, { sourceName, stripCommonRoot, skippedReadErrors });
    const localCheck = validateInternalProjectIR(ir);
    if (!localCheck.ok) {
      setNotice({
        kind: 'err',
        text: `Internal JSON validation failed: ${localCheck.errors.join(' ')}`,
      });
      setProgressText('');
      return;
    }
    setProgressText(`Inspecting ${ir.files.length} file(s) inside project security boundary…`);
    const res = await createReconstructionSession(projectId, ir);
    setProgressText('');
    if (!res.ok) {
      setNotice({ kind: 'err', text: res.error });
      return;
    }
    applySessionPayload({
      session: res.session,
      irSummary: res.irSummary,
      securityReport: res.securityReport,
      validationWarnings: res.validationWarnings,
      verificationReport: null,
    });
    setNotice({
      kind: 'ok',
      text: `Read ${ir.files.length} file(s) in read-only mode (0 files uploaded, 0 external JSON imported), converted to internal JSON, and completed static security inspection. No project files were modified yet.`,
    });
    await refreshSessions();
  };

  const handleReadLocalPath = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = localSourcePath.trim();
    if (!target) return;
    setNotice(null);
    setBusy(true);
    setProgressText('Reading local directory strictly read-only and generating internal JSON inside this project…');
    try {
      const res = await readLocalProjectReadOnly(projectId, target);
      if (!res.ok) {
        setNotice({ kind: 'err', text: res.error });
        return;
      }
      applySessionPayload({
        session: res.session,
        irSummary: res.irSummary,
        securityReport: res.securityReport,
        validationWarnings: res.validationWarnings,
        verificationReport: null,
      });
      setNotice({
        kind: 'ok',
        text: `Read ${res.irSummary.totals.fileCount} file(s) directly from disk in read-only mode (0 bytes uploaded, 0 external JSON imported). Static security inspection complete.`,
      });
      await refreshSessions();
    } finally {
      setBusy(false);
      setProgressText('');
    }
  };

  const handlePickNativeDirectory = async () => {
    setNotice(null);
    setBusy(true);
    try {
      setProgressText('Opening read-only directory handle…');
      const { sourceName, files, skippedReadErrors } = await pickAndReadDirectoryReadOnly({
        onProgress: (count, currentPath) => {
          setProgressText(`Reading (${count}): ${currentPath}`);
        },
      });
      if (files.length === 0) {
        setNotice({ kind: 'err', text: 'Selected directory contained no readable files.' });
        return;
      }
      await ingestDiscoveredFiles(files, sourceName, false, skippedReadErrors);
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setNotice({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Unable to read selected directory.',
        });
      }
    } finally {
      setBusy(false);
      setProgressText('');
    }
  };

  const handleOpenSession = async (sessionId: string) => {
    setNotice(null);
    setBusy(true);
    const res = await fetchReconstructionSession(projectId, sessionId);
    setBusy(false);
    if (!res.ok) {
      setNotice({ kind: 'err', text: res.error });
      return;
    }
    applySessionPayload(res);
  };

  const handleInspectFile = async (relPath: string) => {
    if (!activeSession) return;
    setNotice(null);
    const res = await fetchReconstructionFileDetail(projectId, activeSession.id, relPath);
    if (!res.ok) {
      setNotice({ kind: 'err', text: res.error });
      return;
    }
    setInspectedFile({ file: res.file, security: res.security });
  };

  const handlePreviewImpact = async () => {
    if (!activeSession) return;
    setNotice(null);
    setBusy(true);
    setProgressText('Computing read-only preflight dry-run against project workspace…');
    const res = await previewProjectReconstruction(projectId, activeSession.id, {
      approvedPaths: Array.from(approvedManualPaths),
      excludedPaths: Array.from(excludedPaths),
      rejectedDependencies: Array.from(rejectedDeps),
      destinationPrefix: destinationPrefix.trim(),
      conflictStrategy,
    });
    setBusy(false);
    setProgressText('');
    if (!res.ok) {
      setNotice({ kind: 'err', text: res.error });
      return;
    }
    setDryRunPreview(res);
    setNotice({
      kind: res.willAbortOnConflict ? 'err' : 'ok',
      text: res.willAbortOnConflict
        ? `Dry-run aborted prediction: ${res.conflicts.length} conflicting file(s) under fail-on-conflict strategy. Zero files were written.`
        : `Dry-run complete (zero files written): ${res.summary.willCreate} create, ${res.summary.willUpdate} update, ${res.summary.willPreserveExisting} preserved, ${res.summary.willBlock} blocked, ${res.summary.needsManualApproval} awaiting review.`,
    });
  };

  const handleDownloadReport = () => {
    if (!verificationReport) return;
    const blob = new Blob([JSON.stringify(verificationReport, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reconstruction-report-${verificationReport.sessionId}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleReconstruct = async () => {
    if (!activeSession) return;
    setNotice(null);
    setBusy(true);
    setProgressText('Reconstructing approved files strictly from internal JSON IR…');
    const res = await executeProjectReconstruction(projectId, activeSession.id, {
      approvedPaths: Array.from(approvedManualPaths),
      excludedPaths: Array.from(excludedPaths),
      rejectedDependencies: Array.from(rejectedDeps),
      destinationPrefix: destinationPrefix.trim(),
      conflictStrategy,
    });
    setBusy(false);
    setProgressText('');
    if (!res.ok) {
      setNotice({ kind: 'err', text: res.error });
      return;
    }
    setActiveSession(res.session);
    setVerificationReport(res.verificationReport);
    setDryRunPreview(null);
    setStage('verify');
    setNotice({
      kind: 'ok',
      text: res.verificationReport.exact100PercentFaithful
        ? `Exact 100% reconstruction verified: ${res.verificationReport.counts.reconstructedSuccessfully} file(s) match SHA-256 and line endings.`
        : `Reconstruction finished: ${res.verificationReport.counts.reconstructedSuccessfully} file(s) reconstructed faithfully, ${res.verificationReport.counts.couldNotReconstructFaithfully} file(s) skipped/blocked/altered.`,
    });
    await refreshSessions();
    onReconstructed();
  };

  const handleVerifyAgain = async () => {
    if (!activeSession) return;
    setNotice(null);
    setBusy(true);
    const res = await verifyProjectReconstruction(projectId, activeSession.id);
    setBusy(false);
    if (!res.ok) {
      setNotice({ kind: 'err', text: res.error });
      return;
    }
    setActiveSession(res.session);
    setVerificationReport(res.verificationReport);
    await refreshSessions();
  };

  const handleDeleteSession = async (sessionId: string) => {
    setNotice(null);
    setBusy(true);
    const res = await deleteReconstructionSession(projectId, sessionId);
    setBusy(false);
    if (!res.ok) {
      setNotice({ kind: 'err', text: res.error });
      return;
    }
    if (activeSession?.id === sessionId) {
      setActiveSession(null);
      setIrSummary(null);
      setSecurityReport(null);
      setVerificationReport(null);
      setValidationWarnings([]);
      setApprovedManualPaths(new Set());
      setExcludedPaths(new Set());
      setRejectedDeps(new Set());
      setFilterClass('all');
      setSearchQuery('');
      setDryRunPreview(null);
      setOutcomeStatusFilter('all');
      setInspectedFile(null);
      setStage('read');
    }
    await refreshSessions();
    setNotice({ kind: 'ok', text: 'Reconstruction session and its temporary internal JSON were removed.' });
  };

  const filteredSecurityFiles = useMemo(() => {
    if (!securityReport) return [];
    const q = searchQuery.trim().toLowerCase();
    return securityReport.files.filter((f) => {
      if (filterClass !== 'all' && f.classification !== filterClass) return false;
      if (!q) return true;
      if (f.path.toLowerCase().includes(q)) return true;
      return f.findings.some(
        (fd) =>
          fd.ruleId.toLowerCase().includes(q) ||
          fd.message.toLowerCase().includes(q) ||
          fd.category.toLowerCase().includes(q)
      );
    });
  }, [filterClass, searchQuery, securityReport]);

  const toggleManualApprove = (relPath: string) => {
    setApprovedManualPaths((prev) => {
      const next = new Set(prev);
      if (next.has(relPath)) next.delete(relPath);
      else next.add(relPath);
      return next;
    });
    setExcludedPaths((prev) => {
      const next = new Set(prev);
      next.delete(relPath);
      return next;
    });
    setDryRunPreview(null);
  };

  const toggleExclude = (relPath: string) => {
    setExcludedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(relPath)) next.delete(relPath);
      else next.add(relPath);
      return next;
    });
    setApprovedManualPaths((prev) => {
      const next = new Set(prev);
      next.delete(relPath);
      return next;
    });
    setDryRunPreview(null);
  };

  const toggleRejectDep = (pkgName: string) => {
    setRejectedDeps((prev) => {
      const next = new Set(prev);
      if (next.has(pkgName)) next.delete(pkgName);
      else next.add(pkgName);
      return next;
    });
    setDryRunPreview(null);
  };

  const bulkApproveVisibleReview = () => {
    setApprovedManualPaths((prev) => {
      const next = new Set(prev);
      for (const f of filteredSecurityFiles) {
        if (f.canReconstruct && f.requiresExplicitApproval) next.add(f.path);
      }
      return next;
    });
    setExcludedPaths((prev) => {
      const next = new Set(prev);
      for (const f of filteredSecurityFiles) {
        if (f.canReconstruct && f.requiresExplicitApproval) next.delete(f.path);
      }
      return next;
    });
    setDryRunPreview(null);
  };

  const bulkExcludeVisible = () => {
    setExcludedPaths((prev) => {
      const next = new Set(prev);
      for (const f of filteredSecurityFiles) {
        if (f.classification !== 'blocked' && f.classification !== 'unsupported') next.add(f.path);
      }
      return next;
    });
    setApprovedManualPaths((prev) => {
      const next = new Set(prev);
      for (const f of filteredSecurityFiles) next.delete(f.path);
      return next;
    });
    setDryRunPreview(null);
  };

  const resetManualDecisions = () => {
    setApprovedManualPaths(new Set());
    setExcludedPaths(new Set());
    setRejectedDeps(new Set());
    setDryRunPreview(null);
  };

  const filteredOutcomes = useMemo(() => {
    if (!verificationReport) return [];
    if (outcomeStatusFilter === 'all') return verificationReport.outcomes;
    return verificationReport.outcomes.filter((o) => o.status === outcomeStatusFilter);
  }, [outcomeStatusFilter, verificationReport]);

  const liveImpact = useMemo(() => {
    if (!securityReport) return null;
    let readyToWrite = 0;
    let pendingApproval = 0;
    let blocked = 0;
    let excluded = 0;
    let unsupported = 0;
    for (const f of securityReport.files) {
      if (f.classification === 'blocked') blocked++;
      else if (f.classification === 'unsupported') unsupported++;
      else if (excludedPaths.has(f.path)) excluded++;
      else if (f.requiresExplicitApproval && !approvedManualPaths.has(f.path)) pendingApproval++;
      else readyToWrite++;
    }
    return { readyToWrite, pendingApproval, blocked, excluded, unsupported };
  }, [approvedManualPaths, excludedPaths, securityReport]);

  const nativePickerAvailable = supportsDirectoryPicker();

  return (
    <div className="space-y-4">
      {/* Ownership banner */}
      <section
        className="rounded-xl border p-4"
        style={{
          borderColor: 'var(--dash-border, #e2e8f0)',
          backgroundColor: 'var(--dash-surface-bg, #ffffff)',
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Cpu className="h-4 w-4 opacity-80" />
              <h2 className="text-sm font-semibold">Project-Independent Source Reconstruction Engine</h2>
              <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                <Lock className="h-2.5 w-2.5" />
                Owner: {projectId}
              </span>
            </div>
            <p className="text-xs opacity-70">
              Read original application locally (strictly read-only) → convert automatically to internal JSON → run static security inspection → approve & filter → reconstruct & verify SHA-256 exclusively inside{' '}
              <code className="font-mono">{manifest?.destinationBoundary ?? `projects/${projectId}/workspace`}</code>.
            </p>
          </div>
          {activeSession && (
            <button
              type="button"
              onClick={() => void handleDeleteSession(activeSession.id)}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/40 cursor-pointer"
            >
              <XCircle className="h-3.5 w-3.5" />
              Cancel Reconstruction
            </button>
          )}
        </div>

        {/* Stage stepper */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {(
            [
              { id: 'read', label: '1. Read-Only Source', enabled: true },
              { id: 'ir', label: '2. Internal JSON IR', enabled: Boolean(irSummary) },
              { id: 'security', label: '3–4. Security & Approval', enabled: Boolean(securityReport) },
              { id: 'verify', label: '5. Reconstruct & Verify', enabled: Boolean(verificationReport) },
            ] as const
          ).map((s) => {
            const active = stage === s.id;
            return (
              <button
                key={s.id}
                type="button"
                disabled={!s.enabled}
                onClick={() => setStage(s.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
                style={!active ? { borderColor: 'var(--dash-border, #e2e8f0)' } : undefined}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      </section>

      {notice && (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
            notice.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
          }`}
        >
          {notice.kind === 'ok' ? (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {progressText && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200">
          <span className="inline-flex items-center gap-2 font-medium">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            {progressText}
          </span>
        </div>
      )}

      {/* STAGE 1: READ-ONLY SOURCE READER */}
      {stage === 'read' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <section
            className="rounded-xl border p-5 space-y-4 lg:col-span-7"
            style={{
              borderColor: 'var(--dash-border, #e2e8f0)',
              backgroundColor: 'var(--dash-surface-bg, #ffffff)',
            }}
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold">Read Existing Application Directory (Zero Upload)</h3>
                <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                  0% Upload · 0% File Import
                </span>
              </div>
              <p className="text-xs opacity-75">
                This engine never accepts uploaded files or external JSON imports. Point it directly at an existing application folder — it reads strictly read-only, automatically converts every file into internal JSON inside this project, inspects for security, and reconstructs the exact approved project inside{' '}
                <code className="font-mono">{manifest?.destinationBoundary ?? `projects/${projectId}/workspace`}</code>.
              </p>
            </div>

            {/* Mode 1: Direct Read-Only Local Path (0 HTTP file uploads) */}
            <form onSubmit={(e) => void handleReadLocalPath(e)} className="space-y-2 rounded-lg border p-3.5" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
              <label htmlFor="recon-local-source-path" className="block text-xs font-semibold">
                Mode A — Read Local Directory Path (Strictly Read-Only, Zero Upload)
              </label>
              <p className="text-[11px] opacity-70">
                Enter the local path to an existing web application folder on the host running this project. System directories, credentials, symlinks, and Valdevra Studio internal folders are strictly blocked.
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  id="recon-local-source-path"
                  type="text"
                  value={localSourcePath}
                  onChange={(e) => setLocalSourcePath(e.target.value)}
                  placeholder="/path/to/existing-web-application"
                  className="min-w-[220px] flex-1 rounded-lg border bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:bg-slate-950 dark:text-slate-100"
                  style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                />
                <button
                  type="submit"
                  disabled={busy || !localSourcePath.trim()}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Read &amp; Convert to JSON
                </button>
              </div>
            </form>

            {/* Mode 2: Native Read-Only Directory Handle (zero file upload form) */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border p-3.5" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold">Mode B — Read-Only Browser Folder Handle</p>
                <p className="mt-0.5 text-[11px] opacity-70">
                  {nativePickerAvailable
                    ? 'Uses the OS read-only directory handle API directly — zero file upload form.'
                    : 'Not supported in this browser or embedded frame. Use Mode A (Read Local Directory Path) above — file uploads remain disabled by policy.'}
                </p>
              </div>
              {nativePickerAvailable && (
                <button
                  type="button"
                  onClick={() => void handlePickNativeDirectory()}
                  disabled={busy}
                  className="inline-flex shrink-0 items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Open Read-Only Handle
                </button>
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-4 text-xs">
              <div className="rounded-lg border p-3" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                <p className="font-mono text-sm font-bold">0%</p>
                <p className="mt-0.5 font-semibold">File Uploads</p>
                <p className="mt-0.5 text-[11px] opacity-70">No upload inputs or multipart forms.</p>
              </div>
              <div className="rounded-lg border p-3" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                <p className="font-mono text-sm font-bold">0%</p>
                <p className="mt-0.5 font-semibold">JSON Imports</p>
                <p className="mt-0.5 text-[11px] opacity-70">Internal JSON is generated 100% by this engine.</p>
              </div>
              <div className="rounded-lg border p-3" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                <p className="font-mono text-sm font-bold">100%</p>
                <p className="mt-0.5 font-semibold">Read-Only Source</p>
                <p className="mt-0.5 text-[11px] opacity-70">Original folder is never modified or executed.</p>
              </div>
              <div className="rounded-lg border p-3" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                <p className="font-mono text-sm font-bold">Isolated</p>
                <p className="mt-0.5 font-semibold">Project-Only</p>
                <p className="mt-0.5 text-[11px] opacity-70">Studio stays outside all writes and state.</p>
              </div>
            </div>
          </section>

          <section
            className="rounded-xl border p-5 space-y-3 lg:col-span-5"
            style={{
              borderColor: 'var(--dash-border, #e2e8f0)',
              backgroundColor: 'var(--dash-surface-bg, #ffffff)',
            }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Project Reconstruction Sessions</h3>
              <button
                type="button"
                onClick={() => void refreshSessions()}
                className="text-xs font-medium opacity-70 hover:opacity-100 cursor-pointer"
              >
                Refresh
              </button>
            </div>
            {sessions.length === 0 ? (
              <p className="text-xs opacity-60">No reconstruction sessions recorded for this project yet.</p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                    style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{s.sourceName}</p>
                      <p className="opacity-60 font-mono text-[11px]">
                        {s.irTotals.fileCount} files · {s.status}
                        {s.status === 'reconstructed'
                          ? s.outcomeClassification
                            ? ` · ${s.outcomeClassification}`
                            : s.exact100PercentFaithful
                              ? ' · EXACT RECONSTRUCTION'
                              : ' · partial/reviewed'
                          : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleOpenSession(s.id)}
                        className="rounded border px-2 py-1 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete session ${s.sourceName}`}
                        onClick={() => void handleDeleteSession(s.id)}
                        className="rounded border border-rose-200 p-1 text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* STAGE 2: INTERNAL JSON IR SUMMARY */}
      {stage === 'ir' && irSummary && (
        <section
          className="rounded-xl border p-5 space-y-4"
          style={{
            borderColor: 'var(--dash-border, #e2e8f0)',
            backgroundColor: 'var(--dash-surface-bg, #ffffff)',
          }}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">Internal JSON Representation — {irSummary.sourceName}</h3>
              <p className="mt-0.5 text-xs opacity-70">
                Schema <code className="font-mono">{irSummary.schema}</code> · Mode:{' '}
                <code className="font-mono">{irSummary.readerMode}</code> · Automatically generated and validated inside this project; no manual JSON file required.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStage('security')}
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
            >
              Proceed to Security Inspection
            </button>
          </div>

          {validationWarnings.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <p className="font-semibold">Validation warnings:</p>
              <ul className="mt-1 list-disc pl-4 space-y-0.5">
                {validationWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {[
              { label: 'Discovered Files', value: irSummary.totals.fileCount },
              { label: 'Directories', value: irSummary.totals.directoryCount },
              { label: 'Text Sources', value: irSummary.totals.textFileCount },
              { label: 'Binary (Base64)', value: irSummary.totals.binaryFileCount },
              { label: 'Manifests', value: irSummary.totals.manifestCount },
              { label: 'Module Edges', value: irSummary.totals.relationshipCount },
              { label: 'Hidden Files', value: irSummary.totals.hiddenFileCount },
              { label: 'Total Size', value: formatBytes(irSummary.totals.totalBytes) },
              { label: 'Entry Points', value: irSummary.inventory.entryPoints.length },
              { label: 'Components', value: irSummary.inventory.components.length },
              { label: 'Plugins / Themes', value: irSummary.inventory.plugins.length + irSummary.inventory.themes.length },
              { label: 'Tests & Docs', value: irSummary.inventory.tests.length + irSummary.inventory.documentation.length },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-lg border px-3 py-2.5"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              >
                <p className="text-[11px] opacity-60">{k.label}</p>
                <p className="mt-0.5 font-mono text-base font-bold tabular-nums">{k.value}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2 text-xs">
            <div className="rounded-lg border p-3.5 space-y-2" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
              <p className="font-semibold">Encodings & Line Endings</p>
              <p className="font-mono opacity-80">
                Encodings: {Object.entries(irSummary.encodings).map(([k, v]) => `${k}=${v}`).join(', ') || 'none'}
              </p>
              <p className="font-mono opacity-80">
                Line endings: {Object.entries(irSummary.lineEndings).map(([k, v]) => `${k}=${v}`).join(', ') || 'none'}
              </p>
              {irSummary.boms && (
                <p className="font-mono opacity-80">
                  BOM: {Object.entries(irSummary.boms).map(([k, v]) => `${k}=${v}`).join(', ') || 'none'}
                </p>
              )}
              {irSummary.skippedReadErrors.length > 0 && (
                <div className="space-y-1 text-amber-700 dark:text-amber-300">
                  <p className="font-medium">
                    {irSummary.skippedReadErrors.length} entry/entries explicitly skipped during read-only discovery:
                  </p>
                  <ul className="max-h-24 overflow-y-auto pl-4 list-disc font-mono text-[11px] space-y-0.5">
                    {irSummary.skippedReadErrors.slice(0, 12).map((se, idx) => (
                      <li key={`${se.path}-${idx}`} className="truncate">
                        {se.path}: {se.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="rounded-lg border p-3.5 space-y-2" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
              <p className="font-semibold">Discovered Manifests</p>
              {irSummary.packageManifests.length === 0 ? (
                <p className="opacity-60">No package.json manifests detected.</p>
              ) : (
                <ul className="space-y-1 font-mono">
                  {irSummary.packageManifests.map((m) => (
                    <li key={m.path}>
                      {m.path} — {m.name ?? 'unnamed'}@{m.version ?? '0.0.0'} ({m.dependencyCount} deps
                      {m.lifecycleScripts.length > 0 ? `, ${m.lifecycleScripts.length} lifecycle script(s)` : ''})
                    </li>
                  ))}
                </ul>
              )}
              <p className="pt-1 font-mono text-[11px] opacity-75">
                Deps: runtime={Object.keys(irSummary.dependencies.runtime).length} · dev={Object.keys(irSummary.dependencies.dev).length} · peer={Object.keys(irSummary.dependencies.peer).length} · optional={Object.keys(irSummary.dependencies.optional).length}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* STAGE 3 & 4: SECURITY INSPECTION, FILTERING & APPROVAL */}
      {stage === 'security' && securityReport && activeSession && (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Static Security Inspection — Code Was Never Executed</p>
              <p className="mt-0.5">{SECURITY_DISCLAIMER}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {(
              [
                { id: 'approved', label: 'Approved', count: securityReport.summary.approved, tone: 'text-emerald-700 dark:text-emerald-300' },
                { id: 'approved_with_warnings', label: 'With Warnings', count: securityReport.summary.approvedWithWarnings, tone: 'text-sky-700 dark:text-sky-300' },
                { id: 'requires_manual_review', label: 'Manual Review', count: securityReport.summary.requiresManualReview, tone: 'text-amber-700 dark:text-amber-300' },
                { id: 'suspicious', label: 'Suspicious', count: securityReport.summary.suspicious, tone: 'text-orange-700 dark:text-orange-300' },
                { id: 'blocked', label: 'Blocked', count: securityReport.summary.blocked, tone: 'text-rose-700 dark:text-rose-300' },
                { id: 'unsupported', label: 'Unsupported', count: securityReport.summary.unsupported, tone: 'text-slate-600 dark:text-slate-300' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilterClass(filterClass === item.id ? 'all' : item.id)}
                className={`rounded-lg border px-3 py-2.5 text-left transition cursor-pointer ${
                  filterClass === item.id ? 'ring-2 ring-slate-900 dark:ring-slate-100' : ''
                }`}
                style={{
                  borderColor: 'var(--dash-border, #e2e8f0)',
                  backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                }}
              >
                <p className="text-[11px] opacity-65">{item.label}</p>
                <p className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${item.tone}`}>{item.count}</p>
              </button>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            {/* File Security Table */}
            <section
              className="rounded-xl border p-4 space-y-3 lg:col-span-8"
              style={{
                borderColor: 'var(--dash-border, #e2e8f0)',
                backgroundColor: 'var(--dash-surface-bg, #ffffff)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 opacity-50" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by path, rule, or finding…"
                    className="w-full rounded-lg border bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:bg-slate-950 dark:text-slate-100"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={bulkApproveVisibleReview}
                    className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 cursor-pointer"
                  >
                    Approve Visible Review
                  </button>
                  <button
                    type="button"
                    onClick={bulkExcludeVisible}
                    className="rounded-lg border px-2.5 py-1.5 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  >
                    Exclude Visible
                  </button>
                  <button
                    type="button"
                    onClick={resetManualDecisions}
                    className="rounded-lg border px-2.5 py-1.5 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  >
                    Reset
                  </button>
                  {filterClass !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setFilterClass('all')}
                      className="rounded-lg border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                    >
                      Show All ({securityReport.files.length})
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-[420px] overflow-y-auto overflow-x-auto rounded-lg border" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900">
                    <tr className="border-b" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                      <th className="px-3 py-2 font-semibold">Path</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                      <th className="px-3 py-2 font-semibold">Type</th>
                      <th className="px-3 py-2 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSecurityFiles.map((f) => {
                      const badge = classBadge(f.classification);
                      const isExcluded = excludedPaths.has(f.path);
                      const isManuallyApproved = approvedManualPaths.has(f.path);
                      return (
                        <tr
                          key={f.path}
                          className="border-b last:border-b-0"
                          style={{ borderColor: 'var(--dash-border, #f1f5f9)' }}
                        >
                          <td className="px-3 py-2 font-mono text-[11px]">
                            <p className="break-all font-medium">{f.path}</p>
                            {f.findings.length > 0 && (
                              <p className="mt-0.5 font-sans text-[11px] opacity-70">
                                {f.findings.length} finding(s): {f.findings[0].message}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${badge.style}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap font-mono text-[11px] opacity-75">
                            {f.encoding} · {formatBytes(f.sizeBytes)}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleInspectFile(f.path)}
                                className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                                style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                              >
                                <Eye className="h-3 w-3" />
                                Inspect
                              </button>
                              {f.classification === 'blocked' ? (
                                <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-300">Locked</span>
                              ) : f.classification === 'unsupported' ? (
                                <span className="text-[10px] opacity-60">Skipped</span>
                              ) : f.requiresExplicitApproval ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => toggleManualApprove(f.path)}
                                    className={`rounded border px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                                      isManuallyApproved
                                        ? 'border-emerald-500 bg-emerald-600 text-white'
                                        : 'border-amber-300 text-amber-800 dark:border-amber-700 dark:text-amber-200'
                                    }`}
                                  >
                                    {isManuallyApproved ? 'Approved' : 'Approve'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleExclude(f.path)}
                                    className={`rounded border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                                      isExcluded ? 'border-slate-700 bg-slate-800 text-white' : ''
                                    }`}
                                    style={!isExcluded ? { borderColor: 'var(--dash-border, #cbd5e1)' } : undefined}
                                  >
                                    {isExcluded ? 'Excluded' : 'Exclude'}
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => toggleExclude(f.path)}
                                  className={`rounded border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                                    isExcluded ? 'border-slate-700 bg-slate-800 text-white' : ''
                                  }`}
                                  style={!isExcluded ? { borderColor: 'var(--dash-border, #cbd5e1)' } : undefined}
                                >
                                  {isExcluded ? 'Excluded' : 'Exclude'}
                                </button>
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

            {/* Right panel: Controls & Dependency Review */}
            <section className="space-y-4 lg:col-span-4">
              <div
                className="rounded-xl border p-4 space-y-3"
                style={{
                  borderColor: 'var(--dash-border, #e2e8f0)',
                  backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                }}
              >
                <h3 className="text-sm font-semibold">Reconstruction Options</h3>
                <div className="space-y-1">
                  <label htmlFor="recon-dest-prefix" className="text-[11px] font-medium opacity-75">
                    Destination Subfolder (optional, inside project workspace)
                  </label>
                  <input
                    id="recon-dest-prefix"
                    type="text"
                    value={destinationPrefix}
                    onChange={(e) => {
                      setDestinationPrefix(e.target.value);
                      setDryRunPreview(null);
                    }}
                    placeholder="(project workspace root)"
                    className="w-full rounded-lg border bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:bg-slate-950 dark:text-slate-100"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="recon-strategy" className="text-[11px] font-medium opacity-75">
                    Existing File Strategy
                  </label>
                  <select
                    id="recon-strategy"
                    value={conflictStrategy}
                    onChange={(e) => {
                      setConflictStrategy(e.target.value as SourceConflictStrategy);
                      setDryRunPreview(null);
                    }}
                    className="w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:bg-slate-950 dark:text-slate-100"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  >
                    <option value="preserve-existing">Preserve existing project files</option>
                    <option value="overwrite-changed">Overwrite differing files (safety backup first)</option>
                    <option value="fail-on-conflict">Abort if any file conflicts</option>
                  </select>
                </div>
                {liveImpact && (
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg border p-2.5 font-mono text-[11px]" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                    <span className="text-emerald-700 dark:text-emerald-300">Ready: {liveImpact.readyToWrite}</span>
                    <span className="text-amber-700 dark:text-amber-300">Pending: {liveImpact.pendingApproval}</span>
                    <span className="text-rose-700 dark:text-rose-300">Blocked: {liveImpact.blocked}</span>
                    <span className="opacity-70">Excluded: {liveImpact.excluded}</span>
                  </div>
                )}
                {dryRunPreview && (
                  <div
                    className={`rounded-lg border p-2.5 text-[11px] space-y-1.5 ${
                      dryRunPreview.willAbortOnConflict
                        ? 'border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                        : 'border-sky-300 bg-sky-50 text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200'
                    }`}
                  >
                    <p className="font-semibold">Dry-Run: {dryRunPreview.predictedOutcomeClassification}</p>
                    <p className="font-mono">
                      +{dryRunPreview.summary.willCreate} create · ~{dryRunPreview.summary.willUpdate} update · {dryRunPreview.summary.willPreserveExisting} preserved · {dryRunPreview.summary.willAlterSecurity} altered · {dryRunPreview.summary.willBlock} blocked · {dryRunPreview.summary.needsManualApproval} review · {dryRunPreview.summary.conflictCount} conflict(s)
                    </p>
                    {dryRunPreview.conflicts.length > 0 && (
                      <ul className="max-h-20 overflow-y-auto pl-4 list-disc font-mono text-[10px] space-y-0.5">
                        {dryRunPreview.conflicts.slice(0, 10).map((c) => (
                          <li key={c} className="truncate">conflict: {c}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => void handlePreviewImpact()}
                  disabled={busy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                >
                  <Eye className="h-3.5 w-3.5" />
                  Preview Impact (Dry-Run)
                </button>
                <button
                  type="button"
                  onClick={() => void handleReconstruct()}
                  disabled={busy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Approve & Reconstruct into Project
                </button>
                <p className="text-[11px] opacity-65">
                  A safety backup of existing workspace files is created automatically before any write. Blocked files are never written.
                </p>
              </div>

              <div
                className="rounded-xl border p-4 space-y-2.5"
                style={{
                  borderColor: 'var(--dash-border, #e2e8f0)',
                  backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                }}
              >
                <h3 className="text-sm font-semibold">Dependency Security Review</h3>
                {securityReport.dependencyFindings.length === 0 ? (
                  <p className="text-xs opacity-65">No suspicious dependency specs flagged.</p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {securityReport.dependencyFindings.map((d, i) => {
                      const rejected = rejectedDeps.has(d.packageName);
                      return (
                        <div
                          key={`${d.packageName}-${i}`}
                          className="rounded-lg border p-2.5 text-xs space-y-1"
                          style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold truncate">{d.packageName}@{d.versionSpec}</span>
                            <button
                              type="button"
                              onClick={() => toggleRejectDep(d.packageName)}
                              className={`rounded border px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                                rejected
                                  ? 'border-rose-600 bg-rose-600 text-white'
                                  : 'border-rose-200 text-rose-700 dark:border-rose-800 dark:text-rose-300'
                              }`}
                            >
                              {rejected ? 'Rejected' : 'Reject'}
                            </button>
                          </div>
                          <p className="text-[11px] opacity-75">{d.message}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {securityReport.lifecycleScripts.length > 0 && (
                <div
                  className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 space-y-2 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
                >
                  <h3 className="text-sm font-semibold">Lifecycle Scripts (Never Executed)</h3>
                  <ul className="space-y-1.5 max-h-40 overflow-y-auto font-mono text-[11px]">
                    {securityReport.lifecycleScripts.map((ls, idx) => (
                      <li key={`${ls.manifestPath}-${ls.scriptName}-${idx}`} className="break-all">
                        <span className="font-bold">{ls.scriptName}</span> ({ls.manifestPath}): {ls.command}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>

          {/* File Inspector Panel */}
          {inspectedFile && (
            <section
              className="rounded-xl border p-4 space-y-3"
              style={{
                borderColor: 'var(--dash-border, #e2e8f0)',
                backgroundColor: 'var(--dash-surface-bg, #ffffff)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-mono text-xs font-semibold">{inspectedFile.file.path}</h4>
                  <p className="text-[11px] opacity-65">
                    {inspectedFile.file.mimeType} · {inspectedFile.file.encoding} · line ending: {inspectedFile.file.lineEnding} · BOM: {inspectedFile.file.bom ?? 'none'} · {formatBytes(inspectedFile.file.sizeBytes)}
                    {inspectedFile.file.permissions ? ` · mode ${inspectedFile.file.permissions}` : ''} · SHA-256: <code className="font-mono">{inspectedFile.file.sha256}</code>
                  </p>
                  {inspectedFile.file.contentTruncated && (
                    <p className="mt-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      Binary Base64 preview truncated to first 4,096 characters; full bytes are preserved inside the session IR.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedFile(null)}
                  className="rounded border px-2.5 py-1 text-xs cursor-pointer"
                  style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                >
                  Close Inspector
                </button>
              </div>
              {inspectedFile.security && inspectedFile.security.findings.length > 0 && (
                <div className="space-y-1.5">
                  {inspectedFile.security.findings.map((fd) => (
                    <div
                      key={fd.id}
                      className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
                    >
                      <span className="font-mono font-bold uppercase text-[10px]">[{fd.severity}] {fd.ruleId}</span>
                      {fd.line ? <span className="ml-2 font-mono text-[10px]">Line {fd.line}</span> : null}
                      <p className="mt-0.5">{fd.message}</p>
                      {fd.snippet && <pre className="mt-1 overflow-x-auto font-mono text-[11px] opacity-80">{fd.snippet}</pre>}
                    </div>
                  ))}
                </div>
              )}
              <pre className="max-h-64 overflow-auto rounded-lg border bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-900 dark:bg-slate-950 dark:text-slate-100" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                {inspectedFile.file.content}
              </pre>
            </section>
          )}
        </div>
      )}

      {/* STAGE 5: RECONSTRUCTION & INTEGRITY VERIFICATION REPORT */}
      {stage === 'verify' && verificationReport && (
        <div className="space-y-4">
          <div
            className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border p-4 ${
              verificationReport.exact100PercentFaithful
                ? 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100'
                : 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100'
            }`}
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                {verificationReport.exact100PercentFaithful ? (
                  <ShieldCheck className="h-5 w-5" />
                ) : (
                  <Shield className="h-5 w-5" />
                )}
                <h3 className="text-sm font-semibold">
                  {verificationReport.outcomeClassification ??
                    (verificationReport.exact100PercentFaithful
                      ? 'EXACT RECONSTRUCTION'
                      : 'PARTIAL RECONSTRUCTION')}
                </h3>
              </div>
              <p className="text-xs opacity-85">
                {verificationReport.exact100PercentFaithful
                  ? `All ${verificationReport.counts.reconstructedSuccessfully} files matched SHA-256 checksums, byte sizes, encoding, BOM, and line endings exactly.`
                  : verificationReport.nonFaithfulReasons.join(' · ')}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleVerifyAgain()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg border bg-white/80 px-3 py-1.5 text-xs font-semibold text-slate-900 dark:bg-slate-900 dark:text-slate-100 cursor-pointer"
                style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Re-verify Integrity
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('files')}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
              >
                Browse Files
              </button>
              <button
                type="button"
                onClick={handleDownloadReport}
                className="inline-flex items-center gap-1.5 rounded-lg border bg-white/80 px-3 py-1.5 text-xs font-semibold text-slate-900 dark:bg-slate-900 dark:text-slate-100 cursor-pointer"
                style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
              >
                <Download className="h-3.5 w-3.5" />
                Export Report JSON
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('backups')}
                className="inline-flex items-center gap-1.5 rounded-lg border bg-white/80 px-3 py-1.5 text-xs font-semibold text-slate-900 dark:bg-slate-900 dark:text-slate-100 cursor-pointer"
                style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Rollback Backup
              </button>
            </div>
          </div>

          {/* 8 Mandatory Accounting Buckets */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: '1. Read Successfully', value: verificationReport.counts.readSuccessfully },
              { label: '2. Converted to Internal JSON', value: verificationReport.counts.convertedSuccessfully },
              { label: '3. Approved', value: verificationReport.counts.approved },
              { label: '4. Blocked', value: verificationReport.counts.blocked },
              { label: '5. Excluded', value: verificationReport.counts.excluded },
              { label: '6. Reconstructed Successfully', value: verificationReport.counts.reconstructedSuccessfully },
              { label: '7. Requires Manual Review', value: verificationReport.counts.requiresManualReview },
              { label: '8. Not Faithfully Reconstructed', value: verificationReport.counts.couldNotReconstructFaithfully },
            ].map((b) => (
              <div
                key={b.label}
                className="rounded-lg border px-3.5 py-3"
                style={{
                  borderColor: 'var(--dash-border, #e2e8f0)',
                  backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                }}
              >
                <p className="text-[11px] opacity-65">{b.label}</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums">{b.value}</p>
              </div>
            ))}
          </div>

          <section
            className="rounded-xl border p-4 space-y-2 text-xs"
            style={{
              borderColor: 'var(--dash-border, #e2e8f0)',
              backgroundColor: 'var(--dash-surface-bg, #ffffff)',
            }}
          >
            <h4 className="font-semibold">Integrity Verification Summary</h4>
            <div className="grid gap-2 sm:grid-cols-3 font-mono text-[11px]">
              <p>Verified files: {verificationReport.integrityChecks.verifiedFileCount}/{verificationReport.integrityChecks.expectedFileCount}</p>
              <p>Verified dirs: {verificationReport.integrityChecks.verifiedDirectories}/{verificationReport.integrityChecks.expectedDirectories}</p>
              <p>Missing files: {verificationReport.integrityChecks.missingFiles.length}</p>
              <p>Hash mismatches: {verificationReport.integrityChecks.hashMismatches.length}</p>
              <p>Line-ending diffs: {verificationReport.integrityChecks.lineEndingMismatches.length}</p>
              <p>BOM diffs: {verificationReport.integrityChecks.bomMismatches?.length ?? 0}</p>
              <p>Binary mismatches: {verificationReport.integrityChecks.binaryMismatches.length}</p>
              <p>Altered for security: {verificationReport.integrityChecks.alteredForSecurity.length}</p>
              <p>Unexpected files: {verificationReport.integrityChecks.unexpectedFiles.length}</p>
              <p>Skipped on read: {verificationReport.integrityChecks.skippedReadErrors}</p>
              <p>Safety backup: {verificationReport.backupId ?? 'none'}</p>
            </div>
            <p className="pt-2 text-[11px] opacity-65">{verificationReport.disclaimer}</p>
          </section>

          <section
            className="rounded-xl border p-4 space-y-3 text-xs"
            style={{
              borderColor: 'var(--dash-border, #e2e8f0)',
              backgroundColor: 'var(--dash-surface-bg, #ffffff)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold">Per-File Reconstruction Outcomes ({filteredOutcomes.length})</h4>
              <select
                aria-label="Filter outcomes by status"
                value={outcomeStatusFilter}
                onChange={(e) => setOutcomeStatusFilter(e.target.value)}
                className="rounded-lg border bg-white px-2.5 py-1 text-[11px] text-slate-900 dark:bg-slate-950 dark:text-slate-100"
                style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
              >
                <option value="all">All Statuses ({verificationReport.outcomes.length})</option>
                {Array.from(new Set(verificationReport.outcomes.map((o) => o.status))).sort().map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div className="max-h-72 overflow-y-auto overflow-x-auto rounded-lg border" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
              <table className="w-full text-left text-[11px]">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900">
                  <tr className="border-b" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                    <th className="px-3 py-2 font-semibold">File</th>
                    <th className="px-3 py-2 font-semibold">Outcome</th>
                    <th className="px-3 py-2 font-semibold">EOL / BOM</th>
                    <th className="px-3 py-2 font-semibold">SHA-256</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOutcomes.map((o) => (
                    <tr key={o.path} className="border-b last:border-b-0" style={{ borderColor: 'var(--dash-border, #f1f5f9)' }}>
                      <td className="px-3 py-2 font-mono">
                        <p className="break-all font-medium">{o.destinationPath}</p>
                        {o.reason && <p className="mt-0.5 font-sans text-[10px] opacity-70">{o.reason}</p>}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap font-mono font-semibold">{o.status}</td>
                      <td className="px-3 py-2 whitespace-nowrap font-mono opacity-80">
                        {o.lineEndingActual ?? o.lineEndingExpected} / {o.bomActual ?? o.bomExpected ?? 'none'}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap font-mono opacity-80">
                        {o.status === 'blocked' ||
                        o.status === 'unsupported' ||
                        o.status === 'excluded' ||
                        o.status === 'pending-manual-review'
                          ? 'not written'
                          : o.verified
                            ? 'match'
                            : 'mismatch'}{' '}
                        · {(o.actualSha256 ?? o.expectedSha256).slice(0, 12)}…
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
