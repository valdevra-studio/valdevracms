import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Archive,
  ArrowRight,
  Code2,
  GitBranch,
  Layers,
  ListChecks,
  Lock,
  Package,
  Plug,
  RefreshCw,
  Server,
  ShieldCheck,
} from '@/src/valdevra/iconsReact';
import { AI_WEB_BUILDER_PRO_THEME_ID } from '@/src/catalog/dashboard-themes/ai-web-builder-pro/manifest';
import { StudioHomeWorkspace } from '@/src/catalog/dashboard-themes/ai-web-builder-pro/components/StudioHomeWorkspace';
import { DEFAULT_DASHBOARD_THEME_ID } from '@/src/catalog/dashboardThemesCatalog';
import { useValdevraStore } from '@/src/core/store';
import { useValdevraRouter } from '@/src/core/navigation';
import { cmsRoutes } from '@/src/core/routes';
import {
  PROJECT_LIFECYCLE_LABELS,
  PROJECT_LIFECYCLE_STATES,
  type EsdpAuditRecord,
  type EsdpMonitoringSnapshot,
} from '@/src/core/esdpTypes';
import { fetchEsdpAudit, fetchEsdpMonitoring } from '@/src/core/esdpClient';
import {
  EsdpActionButton,
  EsdpErrorNotice,
  EsdpHonestNotice,
  EsdpLoadingState,
  EsdpPageHeader,
  cardSurfaceStyle,
  formatShortTime,
  formatUptime,
  humanizeToken,
  statusTextTone,
} from './EsdpUiPrimitives';

export function EsdpOverviewDashboard() {
  const { snapshot, previewDashboardThemeId } = useValdevraStore();
  const effectiveThemeId =
    previewDashboardThemeId ?? snapshot?.activeDashboardThemeId ?? DEFAULT_DASHBOARD_THEME_ID;

  if (effectiveThemeId === AI_WEB_BUILDER_PRO_THEME_ID) {
    return <StudioHomeWorkspace />;
  }

  return <EnterpriseControlPlaneHome />;
}

