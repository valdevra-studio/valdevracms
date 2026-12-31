import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Trash2 } from '@/src/valdevra/iconsReact';
import type {
  EsdpIntegrationRecord,
  IntegrationProviderKind,
} from '@/src/core/esdpTypes';
import {
  createEsdpIntegration,
  deleteEsdpIntegration,
  fetchEsdpIntegrations,
  revokeEsdpIntegration,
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

const KINDS: IntegrationProviderKind[] = [
  'git',
  'ci_cd',
  'build',
  'deployment',
  'monitoring',
  'notifications',
  'storage',
  'ai_provider',
  'external_api',
];

export function EsdpIntegrationsView() {
  const { snapshot } = useValdevraStore();
  const projects = snapshot?.projects ?? [];

  const [items, setItems] = useState<EsdpIntegrationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const [name, setName] = useState('');
  const [kind, setKind] = useState<IntegrationProviderKind>('git');
  const [provider, setProvider] = useState('');
  const [scope, setScope] = useState<'studio' | 'project'>('project');
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const [endpointHost, setEndpointHost] = useState('');
  const [secretEnvVarRef, setSecretEnvVarRef] = useState('');
  const [allowedScopes, setAllowedScopes] = useState('read:metadata');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEsdpIntegrations();
      setItems(res.integrations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load integrations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchEsdpIntegrations()
      .then((res) => {
        if (cancelled) return;
        setItems(res.integrations);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load integrations.');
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
    if (!name.trim() || !provider.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await createEsdpIntegration({
        name: name.trim(),
        kind,
        provider: provider.trim(),
        scope,
        projectId: scope === 'project' ? projectId : undefined,
        endpointHost: endpointHost.trim() || undefined,
        secretEnvVarRef: secretEnvVarRef.trim().toUpperCase() || undefined,
        permissionScopes: allowedScopes
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setName('');
      setProvider('');
      setEndpointHost('');
      setSecretEnvVarRef('');
      setFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Integration registration failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (id: string) => {
    setError(null);
    try {
      await revokeEsdpIntegration(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke integration.');
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await deleteEsdpIntegration(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete integration.');
    }
  };

  return (
    <div className="space-y-6">
      <EsdpPageHeader
        eyebrow="Ecosystem"
        title="Integrations Registry"
        description="Register external Git, CI/CD, build, deployment, monitoring, storage, webhook, and AI providers as secret-free metadata. Reference environment variable names only — the server rejects raw API keys, tokens, and private keys."
        actions={
          <>
            <EsdpActionButton onClick={() => void load()} loading={loading}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </EsdpActionButton>
            <EsdpActionButton variant="primary" onClick={() => setFormOpen((v) => !v)}>
              <Plus className="h-3.5 w-3.5" />
              Register Integration
            </EsdpActionButton>
          </>
        }
      />

      <div className="rounded-lg border px-4 py-3 text-xs opacity-80" style={mutedSurfaceStyle}>
        All registered entries remain in <span className="font-semibold">Unconfigured Credentials</span> status until real secrets and OAuth/webhook endpoints are provisioned in your deployment environment.
      </div>

      {error ? <EsdpErrorNotice message={error} onRetry={() => void load()} /> : null}

      {formOpen ? (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="rounded-xl border p-5 space-y-3"
          style={cardSurfaceStyle}
        >
          <h2 className="text-sm font-semibold">Register Provider Metadata</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Display name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="GitHub Release Mirror"
                className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Category</label>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as IntegrationProviderKind)}
                className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              >
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {humanizeToken(k)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Provider</label>
              <input
                type="text"
                required
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                placeholder="github, gitlab, cloudflare…"
                className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Scope</label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as 'studio' | 'project')}
                className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              >
                <option value="project">Project-scoped</option>
                <option value="studio">Studio-level (superadmin)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
            {scope === 'project' ? (
              <div className="space-y-1">
                <label className="block text-[11px] font-medium opacity-70">Target project</label>
                <select
                  required
                  value={projectId}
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
            ) : null}
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Endpoint hostname</label>
              <input
                type="text"
                value={endpointHost}
                onChange={(e) => setEndpointHost(e.target.value)}
                placeholder="api.github.com"
                className="w-full rounded-lg border px-2.5 py-2 text-xs font-mono bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Env var reference (name only)</label>
              <input
                type="text"
                value={secretEnvVarRef}
                onChange={(e) => setSecretEnvVarRef(e.target.value)}
                placeholder="GITHUB_TOKEN"
                className="w-full rounded-lg border px-2.5 py-2 text-xs font-mono bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Allowed scopes (comma-sep)</label>
              <input
                type="text"
                value={allowedScopes}
                onChange={(e) => setAllowedScopes(e.target.value)}
                placeholder="read:repo, deploy:preview"
                className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <EsdpActionButton onClick={() => setFormOpen(false)}>Cancel</EsdpActionButton>
            <EsdpActionButton type="submit" variant="primary" loading={saving}>
              Register
            </EsdpActionButton>
          </div>
        </form>
      ) : null}

      {loading && items.length === 0 ? (
        <EsdpLoadingState label="Loading registered integrations…" />
      ) : items.length === 0 ? (
        <div className="rounded-xl border p-8 text-center text-sm opacity-70" style={cardSurfaceStyle}>
          No integrations registered yet.
        </div>
      ) : (
        <section className="rounded-xl border overflow-hidden" style={cardSurfaceStyle}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                  <th className="px-5 py-2.5 font-medium">Name</th>
                  <th className="px-4 py-2.5 font-medium">Category / Provider</th>
                  <th className="px-4 py-2.5 font-medium">Scope</th>
                  <th className="px-4 py-2.5 font-medium">Env Ref</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Updated</th>
                  <th className="px-5 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-5 py-3">
                      <p className="font-medium">{item.name}</p>
                      {item.endpointHost ? (
                        <p className="font-mono text-[11px] opacity-60">{item.endpointHost}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {humanizeToken(item.kind)} · {item.provider}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px]">
                      {item.scope === 'studio' ? 'studio' : item.projectId}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] opacity-75">
                      {item.secretEnvVarRef ?? '—'}
                    </td>
                    <td className={`px-4 py-3 whitespace-nowrap font-medium ${statusTextTone(item.status)}`}>
                      {humanizeToken(item.status)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums opacity-70">
                      {formatShortTime(item.updatedAt)}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {item.status !== 'revoked' ? (
                          <EsdpActionButton onClick={() => void handleRevoke(item.id)}>
                            Revoke
                          </EsdpActionButton>
                        ) : null}
                        <EsdpActionButton variant="danger" onClick={() => void handleDelete(item.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </EsdpActionButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
