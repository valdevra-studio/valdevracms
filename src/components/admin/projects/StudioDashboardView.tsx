import React from 'react';
import {
  Activity,
  ArrowRight,
  ExternalLink,
  Globe,
  Layers,
  Lock,
  Package,
  Plus,
  Puzzle,
  Server,
  ShieldCheck,
  Users,
} from '@/src/valdevra/iconsReact';
import {
  buildProjectPublicUrl,
  defaultBlueprintRegistry,
} from '@valdevra-cms/projects';
import { useValdevraRouter } from '@/src/core/navigation';
import { cmsRoutes } from '@/src/core/routes';
import { useValdevraStore } from '@/src/core/store';
import { AI_WEB_BUILDER_PRO_THEME_ID } from '@/src/catalog/dashboard-themes/ai-web-builder-pro/manifest';
import { StudioHomeWorkspace } from '@/src/catalog/dashboard-themes/ai-web-builder-pro/components/StudioHomeWorkspace';
import { FRAMEWORK_PACKAGES_CATALOG } from '@/src/catalog/frameworkPackagesCatalog';
import { MASTER_PLUGIN_CATALOG } from '@/src/catalog/masterPluginsCatalog';
import { DASHBOARD_WIDGET_CATALOG, WEBSITE_WIDGET_CATALOG } from '@/src/catalog/widgetsCatalog';
import { AI_PLATFORM_PLUGIN_ID } from '@/src/plugins/valdevra-ai-agent-development-platform/manifest';
import { CORE_PRO_PLUGIN_ID } from '@/src/modules/core-pro';
import { SOCIAL_MASTER_PLUGIN_ID } from '@/src/plugins/valdevra-social-master/manifest';
import { DashboardDisplayModeToggle } from '../shared/DashboardDisplayModeToggle';
import { useDashboardDisplayMode } from '../shared/dashboardLayoutMode';

