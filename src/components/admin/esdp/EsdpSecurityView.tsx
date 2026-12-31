import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from '@/src/valdevra/iconsReact';
import type { EsdpProjectIsolationReport, EsdpSecurityPosture } from '@/src/core/esdpTypes';
import { fetchEsdpSecurityPosture, verifyEsdpProjectIsolation } from '@/src/core/esdpClient';
import {
  EsdpActionButton,
  EsdpErrorNotice,
  EsdpHonestNotice,
  EsdpLoadingState,
  EsdpPageHeader,
  cardSurfaceStyle,
  formatShortTime,
  humanizeToken,
  statusTextTone,
} from './EsdpUiPrimitives';

export function EsdpSecurityView() {
  const [posture, setPosture] = useState<EsdpSecurityPosture | null>(null);
  const [loading, setLoading] = useState(true);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedReport, setSelectedReport] = useState<EsdpProjectIsolationReport | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEsdpSecurityPosture();
      setPosture(res.posture);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load security posture.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchEsdpSecurityPosture()
      .then((res) => {
        if (cancelled) return;
        setPosture(res.posture);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load security posture.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleVerifyProject = async (projectId: string) => {
    setVerifyingId(projectId);
    setError(null);
    try {
      const res = await verifyEsdpProjectIsolation(projectId);
      setSelectedReport(res.report);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Isolation check failed.');
    } finally {
      setVerifyingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <EsdpPageHeader
        eyebrow="Security & Isolation"
        title="Security Center"
        description="Live verification of project filesystem confinement, symlink absence, sensitive credential filenames, cross-project path references, and Catalog copy SHA-256 metadata."
        actions={
          <EsdpActionButton onClick={() => void load()} loading={loading}>
            <RefreshCw className="h-3.5 w-3.5" />
            Re-scan All
          </EsdpActionButton>
        }
      />

      {error ? <EsdpErrorNotice message={error} onRetry={() => void load()} /> : null}
      {loading && !posture ? <EsdpLoadingState label="Scanning project isolation boundaries…" /> : null}

      {posture ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Projects Verified</p>
              <p className="text-2xl font-semibold tabular-nums">
                {posture.totals.projectsVerified}
                <span className="text-base font-normal opacity-50">/{posture.totals.projectsChecked}</span>
              </p>
              <p className="text-[11px] opacity-60 tabular-nums">
                {posture.totals.projectsWithWarnings} warning · {posture.totals.projectsFailed} failed
              </p>
            </div>
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Isolation Findings</p>
              <p className={`text-2xl font-semibold tabular-nums ${posture.totals.totalFindings > 0 ? 'text-amber-700 dark:text-amber-400' : ''}`}>
                {posture.totals.totalFindings}
              </p>
              <p className="text-[11px] opacity-60">Live workspace scan</p>
            </div>
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Governance Rules</p>
              <p className="text-2xl font-semibold tabular-nums">{posture.totals.enforcedPolicies}</p>
              <p className="text-[11px] opacity-60 tabular-nums">
                enforced · {posture.totals.auditPolicies} audit-only
              </p>
            </div>
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Denied Requests</p>
              <p className="text-2xl font-semibold tabular-nums">{posture.totals.deniedAuditEvents}</p>
              <p className="text-[11px] opacity-60">Recorded in scoped audit log</p>
            </div>
          </div>

          <section className="rounded-xl border overflow-hidden" style={cardSurfaceStyle}>
            <div className="px-5 py-3.5 border-b flex items-center justify-between" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
              <h2 className="text-sm font-semibold">Project Isolation Verification</h2>
              <span className="text-xs opacity-65 tabular-nums">{posture.isolationReports.length} project(s)</span>
            </div>
            {posture.isolationReports.length === 0 ? (
              <p className="px-5 py-6 text-xs opacity-65">No accessible projects to verify.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                      <th className="px-5 py-2.5 font-medium">Project</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium">Files Scanned</th>
                      <th className="px-4 py-2.5 font-medium">Symlinks</th>
                      <th className="px-4 py-2.5 font-medium">Catalog Copies</th>
                      <th className="px-4 py-2.5 font-medium">Findings</th>
                      <th className="px-5 py-2.5 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                    {posture.isolationReports.map((report) => (
                      <tr key={report.projectId}>
                        <td className="px-5 py-3">
                          <p className="font-medium">{report.projectName}</p>
                          <p className="font-mono text-[11px] opacity-60">{report.projectId}</p>
                        </td>
                        <td className={`px-4 py-3 font-medium whitespace-nowrap ${statusTextTone(report.status)}`}>
                          {humanizeToken(report.status)}
                        </td>
                        <td className="px-4 py-3 tabular-nums">{report.scannedFiles}</td>
                        <td className={`px-4 py-3 tabular-nums ${report.symlinksFound > 0 ? 'text-rose-700 dark:text-rose-400 font-semibold' : ''}`}>
                          {report.symlinksFound}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          {report.catalogCopiesCount}
                          {!report.catalogIntegrityValid ? ' (invalid)' : ''}
                        </td>
                        <td className="px-4 py-3 tabular-nums">{report.findings.length}</td>
                        <td className="px-5 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            {report.findings.length > 0 ? (
                              <EsdpActionButton onClick={() => setSelectedReport(report)}>
                                Details
                              </EsdpActionButton>
                            ) : null}
                            <EsdpActionButton
                              loading={verifyingId === report.projectId}
                              onClick={() => void handleVerifyProject(report.projectId)}
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              Verify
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

          {selectedReport && selectedReport.findings.length > 0 ? (
            <section className="rounded-xl border p-5 space-y-3" style={cardSurfaceStyle}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">
                  Findings for {selectedReport.projectName}
                </h2>
                <EsdpActionButton onClick={() => setSelectedReport(null)}>Close</EsdpActionButton>
              </div>
              <div className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                {selectedReport.findings.map((finding, idx) => (
                  <div key={`${finding.code}:${idx}`} className="py-2.5 text-xs space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`font-semibold ${finding.severity === 'critical' ? 'text-rose-700 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400'}`}>
                        {humanizeToken(finding.severity)}
                      </span>
                      <span className="font-mono text-[11px]">{finding.code}</span>
                      <span className="opacity-40">·</span>
                      <span className="font-mono text-[11px] opacity-75">{finding.path}</span>
                    </div>
                    <p className="opacity-80">{finding.message}</p>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <section className="rounded-xl border overflow-hidden" style={cardSurfaceStyle}>
            <div className="px-5 py-3.5 border-b" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
              <h2 className="text-sm font-semibold">Recent Security & Governance Events</h2>
            </div>
            {posture.recentSecurityEvents.length === 0 ? (
              <p className="px-5 py-6 text-xs opacity-65">No denied, failed, or isolation events recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                      <th className="px-5 py-2 font-medium">When</th>
                      <th className="px-4 py-2 font-medium">Action</th>
                      <th className="px-4 py-2 font-medium">Outcome</th>
                      <th className="px-4 py-2 font-medium">Actor</th>
                      <th className="px-5 py-2 font-medium">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                    {posture.recentSecurityEvents.map((ev) => (
                      <tr key={ev.id}>
                        <td className="px-5 py-2.5 whitespace-nowrap tabular-nums opacity-70">
                          {formatShortTime(ev.timestamp)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] whitespace-nowrap">{ev.action}</td>
                        <td className={`px-4 py-2.5 whitespace-nowrap font-medium ${statusTextTone(ev.outcome)}`}>
                          {humanizeToken(ev.outcome)}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap opacity-75">{ev.actorId}</td>
                        <td className="px-5 py-2.5 opacity-80">{ev.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <EsdpHonestNotice notes={posture.honestNotices} />
        </>
      ) : null}
    </div>
  );
}
