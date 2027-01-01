import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  Layers,
  Lock,
  Search,
  ShieldCheck,
  XCircle,
} from '@/src/valdevra/iconsReact';
import { ValdevraLink } from '@cmsvaldevra/sdk';
import { useValdevraStore } from '@/src/core/store';
import {
  VALDEVRA_MAP_ADRS,
  VALDEVRA_MAP_CORE_SUBSYSTEMS,
  VALDEVRA_MAP_IDENTITY,
  VALDEVRA_MAP_OWNERSHIP_BOUNDARIES,
  VALDEVRA_MAP_PRINCIPLES,
  VALDEVRA_MAP_SECTIONS,
  VALDEVRA_MAP_STUDIO_SUBSYSTEMS,
  buildMapCompatibilityReport,
  buildMapSbomReport,
  buildProjectMapManifest,
  evaluateMapFitnessChecks,
  validateAllProjectManifests,
  validateProjectMapManifest,
  type MapSpecSection,
} from '@/src/core/valdevraMapSpec';
import {
  getStudioAuthHeaders,
  getStudioAuthState,
  subscribeStudioAuth,
} from '@/src/core/studioAuthClient';
import { CatalogStatsStrip } from './CatalogStatsStrip';

interface SupplyChainAttestationView {
  sbom: {
    available: boolean;
    bomFormat: string | null;
    specVersion: string | null;
    serialNumber: string | null;
    generatedAt: string | null;
    totalComponents: number;
    workspaceCount: number;
    workspaceHashedCount: number;
    digestByName: Record<string, string>;
  };
  provenance: {
    available: boolean;
    statementType: string | null;
    predicateType: string | null;
    generatedAt: string | null;
    sourceRevision: string | null;
    signingStatus: string | null;
    sigstoreVerified: boolean;
    sbomLinked: boolean;
    workspaceCount: number;
    workspaceHashedCount: number;
    distBundleCount: number;
  };
}

type GovernanceTab = 'overview' | 'fitness' | 'compatibility' | 'studio' | 'core' | 'adrs' | 'sbom' | 'validator' | 'spec';

const TABS: { id: GovernanceTab; label: string }[] = [
  { id: 'overview', label: 'Overview & Boundaries' },
  { id: 'fitness', label: 'Fitness Checks' },
  { id: 'compatibility', label: 'Compatibility' },
  { id: 'studio', label: 'Control Plane (12)' },
  { id: 'core', label: 'Core Engine (12)' },
  { id: 'adrs', label: 'ADRs (8)' },
  { id: 'sbom', label: 'SBOM & Licenses' },
  { id: 'validator', label: 'Validator' },
  { id: 'spec', label: 'Specification (34)' },
];

const DOMAIN_FILTERS: { id: 'all' | MapSpecSection['domain']; label: string }[] = [
  { id: 'all', label: 'All Domains' },
  { id: 'foundation', label: 'Foundation' },
  { id: 'platform', label: 'Platform' },
  { id: 'extensions', label: 'Extensions' },
  { id: 'projects', label: 'Projects' },
  { id: 'operations', label: 'Operations' },
  { id: 'governance', label: 'Governance' },
];

