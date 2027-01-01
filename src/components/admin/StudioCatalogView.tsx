import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  LayoutDashboard,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Store,
} from '@/src/valdevra/iconsReact';
import { ValdevraLink } from '@cmsvaldevra/sdk';
import {
  fetchStudioCatalogOverview,
  fetchStudioCatalogValidation,
  type StudioCatalogOverview,
  type StudioCatalogValidationReport,
} from '@/src/core/catalogDomainClient';
import { cmsRoutes } from '@/src/core/routes';
import { useValdevraStore } from '@/src/core/store';
import { getStudioAuthState, subscribeStudioAuth } from '@/src/core/studioAuthClient';
import { activateDashboardThemeWithDependencies } from '@/src/core/themeActivation';
import {
  BUILTIN_DASHBOARD_THEMES,
  STUDIO_CORE_DASHBOARD_SCOPE,
} from '@/src/catalog/dashboardThemesCatalog';
import { CORE_PRO_PLUGIN_ID, CORE_PRO_SECTIONS, CORE_PRO_VERSION } from '@/src/modules/core-pro';
import { StudioAuthPanel } from './StudioAuthPanel';
import { CatalogStatsStrip } from './CatalogStatsStrip';
import { ThemesManagerView } from './ThemesManagerView';

type StudioCatalogTab = 'core-dashboard' | 'dashboard-themes';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function StudioCatalogView() {
  const { kernel, snapshot } = useValdevraStore();
  const [auth, setAuth] = useState(() => getStudioAuthState());
  useEffect(() => subscribeStudioAuth(setAuth), []);
  const [activeTab, setActiveTab] = useState<StudioCatalogTab>('core-dashboard');
  const [overview, setOverview] = useState<StudioCatalogOverview | null>(null);
  const [validation, setValidation] = useState<StudioCatalogValidationReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [switchingThemeId, setSwitchingThemeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const [ov, val] = await Promise.all([
        fetchStudioCatalogOverview(),
        fetchStudioCatalogValidation(),
      ]);
      setOverview(ov);
      setValidation(val);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load Studio Catalog.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!auth.authenticated) return;
    let cancelled = false;
    (async () => {
      try {
        const [ov, val] = await Promise.all([
          fetchStudioCatalogOverview(),
          fetchStudioCatalogValidation(),
        ]);
        if (!cancelled) {
          setOverview(ov);
          setValidation(val);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load Studio Catalog.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [auth.authenticated]);

  const userDashboardThemeCount = kernel ? kernel.getUserDashboardThemeIds().length : 0;
  const activeDashboardTheme = kernel ? kernel.getActiveDashboardTheme() : null;
  const coreProEnabled = Boolean(snapshot?.enabledCorePlugins?.includes(CORE_PRO_PLUGIN_ID));
  const coreModuleCount = overview?.coreModuleCount ?? snapshot?.corePluginCatalogIds?.length ?? 0;

  const handleActivateStudioLayout = async (themeId: string) => {
    if (!kernel) return;
    setSwitchingThemeId(themeId);
    try {
      await activateDashboardThemeWithDependencies(kernel, themeId, {
        includeOptional: false,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not switch Studio Core Dashboard theme.');
    } finally {
      setSwitchingThemeId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Cpu className="h-5 w-5 text-slate-900 dark:text-slate-100" aria-hidden="true" />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Studio Catalog
            </h1>
            <span className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Valdevra MAP Studio · Core Only
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Integrated Core Dashboard for protected Studio kernel modules, infrastructure extensions, and Control Plane Dashboard Themes. Project assets live separately in Project Catalog.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ValdevraLink
            href={cmsRoutes.catalog('plugins')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Store className="h-3.5 w-3.5" aria-hidden="true" />
            Open Project Catalog
          </ValdevraLink>
          {activeTab === 'core-dashboard' ? (
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={busy || !auth.authenticated}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
              Re-verify Integrity
            </button>
          ) : null}
        </div>
      </div>

      {/* Studio Catalog Primary Tabs */}
      <div
        role="tablist"
        aria-label="Studio Catalog sections"
        className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'core-dashboard'}
          onClick={() => setActiveTab('core-dashboard')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'core-dashboard'
              ? 'border-slate-900 text-slate-900 dark:border-slate-100 dark:text-slate-100'
              : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200'
          }`}
        >
          <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
          Core Dashboard
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {coreModuleCount}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'dashboard-themes'}
          onClick={() => setActiveTab('dashboard-themes')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'dashboard-themes'
              ? 'border-slate-900 text-slate-900 dark:border-slate-100 dark:text-slate-100'
              : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200'
          }`}
        >
          <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
          Core Dashboard Themes
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {BUILTIN_DASHBOARD_THEMES.length}
          </span>
        </button>
      </div>

      {activeTab === 'dashboard-themes' ? (
        <ThemesManagerView initialTab="dashboard" />
      ) : (
        <div className="space-y-6">
          {/* Core Dashboard Summary Strip — always visible */}
          <CatalogStatsStrip
            ariaLabel="Studio Core Dashboard metrics"
            cols={4}
            items={[
              {
                id: 'studio-core-modules',
                label: 'Core Modules',
                value: coreModuleCount,
                subtitle: `Core Pro v${CORE_PRO_VERSION} (${coreProEnabled ? 'active' : 'standby'})`,
                icon: Cpu,
              },
              {
                id: 'studio-core-plugins',
                label: 'Core Extensions',
                value: overview?.corePluginCount ?? snapshot?.enabledCorePlugins?.length ?? '—',
                subtitle: `${CORE_PRO_SECTIONS.length} Core Pro sections`,
                icon: Lock,
              },
              {
                id: 'studio-dash-themes',
                label: 'Dashboard Themes',
                value: `${userDashboardThemeCount}/${BUILTIN_DASHBOARD_THEMES.length}`,
                subtitle: activeDashboardTheme
                  ? `${userDashboardThemeCount} installed · Active: ${activeDashboardTheme.manifest.name}`
                  : `${userDashboardThemeCount} installed of ${BUILTIN_DASHBOARD_THEMES.length} built-in`,
                icon: LayoutDashboard,
                onClick: () => setActiveTab('dashboard-themes'),
              },
              {
                id: 'studio-core-leaks',
                label: 'Project Core Leaks',
                value: validation ? validation.projectCoreLeakCount : '—',
                subtitle: validation?.purityValid ? 'Domain isolation verified' : auth.authenticated ? 'Check purity report' : 'Sign in to verify',
                tone: validation && !validation.purityValid ? 'amber' : 'emerald',
                icon: validation && !validation.purityValid ? ShieldAlert : CheckCircle2,
              },
            ]}
          />

          {/* Integrated Core Dashboard Quick Workspace Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <section className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                    Core Engine Control
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      coreProEnabled
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {coreProEnabled ? 'Active' : 'Standby'}
                  </span>
                </div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Core Pro Dashboard &amp; Settings
                </h2>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Manage {CORE_PRO_SECTIONS.length} kernel sections, runtime health, security enforcement, observability, and conflict guards directly from the Studio Core engine.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                <ValdevraLink
                  href={cmsRoutes.core()}
                  className="inline-flex items-center gap-1 font-semibold text-slate-900 hover:underline dark:text-slate-100"
                >
                  Open Core Pro
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </ValdevraLink>
                <ValdevraLink
                  href={cmsRoutes.architecture()}
                  className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                >
                  MAP 2.0 Governance
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </ValdevraLink>
              </div>
            </section>

            <section className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                    Studio Shell Composition
                  </span>
                  <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    {userDashboardThemeCount} / {BUILTIN_DASHBOARD_THEMES.length} installed
                  </span>
                </div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Core Dashboard Themes
                </h2>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {activeDashboardTheme
                    ? `Active Valdevra MAP Studio layout: ${activeDashboardTheme.manifest.name} (${activeDashboardTheme.manifest.navStyle} · ${activeDashboardTheme.manifest.density} · ${activeDashboardTheme.manifest.appearance}).`
                    : 'Dedicated layout themes exclusively for Valdevra MAP Studio. Change navigation chrome, density, and appearance.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setActiveTab('dashboard-themes')}
                  className="inline-flex items-center gap-1 font-semibold text-slate-900 hover:underline dark:text-slate-100 cursor-pointer"
                >
                  Open Full Customizer
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <ValdevraLink
                  href={cmsRoutes.dashboardThemes()}
                  className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                >
                  Dedicated View
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </ValdevraLink>
              </div>
            </section>
          </div>

          {/* Dedicated Valdevra MAP Studio Layout Theme Switcher */}
          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Valdevra MAP Studio Layout Themes
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Special Core Dashboard themes built strictly for Valdevra MAP Studio. Switch layouts without affecting any isolated project site.
                </p>
              </div>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {STUDIO_CORE_DASHBOARD_SCOPE}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {BUILTIN_DASHBOARD_THEMES.map((theme) => {
                const isActive = activeDashboardTheme?.manifest.id === theme.manifest.id;
                const isSwitching = switchingThemeId === theme.manifest.id;
                return (
                  <div
                    key={theme.manifest.id}
                    className={`flex flex-col justify-between gap-3 rounded-lg border p-3.5 transition-colors ${
                      isActive
                        ? 'border-slate-900 bg-slate-50/70 dark:border-slate-200 dark:bg-slate-800/50'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {theme.manifest.name}
                        </span>
                        <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                          {theme.previewSwatches.slice(0, 3).map((hex) => (
                            <span
                              key={hex}
                              className="h-3 w-3 rounded-full border border-slate-300/70 dark:border-slate-600"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {theme.manifest.navStyle} · {theme.manifest.density} · {theme.manifest.appearance}
                      </p>
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 line-clamp-2">
                        {theme.manifest.description}
                      </p>
                    </div>
                    <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
                      <ValdevraLink
                        href={cmsRoutes.dashboardThemeSettings(theme.manifest.id, 'appearance')}
                        className="text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                      >
                        Configure
                      </ValdevraLink>
                      {isActive ? (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Active Layout
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isSwitching || !kernel}
                          onClick={() => void handleActivateStudioLayout(theme.manifest.id)}
                          className="rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 cursor-pointer"
                        >
                          {isSwitching ? 'Applying…' : 'Use Layout'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {!auth.authenticated ? (
            <StudioAuthPanel title="Sign in as Studio super admin to inspect Core Modules & integrity hashes" />
          ) : (
            <>
              {error ? (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-100">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Studio Catalog Access Error</p>
                    <p className="mt-0.5">{error}</p>
                  </div>
                </div>
              ) : null}

              {validation ? (
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
                    validation.purityValid
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100'
                      : 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {validation.purityValid ? (
                      <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                    )}
                    <span>
                      {validation.purityValid
                        ? `Domain separation verified: ${validation.studioCoreCount} Studio Core items (${overview ? formatBytes(overview.totalBytes) : '—'}) isolated from ${validation.projectCatalogCount} Project Catalog items.`
                        : `Found ${validation.violations.length} domain purity violation(s).`}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] opacity-75">
                    {new Date(validation.checkedAt).toLocaleTimeString()}
                  </span>
                </div>
              ) : null}

              <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Studio Core Modules
                    </h2>
                    <p className="text-xs text-slate-500">
                      Cannot be installed into individual projects or modified by project workflows.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                    src/modules/core-*.tsx
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-950/60">
                      <tr>
                        <th className="px-4 py-2.5">Module</th>
                        <th className="px-4 py-2.5">Path</th>
                        <th className="px-4 py-2.5 text-right">Lines</th>
                        <th className="px-4 py-2.5 text-right">Size</th>
                        <th className="px-4 py-2.5">SHA-256</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(overview?.coreModules ?? []).map((mod) => (
                        <tr key={mod.id}>
                          <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                            {mod.name}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {mod.path}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                            {mod.lines}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                            {formatBytes(mod.sizeBytes)}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                            {mod.sha256.slice(0, 16)}…
                          </td>
                        </tr>
                      ))}
                      {!overview && !error ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                            Loading Studio Core modules…
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Core Engine Extensions
                    </h2>
                    <p className="text-xs text-slate-500">
                      Internal Studio infrastructure plugins kept strictly outside Project Catalog.
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">
                    src/core-plugins/*
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-950/60">
                      <tr>
                        <th className="px-4 py-2.5">Extension</th>
                        <th className="px-4 py-2.5">Directory</th>
                        <th className="px-4 py-2.5 text-right">Files</th>
                        <th className="px-4 py-2.5 text-right">Size</th>
                        <th className="px-4 py-2.5">Digest</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(overview?.corePlugins ?? []).map((cp) => (
                        <tr key={cp.id}>
                          <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                            {cp.name}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {cp.path}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                            {cp.fileCount}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                            {formatBytes(cp.totalBytes)}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                            {cp.sha256.slice(0, 16)}…
                          </td>
                        </tr>
                      ))}
                      {!overview && !error ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                            Loading core extensions…
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
}
