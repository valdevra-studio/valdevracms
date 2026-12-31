import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Trash2 } from '@/src/valdevra/iconsReact';
import type {
  EsdpAuditRecord,
  EsdpGovernancePolicy,
  GovernancePolicyScope,
  GovernanceRuleType,
} from '@/src/core/esdpTypes';
import {
  createEsdpGovernancePolicy,
  deleteEsdpGovernancePolicy,
  fetchEsdpAudit,
  fetchEsdpGovernancePolicies,
  updateEsdpGovernancePolicy,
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

const RULE_TYPES: GovernanceRuleType[] = [
  'require_release_approval',
  'require_backup_before_install',
  'block_untrusted_resource_exec',
  'enforce_project_secret_isolation',
  'require_ai_explicit_scope',
  'custom',
];

const SCOPES: GovernancePolicyScope[] = ['organization', 'project', 'catalog', 'resource'];

export function EsdpGovernanceAuditView() {
  const { snapshot } = useValdevraStore();
  const projects = snapshot?.projects ?? [];

  const [policies, setPolicies] = useState<EsdpGovernancePolicy[]>([]);
  const [audit, setAudit] = useState<EsdpAuditRecord[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [domainFilter, setDomainFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const limit = 25;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [scope, setScope] = useState<GovernancePolicyScope>('organization');
  const [policyProjectId, setPolicyProjectId] = useState('');
  const [ruleType, setRuleType] = useState<GovernanceRuleType>('require_release_approval');
  const [enforcement, setEnforcement] = useState<'audit' | 'enforce'>('enforce');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [polRes, audRes] = await Promise.all([
        fetchEsdpGovernancePolicies(),
        fetchEsdpAudit({
          domain: domainFilter || undefined,
          projectId: projectFilter || undefined,
          limit,
          offset,
        }),
      ]);
      setPolicies(polRes.policies);
      setAudit(audRes.records);
      setAuditTotal(audRes.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load governance and audit records.');
    } finally {
      setLoading(false);
    }
  }, [domainFilter, projectFilter, offset]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetchEsdpGovernancePolicies(),
      fetchEsdpAudit({
        domain: domainFilter || undefined,
        projectId: projectFilter || undefined,
        limit,
        offset,
      }),
    ])
      .then(([polRes, audRes]) => {
        if (cancelled) return;
        setPolicies(polRes.policies);
        setAudit(audRes.records);
        setAuditTotal(audRes.total);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load governance and audit records.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [domainFilter, projectFilter, offset]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await createEsdpGovernancePolicy({
        name: name.trim(),
        description: description.trim() || undefined,
        scope,
        projectId: scope === 'project' ? policyProjectId : undefined,
        ruleType,
        enforcement,
      });
      setName('');
      setDescription('');
      setFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Policy creation failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (pol: EsdpGovernancePolicy) => {
    setError(null);
    try {
      await updateEsdpGovernancePolicy(pol.id, { enabled: !pol.enabled });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update policy.');
    }
  };

  const handleToggleEnforcement = async (pol: EsdpGovernancePolicy) => {
    setError(null);
    try {
      await updateEsdpGovernancePolicy(pol.id, {
        enforcement: pol.enforcement === 'enforce' ? 'audit' : 'enforce',
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update policy mode.');
    }
  };

  const handleDelete = async (pol: EsdpGovernancePolicy) => {
    setError(null);
    try {
      await deleteEsdpGovernancePolicy(pol.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete policy.');
    }
  };

  return (
    <div className="space-y-6">
      <EsdpPageHeader
        eyebrow="Control & Compliance"
        title="Governance & Audit Trail"
        description="Configure Studio-level and project-scoped governance rules and inspect the append-only, role-scoped audit log."
        actions={
          <>
            <EsdpActionButton onClick={() => void load()} loading={loading}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </EsdpActionButton>
            <EsdpActionButton variant="primary" onClick={() => setFormOpen((v) => !v)}>
              <Plus className="h-3.5 w-3.5" />
              Add Policy
            </EsdpActionButton>
          </>
        }
      />

      {error ? <EsdpErrorNotice message={error} onRetry={() => void load()} /> : null}

      {formOpen ? (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="rounded-xl border p-5 space-y-3"
          style={cardSurfaceStyle}
        >
          <h2 className="text-sm font-semibold">New Governance Policy</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Policy name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Production Release Sign-off"
                className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Scope</label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as GovernancePolicyScope)}
                className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              >
                {SCOPES.map((s) => (
                  <option key={s} value={s}>
                    {humanizeToken(s)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Rule type</label>
              <select
                value={ruleType}
                onChange={(e) => setRuleType(e.target.value as GovernanceRuleType)}
                className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              >
                {RULE_TYPES.map((r) => (
                  <option key={r} value={r}>
                    {humanizeToken(r)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Enforcement</label>
              <select
                value={enforcement}
                onChange={(e) => setEnforcement(e.target.value as 'audit' | 'enforce')}
                className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              >
                <option value="enforce">Enforce (block violations)</option>
                <option value="audit">Audit (warn & log)</option>
              </select>
            </div>
          </div>
          {scope === 'project' ? (
            <div className="max-w-xs space-y-1">
              <label className="block text-[11px] font-medium opacity-70">Target project</label>
              <select
                required
                value={policyProjectId}
                onChange={(e) => setPolicyProjectId(e.target.value)}
                className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
              >
                <option value="">Select project…</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="space-y-1">
            <label className="block text-[11px] font-medium opacity-70">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain what this rule checks and why."
              className="w-full rounded-lg border px-2.5 py-2 text-xs bg-transparent"
              style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <EsdpActionButton onClick={() => setFormOpen(false)}>Cancel</EsdpActionButton>
            <EsdpActionButton type="submit" variant="primary" loading={saving}>
              Save Policy
            </EsdpActionButton>
          </div>
        </form>
      ) : null}

      <section className="rounded-xl border overflow-hidden" style={cardSurfaceStyle}>
        <div className="px-5 py-3.5 border-b flex items-center justify-between" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
          <h2 className="text-sm font-semibold">Governance Policies</h2>
          <span className="text-xs opacity-65 tabular-nums">{policies.length} total</span>
        </div>
        {loading && policies.length === 0 ? (
          <div className="p-5"><EsdpLoadingState label="Loading governance policies…" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                  <th className="px-5 py-2 font-medium">Policy</th>
                  <th className="px-4 py-2 font-medium">Scope</th>
                  <th className="px-4 py-2 font-medium">Rule</th>
                  <th className="px-4 py-2 font-medium">Mode</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-5 py-2 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                {policies.map((pol) => (
                  <tr key={pol.id}>
                    <td className="px-5 py-3">
                      <p className="font-medium">{pol.name}</p>
                      {pol.description ? (
                        <p className="text-[11px] opacity-65">{pol.description}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {humanizeToken(pol.scope)}
                      {pol.projectId ? ` · ${pol.projectId}` : ''}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] whitespace-nowrap">
                      {pol.ruleType}
                    </td>
                    <td className={`px-4 py-3 whitespace-nowrap font-medium ${statusTextTone(pol.enforcement)}`}>
                      {humanizeToken(pol.enforcement)}
                    </td>
                    <td className={`px-4 py-3 whitespace-nowrap font-medium ${pol.enabled ? 'text-emerald-700 dark:text-emerald-400' : 'opacity-60'}`}>
                      {pol.enabled ? 'Enabled' : 'Disabled'}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <EsdpActionButton onClick={() => void handleToggleEnforcement(pol)}>
                          {pol.enforcement === 'enforce' ? 'Switch to Audit' : 'Enforce'}
                        </EsdpActionButton>
                        <EsdpActionButton onClick={() => void handleToggleEnabled(pol)}>
                          {pol.enabled ? 'Disable' : 'Enable'}
                        </EsdpActionButton>
                        <EsdpActionButton variant="danger" onClick={() => void handleDelete(pol)}>
                          <Trash2 className="h-3.5 w-3.5" />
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
        <div
          className="flex flex-col gap-3 px-5 py-3.5 border-b sm:flex-row sm:items-center sm:justify-between"
          style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
        >
          <div>
            <h2 className="text-sm font-semibold">Append-Only Audit Log</h2>
            <p className="text-[11px] opacity-65 tabular-nums">{auditTotal} total matching records</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={domainFilter}
              onChange={(e) => {
                setOffset(0);
                setDomainFilter(e.target.value);
              }}
              className="rounded-lg border px-2.5 py-1.5 text-xs bg-transparent"
              style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
            >
              <option value="">All domains</option>
              <option value="projects">Projects</option>
              <option value="workflows">Workflows</option>
              <option value="governance">Governance</option>
              <option value="integrations">Integrations</option>
              <option value="ai-engineering">AI Engineering</option>
            </select>
            <select
              value={projectFilter}
              onChange={(e) => {
                setOffset(0);
                setProjectFilter(e.target.value);
              }}
              className="rounded-lg border px-2.5 py-1.5 text-xs bg-transparent"
              style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
            >
              <option value="">All projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        {audit.length === 0 ? (
          <p className="px-5 py-6 text-xs opacity-65">No matching audit entries found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b opacity-65" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                  <th className="px-5 py-2 font-medium">Timestamp</th>
                  <th className="px-4 py-2 font-medium">Domain</th>
                  <th className="px-4 py-2 font-medium">Action</th>
                  <th className="px-4 py-2 font-medium">Project</th>
                  <th className="px-4 py-2 font-medium">Actor</th>
                  <th className="px-4 py-2 font-medium">Outcome</th>
                  <th className="px-5 py-2 font-medium">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                {audit.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-5 py-2.5 whitespace-nowrap tabular-nums opacity-70">
                      {formatShortTime(ev.timestamp)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{humanizeToken(ev.domain)}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] whitespace-nowrap">{ev.action}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] whitespace-nowrap opacity-75">
                      {ev.projectId ?? 'studio'}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap opacity-75">{ev.actorId}</td>
                    <td className={`px-4 py-2.5 whitespace-nowrap font-medium ${statusTextTone(ev.outcome)}`}>
                      {humanizeToken(ev.outcome)}
                    </td>
                    <td className="px-5 py-2.5 opacity-80">{ev.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {auditTotal > limit ? (
          <div className="flex items-center justify-between border-t px-5 py-3 text-xs" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
            <span className="opacity-65 tabular-nums">
              Showing {offset + 1}–{Math.min(offset + limit, auditTotal)} of {auditTotal}
            </span>
            <div className="flex items-center gap-2">
              <EsdpActionButton
                disabled={offset === 0}
                onClick={() => setOffset((prev) => Math.max(0, prev - limit))}
              >
                Previous
              </EsdpActionButton>
              <EsdpActionButton
                disabled={offset + limit >= auditTotal}
                onClick={() => setOffset((prev) => prev + limit)}
              >
                Next
              </EsdpActionButton>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