export function ArchitectureGovernanceView() {
  const { snapshot } = useValdevraStore();
  const [activeTab, setActiveTab] = useState<GovernanceTab>('overview');
  const [specQuery, setSpecQuery] = useState('');
  const [sbomQuery, setSbomQuery] = useState('');
  const [sbomScopeFilter, setSbomScopeFilter] = useState<'all' | 'canonical' | 'compatibility-alias' | 'third-party'>('all');
  const [domainFilter, setDomainFilter] = useState<'all' | MapSpecSection['domain']>('all');
  const [copiedJson, setCopiedJson] = useState(false);
  const [validatorInput, setValidatorInput] = useState('');
  const [validatorProjectId, setValidatorProjectId] = useState('');
  const [showAllSbom, setShowAllSbom] = useState(false);
  const [auth, setAuth] = useState(() => getStudioAuthState());
  useEffect(() => subscribeStudioAuth(setAuth), []);
  const canQuerySupplyChain = auth.authenticated && auth.user?.role === 'superadmin';
  const [supplyChain, setSupplyChain] = useState<SupplyChainAttestationView | null>(null);
  const [supplyChainStatus, setSupplyChainStatus] = useState<'idle' | 'loaded' | 'unavailable'>('idle');

  useEffect(() => {
    if (activeTab !== 'sbom' || !canQuerySupplyChain) return;
    let cancelled = false;
    fetch('/api/studio/map/supply-chain', {
      credentials: 'same-origin',
      headers: {
        ...getStudioAuthHeaders(),
      },
    })
      .then((res) => (res.ok ? (res.json() as Promise<SupplyChainAttestationView>) : null))
      .then((data) => {
        if (cancelled) return;
        setSupplyChain(data);
        setSupplyChainStatus(data ? 'loaded' : 'unavailable');
      })
      .catch(() => {
        if (cancelled) return;
        setSupplyChainStatus('unavailable');
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, canQuerySupplyChain]);

  const effectiveSupplyChain = canQuerySupplyChain ? supplyChain : null;

  const fitnessReport = useMemo(() => {
    if (!snapshot) return null;
    return evaluateMapFitnessChecks(snapshot);
  }, [snapshot]);

  const sbomReport = useMemo(() => buildMapSbomReport(), []);

  const compatibilityReport = useMemo(() => {
    if (!snapshot) return null;
    return buildMapCompatibilityReport(snapshot);
  }, [snapshot]);

  const validationResult = useMemo(() => {
    const trimmed = validatorInput.trim();
    if (!trimmed) return null;
    return validateProjectMapManifest(trimmed, snapshot?.corePluginCatalogIds ?? []);
  }, [validatorInput, snapshot?.corePluginCatalogIds]);

  const fleetAudit = useMemo(() => {
    if (!snapshot) return null;
    return validateAllProjectManifests(snapshot);
  }, [snapshot]);

  const handleLoadProjectManifest = (projectId: string) => {
    setValidatorProjectId(projectId);
    if (!snapshot || !projectId) {
      setValidatorInput('');
      return;
    }
    const manifest = buildProjectMapManifest(snapshot, projectId);
    if (manifest) {
      setValidatorInput(JSON.stringify(manifest, null, 2));
    }
  };

  const filteredSbomComponents = useMemo(() => {
    const q = sbomQuery.trim().toLowerCase();
    return sbomReport.components.filter((c) => {
      if (sbomScopeFilter !== 'all' && c.aliasStatus !== sbomScopeFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.canonicalName.toLowerCase().includes(q) ||
        c.license.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
      );
    });
  }, [sbomReport.components, sbomQuery, sbomScopeFilter]);

  const filteredSections = useMemo(() => {
    const q = specQuery.trim().toLowerCase();
    return VALDEVRA_MAP_SECTIONS.filter((sec) => {
      if (domainFilter !== 'all' && sec.domain !== domainFilter) return false;
      if (!q) return true;
      return (
        String(sec.number).includes(q) ||
        sec.title.toLowerCase().includes(q) ||
        sec.primaryPattern.toLowerCase().includes(q) ||
        sec.summary.toLowerCase().includes(q) ||
        sec.adopted.some((a) => a.toLowerCase().includes(q)) ||
        sec.excluded.some((e) => e.toLowerCase().includes(q))
      );
    });
  }, [specQuery, domainFilter]);

  const buildExportPayload = () =>
    JSON.stringify(
      {
        identity: VALDEVRA_MAP_IDENTITY,
        fitness: fitnessReport,
        ownershipBoundaries: VALDEVRA_MAP_OWNERSHIP_BOUNDARIES,
        studioSubsystems: VALDEVRA_MAP_STUDIO_SUBSYSTEMS,
        coreSubsystems: VALDEVRA_MAP_CORE_SUBSYSTEMS,
        adrs: VALDEVRA_MAP_ADRS,
        sbomSummary: {
          format: sbomReport.format,
          totalComponents: sbomReport.totalComponents,
          licensedComponents: sbomReport.licensedComponents,
          checksumCoveragePercent: sbomReport.checksumCoveragePercent,
          licenseBreakdown: sbomReport.licenseBreakdown,
        },
        principles: VALDEVRA_MAP_PRINCIPLES,
        sections: VALDEVRA_MAP_SECTIONS,
      },
      null,
      2
    );

  const downloadJsonFile = (filename: string, payload: string) => {
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadSbomJson = () => {
    downloadJsonFile(
      `valdevra-map-sbom-v${VALDEVRA_MAP_IDENTITY.version}.json`,
      JSON.stringify(sbomReport, null, 2)
    );
  };

  const handleDownloadFleetAuditJson = () => {
    if (!fleetAudit) return;
    downloadJsonFile(
      `valdevra-map-fleet-audit-v${VALDEVRA_MAP_IDENTITY.version}.json`,
      JSON.stringify(fleetAudit, null, 2)
    );
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(buildExportPayload());
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      setCopiedJson(false);
    }
  };

  const handleDownloadJson = () => {
    downloadJsonFile(
      `valdevra-map-spec-v${VALDEVRA_MAP_IDENTITY.version}.json`,
      buildExportPayload()
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400">
              {VALDEVRA_MAP_IDENTITY.platformIdentity} · v{VALDEVRA_MAP_IDENTITY.version}
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {VALDEVRA_MAP_IDENTITY.architectureProfile}
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
              {VALDEVRA_MAP_IDENTITY.configurationStatus}
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Architecture Governance Center
          </h1>
          <p className="max-w-3xl text-sm text-slate-600 dark:text-slate-300">
            Canonical Valdevra MAP v{VALDEVRA_MAP_IDENTITY.version} specification, explicit ownership boundaries, subsystem maps, and live fitness validation across the running Control Plane.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyJson()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            {copiedJson ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedJson ? 'Copied JSON' : 'Copy Contract'}
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export Spec JSON
          </button>
        </div>
      </div>

      {/* Standard Component Count / Governance KPI Strip */}
      <CatalogStatsStrip
        ariaLabel="Valdevra MAP architecture summary"
        cols={5}
        items={[
          {
            id: 'map-fitness',
            label: 'Fitness Score',
            value: fitnessReport ? `${fitnessReport.scorePercent}%` : '—',
            subtitle: fitnessReport
              ? `${fitnessReport.passed}/${fitnessReport.totalChecks} passing`
              : 'Evaluating…',
            tone:
              !fitnessReport
                ? 'default'
                : fitnessReport.failed > 0
                  ? 'amber'
                  : fitnessReport.warnings > 0
                    ? 'amber'
                    : 'emerald',
            icon: ShieldCheck,
            active: activeTab === 'fitness',
            onClick: () => setActiveTab('fitness'),
          },
          {
            id: 'map-boundaries',
            label: 'Ownership Layers',
            value: VALDEVRA_MAP_OWNERSHIP_BOUNDARIES.length,
            subtitle: 'Studio to Projects',
            icon: Lock,
            active: activeTab === 'overview',
            onClick: () => setActiveTab('overview'),
          },
          {
            id: 'map-studio',
            label: 'Studio Subsystems',
            value: VALDEVRA_MAP_STUDIO_SUBSYSTEMS.length,
            subtitle: 'Control Plane modules',
            icon: Layers,
            active: activeTab === 'studio',
            onClick: () => setActiveTab('studio'),
          },
          {
            id: 'map-core',
            label: 'Core Subsystems',
            value: VALDEVRA_MAP_CORE_SUBSYSTEMS.length,
            subtitle: 'Infrastructure engines',
            icon: Cpu,
            active: activeTab === 'core',
            onClick: () => setActiveTab('core'),
          },
          {
            id: 'map-sections',
            label: 'Spec Sections',
            value: VALDEVRA_MAP_SECTIONS.length,
            subtitle: `${VALDEVRA_MAP_PRINCIPLES.length} core principles`,
            icon: BookOpen,
            active: activeTab === 'spec',
            onClick: () => setActiveTab('spec'),
          },
        ]}
      />

      {/* Tab Navigation */}
      <div
        role="tablist"
        aria-label="Architecture governance sections"
        className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800"
      >
        {TABS.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveTab(tab.id)}
              className={`whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                isSelected
                  ? 'border-slate-900 text-slate-900 dark:border-slate-100 dark:text-slate-100'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Overview & Boundaries */}
      {activeTab === 'overview' ? (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400">
              Final Architecture Identity
            </p>
            <p className="mt-2 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              {VALDEVRA_MAP_IDENTITY.finalArchitectureIdentity}
            </p>
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Global Architectural Ownership Matrix (Sections 28 & 33)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Explicit responsibilities and forbidden cross-boundary ownership rules across all nine ecosystem elements.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Element</th>
                    <th className="px-4 py-2.5">Role</th>
                    <th className="px-4 py-2.5">Owns</th>
                    <th className="px-4 py-2.5">Must Not Own</th>
                    <th className="px-4 py-2.5 text-right">Workspace</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {VALDEVRA_MAP_OWNERSHIP_BOUNDARIES.map((b) => (
                    <tr key={b.id} className="align-top">
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {b.element}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {b.role}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        <ul className="list-disc space-y-0.5 pl-4">
                          {b.owns.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                        <ul className="list-disc space-y-0.5 pl-4">
                          {b.mustNotOwn.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {b.route ? (
                          <ValdevraLink
                            href={b.route}
                            className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                          >
                            Open
                            <ArrowRight className="h-3 w-3" />
                          </ValdevraLink>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Fundamental Architectural Principles (Section 34)
            </h2>
            <ol className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-xs text-slate-700 dark:text-slate-300 md:grid-cols-2">
              {VALDEVRA_MAP_PRINCIPLES.map((principle, idx) => (
                <li key={principle} className="flex items-start gap-2.5">
                  <span className="mt-0.5 w-5 shrink-0 font-mono text-[11px] font-semibold tabular-nums text-slate-400 dark:text-slate-500">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span>{principle}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      ) : null}

      {/* Tab 2: Live Fitness Checks */}
      {activeTab === 'fitness' && fitnessReport ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Live Architecture Fitness Validation (Section 22)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {fitnessReport.passed} passed · {fitnessReport.warnings} warnings · {fitnessReport.failed} failed
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Evaluated {new Date(fitnessReport.evaluatedAt).toLocaleTimeString()}
            </span>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {fitnessReport.checks.map((check) => {
              const Icon =
                check.status === 'pass'
                  ? CheckCircle2
                  : check.status === 'warn'
                    ? AlertTriangle
                    : XCircle;
              const iconClass =
                check.status === 'pass'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : check.status === 'warn'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-rose-600 dark:text-rose-400';

              return (
                <div
                  key={check.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconClass}`} aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {check.title}
                        </p>
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                          §{check.section} · {check.category}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                        {check.detail}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 pl-7 sm:pl-0">
                    <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                      {check.metric}
                    </span>
                    {check.actionHref && check.actionLabel ? (
                      <ValdevraLink
                        href={check.actionHref}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {check.actionLabel}
                        <ArrowRight className="h-3 w-3" />
                      </ValdevraLink>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Tab 3: Studio Control Plane Subsystems */}
      {activeTab === 'studio' ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {VALDEVRA_MAP_STUDIO_SUBSYSTEMS.map((sub, idx) => (
            <div
              key={sub.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                    Subsystem {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    {sub.status}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {sub.name}
                </h3>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {sub.responsibility}
                </p>
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] dark:border-slate-800">
                <span className="font-mono text-slate-500 dark:text-slate-400 truncate pr-2">
                  {sub.backingView}
                </span>
                <ValdevraLink
                  href={sub.route}
                  className="inline-flex items-center gap-1 font-semibold text-slate-800 hover:underline dark:text-slate-100 shrink-0"
                >
                  Open
                  <ArrowRight className="h-3 w-3" />
                </ValdevraLink>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Tab 4: Core Engine Subsystems */}
      {activeTab === 'core' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Core Engine Subsystems (Section 30)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Minimal shared infrastructure modules mapped directly to their workspace implementations.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 w-10">#</th>
                  <th className="px-4 py-2.5">Subsystem</th>
                  <th className="px-4 py-2.5">Responsibility</th>
                  <th className="px-4 py-2.5">Module Path</th>
                  <th className="px-4 py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {VALDEVRA_MAP_CORE_SUBSYSTEMS.map((sub, idx) => (
                  <tr key={sub.id}>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {sub.name}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {sub.responsibility}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {sub.modulePath}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        {sub.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Tab 5: Architecture Decision Records (ADRs) */}
      {activeTab === 'adrs' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Architecture Decision Records (Section 22)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Formal decisions capturing context, adopted patterns, rejected alternatives, and trade-offs.
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {VALDEVRA_MAP_ADRS.length} accepted
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {VALDEVRA_MAP_ADRS.map((adr) => (
              <article
                key={adr.id}
                className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                      {adr.id} · Sections {adr.sections.map((s) => `§${s}`).join(', ')}
                    </span>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {adr.title}
                    </h3>
                  </div>
                  <span className="shrink-0 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                    {adr.status}
                  </span>
                </div>
                <div className="space-y-1.5 text-xs">
                  <p className="text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">Context: </span>
                    {adr.context}
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">Decision: </span>
                    {adr.decision}
                  </p>
                </div>
                {adr.rejectedAlternatives.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                      Rejected:
                    </span>
                    {adr.rejectedAlternatives.map((alt) => (
                      <span
                        key={alt}
                        className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 line-through dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400"
                      >
                        {alt}
                      </span>
                    ))}
                  </div>
                ) : null}
                <ul className="list-disc space-y-0.5 border-t border-slate-100 pt-2.5 pl-4 text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-400">
                  {adr.consequences.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      ) : null}

      {/* Tab 6: Live SBOM & License Inventory */}
      {activeTab === 'sbom' ? (
        <div className="space-y-4">
          <CatalogStatsStrip
            ariaLabel="SBOM and license summary"
            cols={4}
            items={[
              {
                id: 'sbom-total',
                label: 'Total Packages',
                value: sbomReport.totalComponents,
                subtitle: `${sbomReport.format}`,
                icon: Layers,
              },
              {
                id: 'sbom-licensed',
                label: 'Licensed Metadata',
                value: `${sbomReport.licensedComponents}/${sbomReport.totalComponents}`,
                subtitle:
                  sbomReport.missingLicenseCount === 0
                    ? '100% declared'
                    : `${sbomReport.missingLicenseCount} missing`,
                tone: sbomReport.missingLicenseCount === 0 ? 'emerald' : 'amber',
                icon: ShieldCheck,
              },
              {
                id: 'sbom-checksums',
                label: 'Digests Declared',
                value: `${sbomReport.checksumCoveragePercent}%`,
                subtitle: 'SHA-256 & workspace refs',
                tone: sbomReport.checksumCoveragePercent === 100 ? 'emerald' : 'amber',
                icon: CheckCircle2,
              },
              {
                id: 'sbom-canonical',
                label: 'Canonical Scope',
                value: sbomReport.canonicalCount,
                subtitle: `${sbomReport.compatibilityAliasCount} alias · ${sbomReport.thirdPartyCount} 3P`,
                icon: Lock,
              },
            ]}
          />

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Workspace Supply-Chain Attestation
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Live release artifacts produced by <code className="font-mono">npm run build:packages</code> and <code className="font-mono">npm run release:gate</code>.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] shrink-0">
                {!auth.authenticated ? (
                  <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    Sign in to Studio server for live SHA-256 digests
                  </span>
                ) : !canQuerySupplyChain ? (
                  <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    SuperAdmin session required
                  </span>
                ) : supplyChainStatus === 'unavailable' ? (
                  <span className="rounded bg-amber-50 px-2 py-0.5 font-mono font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                    Attestation endpoint unavailable
                  </span>
                ) : (
                  <>
                    <span
                      className={`rounded px-2 py-0.5 font-mono font-semibold ${
                        effectiveSupplyChain?.sbom.available
                          ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {effectiveSupplyChain?.sbom.available
                        ? `CycloneDX ${effectiveSupplyChain.sbom.specVersion ?? '1.5'} · ${effectiveSupplyChain.sbom.workspaceHashedCount}/${effectiveSupplyChain.sbom.workspaceCount} SHA-256`
                        : supplyChainStatus === 'idle'
                          ? 'Loading CycloneDX SBOM…'
                          : 'CycloneDX SBOM not generated'}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 font-mono font-semibold ${
                        effectiveSupplyChain?.provenance.available && effectiveSupplyChain.provenance.sbomLinked
                          ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {effectiveSupplyChain?.provenance.available
                        ? `in-toto v1 · ${effectiveSupplyChain.provenance.signingStatus ?? 'unsigned-local'}${effectiveSupplyChain.provenance.sbomLinked ? ' · SBOM linked' : ''}`
                        : supplyChainStatus === 'idle'
                          ? 'Loading provenance…'
                          : 'Provenance not generated'}
                    </span>
                  </>
                )}
              </div>
            </div>
            {effectiveSupplyChain?.sbom.available || effectiveSupplyChain?.provenance.available ? (
              <div className="mt-3 grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 text-[11px] sm:grid-cols-3 dark:border-slate-800">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">SBOM Components: </span>
                  <span className="font-mono font-semibold text-slate-800 tabular-nums dark:text-slate-100">
                    {effectiveSupplyChain?.sbom.totalComponents ?? 0}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Dist Bundles Hashed: </span>
                  <span className="font-mono font-semibold text-slate-800 tabular-nums dark:text-slate-100">
                    {effectiveSupplyChain?.provenance.distBundleCount ?? 0}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Sigstore Signing: </span>
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {effectiveSupplyChain?.provenance.sigstoreVerified ? 'Verified' : 'External prerequisite'}
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-100">Licenses:</span>
              {sbomReport.licenseBreakdown.map((entry) => (
                <span
                  key={entry.license}
                  className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <span>{entry.license}</span>
                  <span className="font-bold tabular-nums">{entry.count}</span>
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={handleDownloadSbomJson}
              className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 cursor-pointer shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Export SBOM JSON
            </button>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <label className="relative block w-full sm:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={sbomQuery}
                onChange={(e) => setSbomQuery(e.target.value)}
                placeholder="Filter packages by name, license, or category..."
                className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-slate-400"
              />
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${sbomReport.totalComponents})` },
                  { id: 'canonical', label: `Canonical (${sbomReport.canonicalCount})` },
                  { id: 'compatibility-alias', label: `Alias (${sbomReport.compatibilityAliasCount})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSbomScopeFilter(f.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    sbomScopeFilter === f.id
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Package</th>
                    <th className="px-4 py-2.5">Version</th>
                    <th className="px-4 py-2.5">License</th>
                    <th className="px-4 py-2.5">Scope Status</th>
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5 text-right">Deps</th>
                    <th className="px-4 py-2.5">Digest</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {(showAllSbom ? filteredSbomComponents : filteredSbomComponents.slice(0, 60)).map((comp) => (
                    <tr key={comp.id}>
                      <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {comp.canonicalName}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {comp.version}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {comp.license}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            comp.aliasStatus === 'canonical'
                              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : comp.aliasStatus === 'compatibility-alias'
                                ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {comp.aliasStatus}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {comp.category}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                        {comp.requiredDepsCount}
                      </td>
                      {(() => {
                        const verifiedSha =
                          effectiveSupplyChain?.sbom.digestByName[comp.canonicalName] ??
                          effectiveSupplyChain?.sbom.digestByName[comp.name];
                        const displayDigest = verifiedSha ? `sha256:${verifiedSha}` : comp.checksum;
                        return (
                          <td
                            className="px-4 py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap"
                            title={displayDigest || 'missing'}
                          >
                            {verifiedSha ? (
                              <span>
                                <span className="text-emerald-700 dark:text-emerald-400">sha256:</span>
                                <span className="text-slate-700 dark:text-slate-200">
                                  {verifiedSha.slice(0, 10)}…{verifiedSha.slice(-6)}
                                </span>
                              </span>
                            ) : !comp.checksum ? (
                              <span className="text-amber-700 dark:text-amber-400">missing</span>
                            ) : comp.checksum.startsWith('workspace:') ? (
                              <span>
                                <span className="text-slate-400 dark:text-slate-500">workspace:</span>
                                <span className="text-slate-700 dark:text-slate-300">
                                  {comp.checksum.slice('workspace:'.length)}
                                </span>
                              </span>
                            ) : comp.checksum.length > 22 ? (
                              `${comp.checksum.slice(0, 13)}…${comp.checksum.slice(-6)}`
                            ) : (
                              comp.checksum
                            )}
                          </td>
                        );
                      })()}
                    </tr>
                  ))}
                  {filteredSbomComponents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                        No SBOM components match your filter.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
            {filteredSbomComponents.length > 60 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <span>
                  Showing {showAllSbom ? filteredSbomComponents.length : 60} of {filteredSbomComponents.length} matching packages.
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllSbom((prev) => !prev)}
                  className="font-semibold text-slate-800 hover:underline dark:text-slate-100 cursor-pointer"
                >
                  {showAllSbom ? 'Show first 60' : `Show all ${filteredSbomComponents.length}`}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Tab: Compatibility Matrix & Extension Certification */}
      {activeTab === 'compatibility' && compatibilityReport ? (
        <div className="space-y-4">
          <CatalogStatsStrip
            ariaLabel="Compatibility and certification summary"
            cols={4}
            items={[
              {
                id: 'compat-sdk',
                label: 'Platform SDK',
                value: `v${compatibilityReport.platformSdkVersion}`,
                subtitle: 'Frozen @cmsvaldevra/sdk',
                icon: Cpu,
              },
              {
                id: 'compat-artifacts',
                label: 'Tracked Artifacts',
                value: compatibilityReport.totalArtifacts,
                subtitle: `${compatibilityReport.layers.length} architectural layers`,
                icon: Layers,
              },
              {
                id: 'compat-certified',
                label: 'Certified',
                value: compatibilityReport.totalCertified,
                subtitle: `of ${compatibilityReport.totalArtifacts} passing checks`,
                tone: 'emerald',
                icon: ShieldCheck,
              },
              {
                id: 'compat-quarantined',
                label: 'Quarantined',
                value: compatibilityReport.totalQuarantined,
                subtitle: compatibilityReport.totalQuarantined === 0 ? 'All healthy' : 'Needs attention',
                tone: compatibilityReport.totalQuarantined === 0 ? 'emerald' : 'amber',
                icon: compatibilityReport.totalQuarantined === 0 ? CheckCircle2 : AlertTriangle,
              },
            ]}
          />

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Layer Certification Matrix (Sections 6 & 22)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Live certification status across every platform and extension artifact layer.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Layer</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                    <th className="px-4 py-2.5 text-right">Certified</th>
                    <th className="px-4 py-2.5 text-right">Quarantined</th>
                    <th className="px-4 py-2.5">SDK Target</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Open</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {compatibilityReport.layers.map((row) => (
                    <tr key={row.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {row.layer}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {row.totalArtifacts}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {row.certifiedCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {row.quarantinedCount}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {row.sdkTarget}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                            row.status === 'certified'
                              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <ValdevraLink
                          href={row.route}
                          className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                        >
                          View
                          <ArrowRight className="h-3 w-3" />
                        </ValdevraLink>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                SDK API Version Compatibility Matrix
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Grouped from cataloged package metadata against active platform SDK v{compatibilityReport.platformSdkVersion}.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Declared SDK API</th>
                    <th className="px-4 py-2.5 text-right">Packages</th>
                    <th className="px-4 py-2.5">Compatibility</th>
                    <th className="px-4 py-2.5">Examples</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {compatibilityReport.sdkMatrix.map((entry) => (
                    <tr key={entry.sdkApiVersion}>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {entry.sdkApiVersion}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {entry.packageCount}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            entry.matchesPlatformSdk
                              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                          }`}
                        >
                          {entry.matchesPlatformSdk ? 'Compatible' : 'Check Range'}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {entry.examplePackages.join(', ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* Tab: Project Manifest & Contract Validator */}
      {activeTab === 'validator' ? (
        <div className="space-y-4">
          {fleetAudit && fleetAudit.totalProjects > 0 ? (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Live Project Fleet Integrity Audit (Sections 6, 31 &amp; 32)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {fleetAudit.validProjects}/{fleetAudit.totalProjects} valid contracts · {fleetAudit.isolatedProjects}/{fleetAudit.totalProjects} isolated · {fleetAudit.verifiedDigests}/{fleetAudit.totalProjects} verified lockfile digests
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadFleetAuditJson}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Audit JSON
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Project</th>
                      <th className="px-4 py-2.5">Lockfile Digest</th>
                      <th className="px-4 py-2.5 text-right">Extensions</th>
                      <th className="px-4 py-2.5">Isolation</th>
                      <th className="px-4 py-2.5">Contract</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {fleetAudit.rows.map((row) => (
                      <tr key={row.projectId}>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{row.name}</span>
                          <span className="ml-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {row.slug}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {row.lockfileDigest}
                          <span
                            className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-sans font-semibold ${
                              row.digestStatus === 'verified'
                                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                            }`}
                          >
                            {row.digestStatus}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {row.enabledCount}/{row.installedCount}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                              row.boundaryStatus === 'isolated'
                                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                            }`}
                          >
                            {row.boundaryStatus}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                              row.valid
                                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                            }`}
                          >
                            {row.valid ? 'Valid' : `${row.errorCount} err`}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleLoadProjectManifest(row.projectId)}
                            className="font-semibold text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Project Manifest Contract Validator (Sections 6, 16 &amp; 31)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Load any isolated project manifest or paste JSON to verify identity, lockfile scope, recomputed FNV-1a digest integrity, and core-isolation boundaries.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                aria-label="Load manifest from project"
                value={validatorProjectId}
                onChange={(e) => handleLoadProjectManifest(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="">Load from project…</option>
                {(snapshot?.projects ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.slug})
                  </option>
                ))}
              </select>
              {validatorInput ? (
                <button
                  type="button"
                  onClick={() => {
                    setValidatorInput('');
                    setValidatorProjectId('');
                  }}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <label htmlFor="map-manifest-validator-input" className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Manifest JSON (Valdevra-MAP-Project/2.0)
              </label>
              <textarea
                id="map-manifest-validator-input"
                value={validatorInput}
                onChange={(e) => setValidatorInput(e.target.value)}
                spellCheck={false}
                placeholder={'{\n  "format": "Valdevra-MAP-Project/2.0",\n  "specVersion": "2.0.0",\n  ...\n}'}
                className="h-80 w-full rounded-xl border border-slate-300 bg-white p-3.5 font-mono text-[11px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
              />
            </div>

            <div className="flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  Validation Report
                </h3>
                {validationResult ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      validationResult.valid
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                    }`}
                  >
                    {validationResult.valid ? 'Contract Valid' : 'Contract Invalid'}
                  </span>
                ) : null}
              </div>

              {!validationResult ? (
                <div className="flex flex-1 items-center justify-center p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Select a project from the dropdown or paste a project manifest JSON to run contract validation.
                </div>
              ) : (
                <div className="flex-1 divide-y divide-slate-200 overflow-y-auto dark:divide-slate-800">
                  <div className="grid grid-cols-4 divide-x divide-slate-200 px-2 py-3 text-center text-xs dark:divide-slate-800">
                    <div>
                      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Errors</p>
                      <p className={`mt-0.5 text-lg font-bold tabular-nums ${validationResult.errorCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {validationResult.errorCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Warnings</p>
                      <p className={`mt-0.5 text-lg font-bold tabular-nums ${validationResult.warningCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-700 dark:text-slate-200'}`}>
                        {validationResult.warningCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Digest</p>
                      <p className={`mt-1 text-[11px] font-semibold capitalize ${
                        validationResult.digestStatus === 'verified'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : validationResult.digestStatus === 'mismatch'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}>
                        {validationResult.digestStatus}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Project ID</p>
                      <p className="mt-1 truncate px-1 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        {validationResult.checkedProjectId ?? '—'}
                      </p>
                    </div>
                  </div>

                  {validationResult.issues.length === 0 ? (
                    <div className="flex items-center gap-2.5 p-5 text-xs text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>All Valdevra MAP v2.0.0 manifest contract, lockfile scope, and isolation rules passed.</span>
                    </div>
                  ) : (
                    validationResult.issues.map((issue, idx) => (
                      <div key={`${issue.code}-${idx}`} className="flex items-start gap-2.5 px-4 py-3 text-xs">
                        {issue.severity === 'error' ? (
                          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                              {issue.field}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                              {issue.code}
                            </span>
                          </div>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-300">{issue.message}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Tab 7: Full 34-Section Specification Reference */}
      {activeTab === 'spec' ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <label className="relative block w-full sm:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={specQuery}
                onChange={(e) => setSpecQuery(e.target.value)}
                placeholder="Search 34 sections, patterns, or exclusions..."
                className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-slate-400"
              />
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {DOMAIN_FILTERS.map((df) => (
                <button
                  key={df.id}
                  type="button"
                  onClick={() => setDomainFilter(df.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    domainFilter === df.id
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {df.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {filteredSections.map((sec) => (
              <article
                key={sec.number}
                className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                      Section {sec.number} · {sec.domain}
                    </span>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {sec.title}
                    </h3>
                  </div>
                  <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {sec.primaryPattern}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {sec.summary}
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {sec.adopted.map((item) => (
                    <span
                      key={item}
                      className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      {item}
                    </span>
                  ))}
                  {sec.excluded.map((item) => (
                    <span
                      key={item}
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 line-through dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </article>
            ))}
          </div>

          {filteredSections.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              No specification sections match your current search or domain filter.
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