function EnterpriseControlPlaneHome() {
  const router = useValdevraRouter();
  const { snapshot } = useValdevraStore();
  const [monitoring, setMonitoring] = useState<EsdpMonitoringSnapshot | null>(null);
  const [recentAudit, setRecentAudit] = useState<EsdpAuditRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [monRes, auditRes] = await Promise.all([
        fetchEsdpMonitoring(),
        fetchEsdpAudit({ limit: 8 }),
      ]);
      setMonitoring(monRes.snapshot);
      setRecentAudit(auditRes.records);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load control plane status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([fetchEsdpMonitoring(), fetchEsdpAudit({ limit: 8 })])
      .then(([monRes, auditRes]) => {
        if (cancelled) return;
        setMonitoring(monRes.snapshot);
        setRecentAudit(auditRes.records);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load control plane status.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const localProjectCount = snapshot?.projects?.length ?? 0;

  return (
    <div className="space-y-6">
      <EsdpPageHeader
        eyebrow="Enterprise Control Plane"
        title="Valdevra Studio Pro"
        description="Studio manages independent software projects. Each project owns its source code, configuration, dependencies, backups, and lifecycle. The central catalog distributes copies without shared runtime execution."
        actions={
          <>
            <EsdpActionButton onClick={() => void load()} loading={loading}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </EsdpActionButton>
            <EsdpActionButton
              variant="primary"
              onClick={() => router.push(cmsRoutes.projectNew())}
            >
              New Project
              <ArrowRight className="h-3.5 w-3.5" />
            </EsdpActionButton>
          </>
        }
      />

      {error ? <EsdpErrorNotice message={error} onRetry={() => void load()} /> : null}

      {loading && !monitoring ? (
        <EsdpLoadingState label="Loading Studio Core modules and project registry…" />
      ) : null}

      {monitoring ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Projects</p>
              <p className="text-2xl font-semibold tabular-nums">{monitoring.projects.total}</p>
              <p className="text-[11px] opacity-65 tabular-nums">
                {monitoring.projects.healthyCount} healthy · {monitoring.projects.warningCount} warning · {monitoring.projects.degradedCount} degraded
              </p>
            </div>
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Studio Core Modules</p>
              <p className="text-2xl font-semibold tabular-nums">
                {monitoring.modules.filter((m) => m.state === 'running').length}
                <span className="text-base font-normal opacity-50">/{monitoring.modules.length}</span>
              </p>
              <p className="text-[11px] opacity-65 tabular-nums">
                Uptime {formatUptime(monitoring.uptimeSec)} · API {monitoring.platform.apiVersion}
              </p>
            </div>
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Workflows</p>
              <p className="text-2xl font-semibold tabular-nums">{monitoring.workflows.total}</p>
              <p className="text-[11px] opacity-65 tabular-nums">
                {monitoring.workflows.awaitingApproval} awaiting gate · {monitoring.workflows.running} active · {monitoring.workflows.failed} failed
              </p>
            </div>
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Governance & Audit</p>
              <p className="text-2xl font-semibold tabular-nums">{monitoring.governance.enforcedPolicies}</p>
              <p className="text-[11px] opacity-65 tabular-nums">
                enforced of {monitoring.governance.totalPolicies} policies · {monitoring.governance.auditEventCount} audit records
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <section className="rounded-xl border p-5 space-y-3 lg:col-span-2" style={cardSurfaceStyle}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Project Lifecycle Distribution</h2>
                <button
                  type="button"
                  onClick={() => router.push(cmsRoutes.projects())}
                  className="text-xs font-medium opacity-75 hover:opacity-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Projects →
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
                {PROJECT_LIFECYCLE_STATES.map((state) => {
                  const count = monitoring.projects.byLifecycleState[state] ?? 0;
                  return (
                    <div
                      key={state}
                      className="flex items-center justify-between border-b py-1.5 text-xs"
                      style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
                    >
                      <span className={count > 0 ? 'font-medium' : 'opacity-60'}>
                        {PROJECT_LIFECYCLE_LABELS[state]}
                      </span>
                      <span className="tabular-nums font-semibold">{count}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-xl border p-5 space-y-2.5" style={cardSurfaceStyle}>
              <h2 className="text-sm font-semibold">Control Plane Workspaces</h2>
              <div className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                {[
                  { label: 'Projects Registry', meta: `${localProjectCount} visible`, icon: Layers, href: cmsRoutes.projects() },
                  { label: 'Source Reconstruction', meta: 'Read-only inspection', icon: Code2, href: cmsRoutes.studioReconstruction() },
                  { label: 'Workflows & Gates', meta: `${monitoring.workflows.awaitingApproval} pending approval`, icon: ListChecks, href: cmsRoutes.workflows() },
                  { label: 'Builds & Releases', meta: 'Readiness & gates', icon: Server, href: cmsRoutes.releases() },
                  { label: 'Security Center', meta: 'Live isolation scans', icon: Lock, href: cmsRoutes.security() },
                  { label: 'Backups & Recovery', meta: 'Project snapshots', icon: Archive, href: cmsRoutes.backups() },
                  { label: 'Dependency Inventory', meta: 'Studio vs Project vs Catalog', icon: Package, href: cmsRoutes.dependencies() },
                  { label: 'Governance & Audit', meta: `${monitoring.governance.auditEventCount} records`, icon: ShieldCheck, href: cmsRoutes.governance() },
                  { label: 'Integrations Registry', meta: `${monitoring.integrations.total} metadata entries`, icon: Plug, href: cmsRoutes.integrations() },
                  { label: 'System Monitoring', meta: 'Module lifecycle checks', icon: Activity, href: cmsRoutes.monitoring() },
                  { label: 'AI Governance Ledger', meta: 'Authorized path scopes', icon: GitBranch, href: cmsRoutes.aiEngineering() },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.href}
                      type="button"
                      onClick={() => router.push(item.href)}
                      className="flex w-full items-center justify-between gap-3 py-2 text-left text-xs transition-opacity hover:opacity-100 opacity-85 cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Icon className="h-3.5 w-3.5 shrink-0 opacity-70" />
                        <span className="font-medium truncate">{item.label}</span>
                      </span>
                      <span className="text-[11px] opacity-60 whitespace-nowrap shrink-0 tabular-nums">
                        {item.meta}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          <section className="rounded-xl border overflow-hidden" style={cardSurfaceStyle}>
            <div className="flex items-center justify-between px-5 py-3.5 border-b" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
              <h2 className="text-sm font-semibold">Recent Scoped Audit Activity</h2>
              <button
                type="button"
                onClick={() => router.push(cmsRoutes.governance())}
                className="text-xs font-medium opacity-75 hover:opacity-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Full Audit Log →
              </button>
            </div>
            {recentAudit.length === 0 ? (
              <p className="px-5 py-6 text-xs opacity-65">No audit events recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                      <th className="px-5 py-2 font-medium">When</th>
                      <th className="px-4 py-2 font-medium">Domain</th>
                      <th className="px-4 py-2 font-medium">Action</th>
                      <th className="px-4 py-2 font-medium">Actor</th>
                      <th className="px-4 py-2 font-medium">Outcome</th>
                      <th className="px-5 py-2 font-medium">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                    {recentAudit.map((row) => (
                      <tr key={row.id}>
                        <td className="px-5 py-2.5 whitespace-nowrap tabular-nums opacity-70">
                          {formatShortTime(row.timestamp)}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">{humanizeToken(row.domain)}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px] whitespace-nowrap">{row.action}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap opacity-75">{row.actorId}</td>
                        <td className={`px-4 py-2.5 whitespace-nowrap font-medium ${statusTextTone(row.outcome)}`}>
                          {humanizeToken(row.outcome)}
                        </td>
                        <td className="px-5 py-2.5 opacity-80">{row.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <EsdpHonestNotice notes={monitoring.honestNotices} />
        </>
      ) : null}
    </div>
  );
}
