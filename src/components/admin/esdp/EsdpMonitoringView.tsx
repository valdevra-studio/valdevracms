import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from '@/src/valdevra/iconsReact';
import type { EsdpMonitoringSnapshot, StudioEvent } from '@/src/core/esdpTypes';
import { fetchEsdpModules, fetchEsdpMonitoring } from '@/src/core/esdpClient';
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

export function EsdpMonitoringView() {
  const [monitoring, setMonitoring] = useState<EsdpMonitoringSnapshot | null>(null);
  const [events, setEvents] = useState<StudioEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [monRes, modRes] = await Promise.all([
        fetchEsdpMonitoring(),
        fetchEsdpModules(),
      ]);
      setMonitoring(monRes.snapshot);
      setEvents(modRes.recentEvents);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load monitoring status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([fetchEsdpMonitoring(), fetchEsdpModules()])
      .then(([monRes, modRes]) => {
        if (cancelled) return;
        setMonitoring(monRes.snapshot);
        setEvents(modRes.recentEvents);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load monitoring status.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-6">
      <EsdpPageHeader
        eyebrow="Observability"
        title="Platform Monitoring"
        description="Real-time snapshot of Studio Core module lifecycle states, project health counts, workflow queues, and scoped kernel events. Reports actual process state only — no synthetic latency or telemetry charts."
        actions={
          <EsdpActionButton onClick={() => void load()} loading={loading}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </EsdpActionButton>
        }
      />

      {error ? <EsdpErrorNotice message={error} onRetry={() => void load()} /> : null}
      {loading && !monitoring ? <EsdpLoadingState label="Checking Studio Core module health…" /> : null}

      {monitoring ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Process Uptime</p>
              <p className="text-xl font-semibold tabular-nums">{formatUptime(monitoring.uptimeSec)}</p>
              <p className="text-[11px] opacity-60 tabular-nums">Checked {formatShortTime(monitoring.checkedAt)}</p>
            </div>
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Isolation Mode</p>
              <p className="text-sm font-semibold">Logical Single-Process</p>
              <p className="text-[11px] opacity-60">OS container sandbox: inactive</p>
            </div>
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Project Health</p>
              <p className="text-xl font-semibold tabular-nums">
                {monitoring.projects.healthyCount}/{monitoring.projects.total}
              </p>
              <p className="text-[11px] opacity-60 tabular-nums">
                {monitoring.projects.warningCount} warning · {monitoring.projects.degradedCount} degraded
              </p>
            </div>
            <div className="rounded-xl border p-4 space-y-1" style={cardSurfaceStyle}>
              <p className="text-xs opacity-65">Integrations</p>
              <p className="text-xl font-semibold tabular-nums">{monitoring.integrations.total}</p>
              <p className="text-[11px] opacity-60 tabular-nums">
                {monitoring.integrations.unconfiguredCredentials} awaiting creds · {monitoring.integrations.revoked} revoked
              </p>
            </div>
          </div>

          <section className="rounded-xl border overflow-hidden" style={cardSurfaceStyle}>
            <div className="px-5 py-3.5 border-b flex items-center justify-between" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
              <h2 className="text-sm font-semibold">Studio Core Modules</h2>
              <span className="text-xs opacity-65 tabular-nums">{monitoring.modules.length} registered</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                    <th className="px-5 py-2 font-medium">Module</th>
                    <th className="px-4 py-2 font-medium">Version</th>
                    <th className="px-4 py-2 font-medium">State</th>
                    <th className="px-4 py-2 font-medium">Health</th>
                    <th className="px-4 py-2 font-medium">Dependencies</th>
                    <th className="px-5 py-2 font-medium">Message</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                  {monitoring.modules.map((mod) => (
                    <tr key={mod.id}>
                      <td className="px-5 py-2.5">
                        <p className="font-medium">{mod.name}</p>
                        <p className="font-mono text-[11px] opacity-60">{mod.id}</p>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums">{mod.version}</td>
                      <td className={`px-4 py-2.5 font-medium whitespace-nowrap ${statusTextTone(mod.state)}`}>
                        {humanizeToken(mod.state)}
                      </td>
                      <td className={`px-4 py-2.5 font-medium whitespace-nowrap ${statusTextTone(mod.health.status)}`}>
                        {humanizeToken(mod.health.status)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] opacity-70">
                        {mod.dependencies.length > 0 ? mod.dependencies.join(', ') : '—'}
                      </td>
                      <td className="px-5 py-2.5 opacity-75">{mod.health.detail ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border overflow-hidden" style={cardSurfaceStyle}>
            <div className="px-5 py-3.5 border-b" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
              <h2 className="text-sm font-semibold">Recent Studio Kernel Events</h2>
            </div>
            {events.length === 0 ? (
              <p className="px-5 py-6 text-xs opacity-65">No kernel events emitted yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                      <th className="px-5 py-2 font-medium">Time</th>
                      <th className="px-4 py-2 font-medium">Event</th>
                      <th className="px-4 py-2 font-medium">Scope</th>
                      <th className="px-5 py-2 font-medium">Actor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                    {events.map((ev) => (
                      <tr key={ev.id}>
                        <td className="px-5 py-2 whitespace-nowrap tabular-nums opacity-70">
                          {formatShortTime(ev.timestamp)}
                        </td>
                        <td className="px-4 py-2 font-mono text-[11px]">{ev.type}</td>
                        <td className="px-4 py-2 opacity-75">
                          {ev.scope}
                          {ev.projectId ? ` · ${ev.projectId}` : ''}
                        </td>
                        <td className="px-5 py-2 opacity-75">{ev.actorId ?? 'system'}</td>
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