export function StudioDashboardView() {
  const router = useValdevraRouter();
  const { kernel, snapshot, previewDashboardThemeId } = useValdevraStore();
  const [displayMode, setDisplayMode] = useDashboardDisplayMode();
  if (!kernel || !snapshot) return null;

  const effectiveDashId = snapshot.safeMode
    ? 'dashboard-classic-cms'
    : (previewDashboardThemeId ?? snapshot.activeDashboardThemeId);
  if (effectiveDashId === AI_WEB_BUILDER_PRO_THEME_ID) {
    return <StudioHomeWorkspace />;
  }

  const projects = snapshot.projects ?? [];
  const rootProject =
    projects.find((p) => p.id === snapshot.rootProjectId) ??
    projects.find((p) => p.isRootProject) ??
    projects[0];
  const rootBucket = rootProject ? snapshot.projectData?.[rootProject.id] : undefined;
  const primaryRootDomain = snapshot.primaryRootDomain ?? 'domain.com';

  const totalDomains = projects.reduce((acc, p) => acc + p.domains.length, 0);
  const blueprintCount = defaultBlueprintRegistry.list().length;
  const activeCount = projects.filter((p) => p.status === 'active').length;
  const exclusiveMasterCount = snapshot.pluginCatalogIds.filter(
    (id) => id === AI_PLATFORM_PLUGIN_ID || id === SOCIAL_MASTER_PLUGIN_ID
  ).length;
  const catalogPluginsCount = snapshot.pluginCatalogIds.filter(
    (id) =>
      id !== AI_PLATFORM_PLUGIN_ID &&
      id !== SOCIAL_MASTER_PLUGIN_ID &&
      id !== CORE_PRO_PLUGIN_ID
  ).length;
  const catalogMasterCount = MASTER_PLUGIN_CATALOG.length + exclusiveMasterCount;
  const catalogThemesCount =
    snapshot.themeCatalogIds.length + snapshot.dashboardThemeCatalogIds.length;
  const catalogWidgetsCount =
    WEBSITE_WIDGET_CATALOG.length + DASHBOARD_WIDGET_CATALOG.length;
  const catalogTotalCount =
    catalogPluginsCount +
    catalogMasterCount +
    FRAMEWORK_PACKAGES_CATALOG.length +
    catalogThemesCount +
    catalogWidgetsCount +
    snapshot.corePluginCatalogIds.length;
  const recentAudit = (snapshot.projectAuditLog ?? []).slice(0, 6);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-widest opacity-60">
            Valdevra MAP Studio · Control Plane v2.0.0
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Platform Overview</h1>
          <p className="mt-1 text-sm opacity-75">
            Enterprise Modular Application Platform for managing isolated projects, registries, Core Engine infrastructure, and governance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 lg:flex-nowrap">
          <button
            type="button"
            onClick={() => router.push(cmsRoutes.architecture())}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold hover:opacity-90 cursor-pointer"
            style={{
              borderColor: 'var(--dash-border, #cbd5e1)',
              backgroundColor: 'var(--dash-surface-bg, #ffffff)',
            }}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Architecture
          </button>
          <button
            type="button"
            onClick={() => router.push(cmsRoutes.projects())}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold hover:opacity-90 cursor-pointer"
            style={{
              borderColor: 'var(--dash-border, #cbd5e1)',
              backgroundColor: 'var(--dash-surface-bg, #ffffff)',
            }}
          >
            <Layers className="h-3.5 w-3.5" />
            Manage Projects
          </button>
          <button
            type="button"
            onClick={() => router.push(cmsRoutes.projectNew())}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Project
          </button>
          <DashboardDisplayModeToggle value={displayMode} onChange={setDisplayMode} />
        </div>
      </div>

      {/* Active Root Project Hero Card */}
      {rootProject ? (
        <section
          className="rounded-2xl border p-5 sm:p-6"
          style={{
            borderColor: 'var(--dash-border, #e2e8f0)',
            backgroundColor: 'var(--dash-surface-bg, #ffffff)',
          }}
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <Globe className="h-3 w-3" />
                  Active Root Project
                </span>
                <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <Lock className="h-3 w-3" />
                  Protected
                </span>
              </div>
              <h2 className="text-xl font-bold tracking-tight">{rootProject.name}</h2>
              <p className="max-w-2xl text-xs opacity-75">
                Owns the public root domain <span className="font-mono font-semibold">{primaryRootDomain}/</span>.
                All pages, posts, media, navigation, themes, and plugins execute strictly inside this project context.
              </p>
              <div className="flex flex-wrap gap-4 pt-1 text-xs">
                <div>
                  <span className="opacity-60">URL: </span>
                  <span className="font-mono font-semibold">/</span>
                </div>
                <div>
                  <span className="opacity-60">Theme: </span>
                  <span className="font-medium">{rootBucket?.activeThemeId ?? 'valdevra-core-theme'}</span>
                </div>
                <div>
                  <span className="opacity-60">Plugins: </span>
                  <span className="font-medium">{rootBucket?.enabledPlugins.length ?? 0} active</span>
                </div>
                <div>
                  <span className="opacity-60">Entries: </span>
                  <span className="font-medium">{rootBucket?.entries.length ?? 0}</span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => router.push('/')}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold hover:opacity-90 cursor-pointer"
                style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Live Site
              </button>
              <button
                type="button"
                onClick={() => router.push(cmsRoutes.project(rootProject.id))}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
              >
                Open Project Studio
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Platform KPI Strip */}
      {(() => {
        const kpis = [
          {
            label: 'Projects',
            value: String(projects.length),
            sub: `${activeCount} active`,
            Icon: Layers,
            onClick: undefined as (() => void) | undefined,
          },
          {
            label: 'Mapped Domains',
            value: String(totalDomains),
            sub: 'Root & custom routing',
            Icon: Globe,
            onClick: undefined as (() => void) | undefined,
          },
          {
            label: 'Global Catalog',
            value: String(catalogTotalCount),
            sub: `${catalogPluginsCount} plugins · ${catalogMasterCount} suites · ${FRAMEWORK_PACKAGES_CATALOG.length} pkgs · ${catalogThemesCount} themes · ${catalogWidgetsCount} widgets · ${snapshot.corePluginCatalogIds.length} core`,
            Icon: Puzzle,
            onClick: () => router.push(cmsRoutes.catalog('all')),
          },
          {
            label: 'Blueprints',
            value: String(blueprintCount),
            sub: 'Reusable architectures',
            Icon: Package,
            onClick: undefined as (() => void) | undefined,
          },
        ];

        if (displayMode === 'line') {
          return (
            <div
              data-testid="studio-dashboard-kpis"
              data-display-mode={displayMode}
              className="overflow-hidden rounded-xl border divide-y divide-slate-200 dark:divide-slate-800"
              style={{
                borderColor: 'var(--dash-border, #e2e8f0)',
                backgroundColor: 'var(--dash-surface-bg, #ffffff)',
              }}
            >
              {kpis.map(({ label, value, sub, Icon, onClick }) => {
                const body = (
                  <>
                    <div className="flex min-w-0 items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0 opacity-65" />
                      <span className="text-sm font-medium">{label}</span>
                      <span className="hidden sm:inline truncate text-xs opacity-55">{sub}</span>
                    </div>
                    <span className="font-mono text-base font-bold tabular-nums shrink-0">{value}</span>
                  </>
                );
                return onClick ? (
                  <button
                    key={label}
                    type="button"
                    onClick={onClick}
                    className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/35 cursor-pointer"
                  >
                    {body}
                  </button>
                ) : (
                  <div key={label} className="flex items-center justify-between gap-4 px-5 py-3">
                    {body}
                  </div>
                );
              })}
            </div>
          );
        }

        if (displayMode === 'boxed') {
          return (
            <div
              data-testid="studio-dashboard-kpis"
              data-display-mode={displayMode}
              className="grid grid-cols-2 gap-3 lg:grid-cols-4"
            >
              {kpis.map(({ label, value, sub, Icon, onClick }) => {
                const body = (
                  <>
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider opacity-60">
                        {label}
                      </span>
                      <span
                        className="flex h-7 w-7 items-center justify-center rounded-md border"
                        style={{
                          borderColor: 'var(--dash-border, #e2e8f0)',
                          backgroundColor: 'var(--dash-card-bg, #f8fafc)',
                        }}
                      >
                        <Icon className="h-3.5 w-3.5 opacity-75" />
                      </span>
                    </div>
                    <p className="mt-2.5 font-mono text-2xl font-bold tabular-nums">{value}</p>
                    <p
                      className="mt-2.5 w-full truncate border-t pt-2 text-[11px] opacity-65"
                      style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
                    >
                      {sub}
                    </p>
                  </>
                );
                return onClick ? (
                  <button
                    key={label}
                    type="button"
                    onClick={onClick}
                    className="flex flex-col items-start rounded-xl border p-4 text-left transition-colors hover:border-slate-400 cursor-pointer"
                    style={{
                      borderColor: 'var(--dash-border, #cbd5e1)',
                      backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                    }}
                  >
                    {body}
                  </button>
                ) : (
                  <div
                    key={label}
                    className="flex flex-col items-start rounded-xl border p-4"
                    style={{
                      borderColor: 'var(--dash-border, #cbd5e1)',
                      backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                    }}
                  >
                    {body}
                  </div>
                );
              })}
            </div>
          );
        }

        return (
          <div
            data-testid="studio-dashboard-kpis"
            data-display-mode={displayMode}
            className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
          >
            {kpis.map(({ label, value, sub, Icon, onClick }) => {
              const body = (
                <>
                  <div className="flex items-center justify-between text-xs opacity-65">
                    <span>{label}</span>
                    <Icon className="h-4 w-4" />
                  </div>
                  <p className="mt-2 text-2xl font-bold tabular-nums">{value}</p>
                  <p className="mt-0.5 text-[11px] opacity-65">{sub}</p>
                </>
              );
              return onClick ? (
                <button
                  key={label}
                  type="button"
                  onClick={onClick}
                  className="rounded-xl border p-4 text-left transition-opacity hover:opacity-90 cursor-pointer"
                  style={{
                    borderColor: 'var(--dash-border, #e2e8f0)',
                    backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                  }}
                >
                  {body}
                </button>
              ) : (
                <div
                  key={label}
                  className="rounded-xl border p-4"
                  style={{
                    borderColor: 'var(--dash-border, #e2e8f0)',
                    backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                  }}
                >
                  {body}
                </div>
              );
            })}
          </div>
        );
      })()}

      {/* Projects Fleet & Recent Audit Activity */}
      <div
        data-testid="studio-dashboard-sections"
        data-display-mode={displayMode}
        className={displayMode === 'line' ? 'space-y-4' : 'grid gap-4 lg:grid-cols-3'}
      >
        <section
          className={`overflow-hidden rounded-xl border ${displayMode === 'line' ? '' : 'lg:col-span-2'}`}
          style={{
            borderColor: 'var(--dash-border, #e2e8f0)',
            backgroundColor: 'var(--dash-surface-bg, #ffffff)',
          }}
        >
          <div
            className="flex items-center justify-between border-b px-4 py-3"
            style={{
              borderColor: 'var(--dash-border, #e2e8f0)',
              backgroundColor:
                displayMode === 'boxed' ? 'var(--dash-card-bg, #f8fafc)' : undefined,
            }}
          >
            <h3 className="text-sm font-bold">Projects</h3>
            <button
              type="button"
              onClick={() => router.push(cmsRoutes.projects())}
              className="text-xs font-semibold text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          {displayMode === 'boxed' ? (
            <div
              className={`grid gap-3 p-4 ${
                projects.slice(0, 6).length === 1
                  ? 'grid-cols-1'
                  : projects.slice(0, 6).length === 2
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
              }`}
            >
              {projects.slice(0, 6).map((project) => {
                const bucket = snapshot.projectData?.[project.id];
                const url = buildProjectPublicUrl(project, primaryRootDomain);
                return (
                  <div
                    key={project.id}
                    className="flex flex-col justify-between rounded-lg border p-3.5"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-semibold">{project.name}</span>
                        {project.isRootProject ? (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            Root
                          </span>
                        ) : (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-medium uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-200">
                            {project.domainStrategy}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate font-mono text-[11px] opacity-65">{url}</p>
                      <p className="mt-0.5 text-[11px] opacity-60">
                        {bucket?.entries.length ?? 0} entries · {bucket?.enabledPlugins.length ?? 0} plugins
                      </p>
                    </div>
                    <div className="mt-3 flex items-center gap-1.5 border-t pt-2.5" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                      <button
                        type="button"
                        onClick={() => router.push(cmsRoutes.projectContent(project.id))}
                        className="flex-1 rounded-md border px-2 py-1 text-[11px] font-medium hover:opacity-90 cursor-pointer"
                        style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                      >
                        Content
                      </button>
                      <button
                        type="button"
                        onClick={() => router.push(cmsRoutes.project(project.id))}
                        className="flex-1 rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : displayMode === 'grid' ? (
            <div
              className={`grid grid-cols-1 gap-3 p-4 ${
                projects.slice(0, 6).length > 1 ? 'sm:grid-cols-2' : ''
              }`}
            >
              {projects.slice(0, 6).map((project) => {
                const bucket = snapshot.projectData?.[project.id];
                const url = buildProjectPublicUrl(project, primaryRootDomain);
                return (
                  <div
                    key={project.id}
                    className="flex flex-col justify-between gap-3 rounded-lg border p-4"
                    style={{
                      borderColor: 'var(--dash-border, #e2e8f0)',
                      backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                    }}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold">{project.name}</span>
                        {project.isRootProject ? (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            Root
                          </span>
                        ) : (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-medium uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-200">
                            {project.domainStrategy}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate font-mono text-[11px] opacity-65">
                        {url} · {bucket?.entries.length ?? 0} entries · {bucket?.enabledPlugins.length ?? 0} plugins
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => router.push(cmsRoutes.projectContent(project.id))}
                        className="rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:opacity-90 cursor-pointer"
                        style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                      >
                        Content
                      </button>
                      <button
                        type="button"
                        onClick={() => router.push(cmsRoutes.project(project.id))}
                        className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 px-4">
              {projects.slice(0, 6).map((project) => {
                const bucket = snapshot.projectData?.[project.id];
                const url = buildProjectPublicUrl(project, primaryRootDomain);
                return (
                  <div
                    key={project.id}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold">{project.name}</span>
                        {project.isRootProject ? (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            Root
                          </span>
                        ) : (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-medium uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-200">
                            {project.domainStrategy}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] opacity-65">
                        {url} · {bucket?.entries.length ?? 0} entries · {bucket?.enabledPlugins.length ?? 0} plugins
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => router.push(cmsRoutes.projectContent(project.id))}
                        className="rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:opacity-90 cursor-pointer"
                        style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                      >
                        Content
                      </button>
                      <button
                        type="button"
                        onClick={() => router.push(cmsRoutes.project(project.id))}
                        className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section
          className="overflow-hidden rounded-xl border"
          style={{
            borderColor: 'var(--dash-border, #e2e8f0)',
            backgroundColor: 'var(--dash-surface-bg, #ffffff)',
          }}
        >
          <div
            className="flex items-center gap-2 border-b px-4 py-3"
            style={{
              borderColor: 'var(--dash-border, #e2e8f0)',
              backgroundColor:
                displayMode === 'boxed' ? 'var(--dash-card-bg, #f8fafc)' : undefined,
            }}
          >
            <Activity className="h-4 w-4 opacity-70" />
            <h3 className="text-sm font-bold">Recent Audit Activity</h3>
          </div>
          <div className="p-4">
            {recentAudit.length === 0 ? (
              <p className="text-xs opacity-65">No studio audit events recorded yet.</p>
            ) : displayMode === 'boxed' ? (
              <ul className="space-y-2">
                {recentAudit.map((ev) => (
                  <li
                    key={ev.id}
                    className="rounded-lg border p-2.5 text-xs"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  >
                    <p className="font-medium leading-snug">{ev.summary}</p>
                    <p className="mt-0.5 font-mono text-[10px] opacity-55">
                      {ev.action} · {new Date(ev.timestamp).toLocaleString()}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <ul className={displayMode === 'line' ? 'divide-y divide-slate-200 dark:divide-slate-800 -my-2' : 'space-y-2.5'}>
                {recentAudit.map((ev) => (
                  <li key={ev.id} className={`text-xs ${displayMode === 'line' ? 'py-2' : ''}`}>
                    <p className="font-medium leading-snug">{ev.summary}</p>
                    <p className="mt-0.5 font-mono text-[10px] opacity-55">
                      {ev.action} · {new Date(ev.timestamp).toLocaleString()}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* Studio Quick Links */}
      {(() => {
        const quickLinks = [
          {
            label: 'Domains & Routing',
            desc: 'Root assignment & custom domains',
            icon: Globe,
            href: cmsRoutes.domains(),
          },
          {
            label: 'Global Catalog',
            desc: 'Themes, plugins & extensions',
            icon: Puzzle,
            href: cmsRoutes.catalog('plugins'),
          },
          {
            label: 'Users & Permissions',
            desc: 'Platform roles & access governance',
            icon: Users,
            href: cmsRoutes.users(),
          },
          {
            label: 'System Health',
            desc: 'Runtime diagnostics & compliance',
            icon: ShieldCheck,
            href: cmsRoutes.health(),
          },
        ];

        if (displayMode === 'line') {
          return (
            <div
              className="overflow-hidden rounded-xl border divide-y divide-slate-200 dark:divide-slate-800"
              style={{
                borderColor: 'var(--dash-border, #e2e8f0)',
                backgroundColor: 'var(--dash-surface-bg, #ffffff)',
              }}
            >
              {quickLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.href}
                    type="button"
                    onClick={() => router.push(item.href)}
                    className="group flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/35 cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0 opacity-70" />
                      <span className="text-xs font-bold">{item.label}</span>
                      <span className="hidden sm:inline truncate text-[11px] opacity-60">{item.desc}</span>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-90" />
                  </button>
                );
              })}
            </div>
          );
        }

        if (displayMode === 'boxed') {
          return (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {quickLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.href}
                    type="button"
                    onClick={() => router.push(item.href)}
                    className="flex flex-col justify-between rounded-xl border p-4 text-left transition hover:border-indigo-400/70 cursor-pointer"
                    style={{
                      borderColor: 'var(--dash-border, #cbd5e1)',
                      backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                    }}
                  >
                    <div
                      className="flex h-9 w-9 items-center justify-center rounded-lg border"
                      style={{
                        borderColor: 'var(--dash-border, #e2e8f0)',
                        backgroundColor: 'var(--dash-card-bg, #f8fafc)',
                      }}
                    >
                      <Icon className="h-4 w-4 text-slate-700" />
                    </div>
                    <div className="mt-3 min-w-0">
                      <p className="text-xs font-bold">{item.label}</p>
                      <p className="mt-0.5 text-[11px] opacity-65">{item.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          );
        }

        return (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {quickLinks.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.href}
                  type="button"
                  onClick={() => router.push(item.href)}
                  className="flex items-start gap-3 rounded-xl border p-4 text-left transition hover:border-indigo-400/70 cursor-pointer"
                  style={{
                    borderColor: 'var(--dash-border, #e2e8f0)',
                    backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                  }}
                >
                  <div className="rounded-lg bg-slate-100 p-2 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold">{item.label}</p>
                    <p className="mt-0.5 text-[11px] opacity-65">{item.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        );
      })()}

      <div
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs"
        style={{
          borderColor: 'var(--dash-border, #e2e8f0)',
          backgroundColor: 'var(--dash-card-bg, #f8fafc)',
        }}
      >
        <div className="flex items-center gap-2 opacity-75">
          <Server className="h-3.5 w-3.5" />
          <span>
            Studio Admin routes (<code className="font-mono">/admin/*</code>) and Platform APIs (
            <code className="font-mono">/api/*</code>) are strictly reserved and isolated from all project frontends. External DNS APIs, hosting runners, and TLS probes remain manual/unconfigured until provider credentials are supplied.
          </span>
        </div>
        <button
          type="button"
          onClick={() => router.push(cmsRoutes.settings())}
          className="font-semibold text-indigo-600 hover:underline cursor-pointer"
        >
          Platform Settings
        </button>
      </div>
    </div>
  );
}
