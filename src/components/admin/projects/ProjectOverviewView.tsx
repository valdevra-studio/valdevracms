import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Check,
  Code2,
  Copy,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Files,
  Globe,
  Image as ImageIcon,
  Layers,
  Lock,
  Navigation,
  Package,
  Palette,
  Puzzle,
  Server,
  Settings,
  Sparkles,
  Users,
} from '@/src/valdevra/iconsReact';
import {
  buildProjectPublicUrl,
  defaultBlueprintRegistry,
  type ValdevraProject,
} from '@valdevra-cms/projects';
import { useValdevraRouter } from '@/src/core/navigation';
import { cmsRoutes, resolveProjectPreviewHref } from '@/src/core/routes';
import { useValdevraStore } from '@/src/core/store';
import { buildProjectMapManifest } from '@/src/core/valdevraMapSpec';
import { AI_WEB_BUILDER_PRO_THEME_ID } from '@/src/catalog/dashboard-themes/ai-web-builder-pro/manifest';
import { DEFAULT_DASHBOARD_THEME_ID } from '@/src/catalog/dashboardThemesCatalog';
import { DashboardDisplayModeToggle } from '../shared/DashboardDisplayModeToggle';
import { useDashboardDisplayMode } from '../shared/dashboardLayoutMode';

interface ProjectOverviewViewProps {
  projectId: string;
}

const MONOGRAM_TONES = [
  'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900',
  'bg-emerald-700 text-white dark:bg-emerald-500 dark:text-slate-950',
  'bg-indigo-700 text-white dark:bg-indigo-400 dark:text-slate-950',
  'bg-sky-700 text-white dark:bg-sky-400 dark:text-slate-950',
  'bg-amber-700 text-white dark:bg-amber-400 dark:text-slate-950',
] as const;

function getProjectMonogramTone(project: ValdevraProject): string {
  if (project.isRootProject) return MONOGRAM_TONES[1];
  let hash = 0;
  for (let i = 0; i < project.slug.length; i += 1) {
    hash = (hash * 31 + project.slug.charCodeAt(i)) >>> 0;
  }
  return MONOGRAM_TONES[hash % MONOGRAM_TONES.length];
}

function getProjectMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'P';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase();
}

function formatDisplayHost(project: ValdevraProject, primaryRootDomain: string): string {
  if (project.isRootProject) return `${primaryRootDomain}/`;
  const raw = buildProjectPublicUrl(project, primaryRootDomain);
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    return raw.replace(/^https?:\/\//, '');
  }
  return `${primaryRootDomain}${raw.startsWith('/') ? raw : `/${raw}`}`;
}

function formatThemeLabel(themeId?: string): string {
  if (!themeId) return 'Core fallback';
  return themeId
    .replace(/^valdevra-/, '')
    .split('-')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

function getEnvStatusClass(status: string): string {
  if (status === 'healthy' || status === 'succeeded') return 'text-emerald-700 dark:text-emerald-400';
  if (status === 'degraded' || status === 'pending-external') return 'text-amber-700 dark:text-amber-400';
  if (status === 'deploying') return 'text-indigo-700 dark:text-indigo-400';
  if (status === 'failed') return 'text-rose-700 dark:text-rose-400';
  return 'opacity-65';
}

function formatStatusWord(value: string): string {
  return value
    .split('-')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

export function ProjectOverviewView({ projectId }: ProjectOverviewViewProps) {
  const router = useValdevraRouter();
  const { kernel, snapshot } = useValdevraStore();
  const [bpFormOpen, setBpFormOpen] = useState(false);
  const [bpName, setBpName] = useState('');
  const [bpDesc, setBpDesc] = useState('');
  const [bpMsg, setBpMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [bpSaving, setBpSaving] = useState(false);
  const [manifestCopied, setManifestCopied] = useState(false);
  const [displayMode, setDisplayMode] = useDashboardDisplayMode();
  if (!kernel || !snapshot) return null;

  const project = (snapshot.projects ?? []).find((p) => p.id === projectId);
  if (!project) {
    return (
      <div
        className="rounded-xl border p-8 space-y-3"
        style={{
          borderColor: 'var(--dash-border, #e2e8f0)',
          backgroundColor: 'var(--dash-surface-bg, #ffffff)',
        }}
      >
        <h1 className="text-lg font-bold">Project Not Found</h1>
        <p className="text-xs opacity-70">
          No project with identifier <code className="font-mono">{projectId}</code> exists.
        </p>
        <button
          type="button"
          onClick={() => router.push(cmsRoutes.projects())}
          className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
        >
          Back to Projects
        </button>
      </div>
    );
  }

  const bucket = snapshot.projectData?.[project.id];
  const primaryRootDomain = snapshot.primaryRootDomain ?? 'domain.com';
  const displayHost = formatDisplayHost(project, primaryRootDomain);
  const blueprint = defaultBlueprintRegistry.get(project.blueprintId);
  const deployments = snapshot.projectDeployments?.[project.id] ?? [];
  const members = (snapshot.projectMembers ?? []).filter((m) => m.projectId === project.id);

  const plural = (n: number, singular: string, pluralWord?: string) =>
    `${n} ${n === 1 ? singular : (pluralWord ?? `${singular}s`)}`;
  const entryCount = bucket?.entries.length ?? 0;
  const mediaCount = bucket?.media.length ?? 0;
  const menuCount = bucket?.menus.length ?? 0;
  const activePluginCount = bucket?.enabledPlugins.length ?? 0;
  const dnsCount = (snapshot.projectDnsRecords?.[project.id] ?? []).length;
  const backupCount = (snapshot.projectBackups?.[project.id] ?? []).length;
  const apiKeyCount = (snapshot.projectApiKeys?.[project.id] ?? []).filter((k) => !k.revokedAt).length;
  const themeLabel = formatThemeLabel(bucket?.activeThemeId);

  const moduleGroups = [
    {
      title: 'Editorial & Appearance',
      subtitle: 'Content, media, menus & storefront theme',
      items: [
        { label: 'Content Studio', meta: plural(entryCount, 'entry', 'entries'), icon: Files, href: cmsRoutes.projectContent(project.id) },
        { label: 'Media Library', meta: plural(mediaCount, 'asset'), icon: ImageIcon, href: cmsRoutes.projectMedia(project.id) },
        { label: 'Navigation Menus', meta: plural(menuCount, 'menu'), icon: Navigation, href: cmsRoutes.projectMenus(project.id) },
        { label: 'Themes', meta: themeLabel, icon: Palette, href: cmsRoutes.projectThemes(project.id) },
      ],
    },
    {
      title: 'Extensions & Data',
      subtitle: 'Plugins, packages, databases & API access',
      items: [
        { label: 'Plugins', meta: `${activePluginCount} enabled`, icon: Puzzle, href: cmsRoutes.projectPlugins(project.id) },
        { label: 'Packages', meta: 'Registry & lockfile', icon: Package, href: cmsRoutes.projectPackages(project.id) },
        { label: 'Source & Imports', meta: 'Code, blueprints & rollback', icon: Code2, href: cmsRoutes.projectSource(project.id) },
        { label: 'Source Reconstruction', meta: 'Read-only → JSON → Inspect', icon: Cpu, href: cmsRoutes.projectSource(project.id, { tab: 'reconstruct' }) },
        { label: 'Multi-Database', meta: 'Routing & backups', icon: Database, href: cmsRoutes.projectDatabases(project.id) },
        { label: 'API Keys', meta: `${apiKeyCount} active`, icon: Lock, href: cmsRoutes.projectSection(project.id, 'apis') },
      ],
    },
    {
      title: 'Domains & Delivery',
      subtitle: 'Hostnames, DNS, environments & releases',
      items: [
        { label: 'Domains', meta: `${project.domains.length} mapped`, icon: Globe, href: cmsRoutes.projectSection(project.id, 'domains') },
        { label: 'DNS Records', meta: plural(dnsCount, 'record'), icon: Globe, href: cmsRoutes.projectSection(project.id, 'dns') },
        { label: 'Environments', meta: `${project.environments.length} isolated`, icon: Activity, href: cmsRoutes.projectSection(project.id, 'environments') },
        { label: 'Deployments', meta: plural(deployments.length, 'release'), icon: Server, href: cmsRoutes.projectSection(project.id, 'deployments') },
      ],
    },
    {
      title: 'Operations & Access',
      subtitle: 'Backups, health, team roles & configuration',
      items: [
        { label: 'Backups', meta: plural(backupCount, 'snapshot'), icon: Database, href: cmsRoutes.projectSection(project.id, 'backups') },
        { label: 'Monitoring', meta: project.health === 'healthy' ? 'Local checks' : formatStatusWord(project.health), icon: Activity, href: cmsRoutes.projectSection(project.id, 'monitoring') },
        { label: 'Users & Roles', meta: plural(members.length, 'member'), icon: Users, href: cmsRoutes.projectSection(project.id, 'users') },
        { label: 'Settings', meta: 'Config & routing', icon: Settings, href: cmsRoutes.projectSection(project.id, 'settings') },
      ],
    },
  ];

  const enabledPluginSet = new Set(bucket?.enabledPlugins ?? []);
  const pluginSections = (snapshot.adminMenuItems ?? []).filter(
    (item) =>
      item.group === 'Extensions' &&
      item.registeredBy &&
      item.registeredBy !== 'kernel' &&
      enabledPluginSet.has(item.registeredBy) &&
      (!item.permission || kernel.can(item.permission))
  );

  const isolationReport = kernel.getProjectIsolationReport(project.id);
  const isAwbpActive =
    !snapshot.safeMode &&
    (bucket?.activeDashboardThemeId ?? DEFAULT_DASHBOARD_THEME_ID) === AI_WEB_BUILDER_PRO_THEME_ID;

  return (
    <div className="space-y-6">
      {isAwbpActive ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs"
          style={{
            backgroundColor: 'var(--dash-surface-bg, #ffffff)',
            borderColor: 'var(--dash-border, #e2e8f0)',
          }}
        >
          <span className="font-medium opacity-85">
            Project-scoped workspace active for <strong>{project.name}</strong>
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => router.push(cmsRoutes.workspace())}
              className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium cursor-pointer"
              style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
            >
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
              Developer Workspace
            </button>
            <button
              type="button"
              onClick={() => router.push(cmsRoutes.aiBuilder())}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 font-semibold text-white dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              AI Builder
            </button>
            <button
              type="button"
              onClick={() => router.push(cmsRoutes.admin())}
              className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium opacity-80 hover:opacity-100 cursor-pointer"
              style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
            >
              Back to Studio
            </button>
          </div>
        </div>
      ) : null}

      {/* Hero Project Header with Inline Hairline Summary Strip */}
      <section
        className="overflow-hidden rounded-xl border"
        style={{
          borderColor: 'var(--dash-border, #e2e8f0)',
          backgroundColor: 'var(--dash-surface-bg, #ffffff)',
        }}
      >
        <div className="p-5 sm:p-6">
          <div className="space-y-3">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
                <div
                  className={`flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-xl text-sm font-bold tracking-tight ${getProjectMonogramTone(project)}`}
                  aria-hidden="true"
                >
                  {getProjectMonogram(project.name)}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    {project.isRootProject ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        Protected Root Project
                      </span>
                    ) : (
                      <span className="font-medium capitalize opacity-75">
                        {project.domainStrategy} Project
                      </span>
                    )}
                    <span className="opacity-50" aria-hidden="true">·</span>
                    <span className={`font-medium capitalize ${getEnvStatusClass(project.status === 'active' ? 'healthy' : project.status)}`}>
                      {formatStatusWord(project.status)}
                    </span>
                  </div>
                  <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight">{project.name}</h1>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => router.push(cmsRoutes.projectContent(project.id))}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 cursor-pointer"
                >
                  Open Content Studio
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => router.push(resolveProjectPreviewHref(project))}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                  style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  View Live Site
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBpName(`${project.name} Blueprint`);
                    setBpDesc(project.description);
                    setBpMsg(null);
                    setBpFormOpen((prev) => !prev);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                  style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  Save as Blueprint
                </button>
                <DashboardDisplayModeToggle value={displayMode} onChange={setDisplayMode} />
              </div>
            </div>
            <p className="max-w-3xl text-sm leading-relaxed opacity-75 sm:pl-16">{project.description}</p>
          </div>

          {bpFormOpen && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void (async () => {
                  setBpSaving(true);
                  setBpMsg(null);
                  const res = await kernel.saveProjectAsBlueprint(project.id, {
                    name: bpName,
                    description: bpDesc,
                  });
                  setBpSaving(false);
                  if (!res.ok) {
                    setBpMsg({ kind: 'err', text: res.error });
                  } else {
                    setBpMsg({
                      kind: 'ok',
                      text: `Saved blueprint "${res.blueprint.name}" (${res.blueprint.id}). It is now available in the Create Project wizard.`,
                    });
                    setBpFormOpen(false);
                  }
                })();
              }}
              className="mt-5 flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-end"
              style={{
                borderColor: 'var(--dash-border, #e2e8f0)',
                backgroundColor: 'var(--dash-card-bg, #f8fafc)',
              }}
            >
              <label className="flex-1 text-xs">
                <span className="font-semibold opacity-80">Blueprint name</span>
                <input
                  required
                  value={bpName}
                  onChange={(e) => setBpName(e.target.value)}
                  placeholder="My Agency Starter"
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-xs"
                  style={{
                    borderColor: 'var(--dash-border, #cbd5e1)',
                    backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                  }}
                />
              </label>
              <label className="flex-[2] text-xs">
                <span className="font-semibold opacity-80">Description</span>
                <input
                  value={bpDesc}
                  onChange={(e) => setBpDesc(e.target.value)}
                  placeholder="Reusable theme, plugin & isolation preset"
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-xs"
                  style={{
                    borderColor: 'var(--dash-border, #cbd5e1)',
                    backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                  }}
                />
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setBpFormOpen(false)}
                  className="rounded-lg border px-3.5 py-2 text-xs font-medium cursor-pointer"
                  style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bpSaving}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
                >
                  {bpSaving ? 'Saving…' : 'Save Blueprint'}
                </button>
              </div>
            </form>
          )}
          {bpMsg && (
            <div
              className={`mt-4 rounded-lg border px-3.5 py-2.5 text-xs ${
                bpMsg.kind === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
              }`}
            >
              {bpMsg.text}
            </div>
          )}
        </div>

        {/* Hairline Metadata Bar */}
        <div
          className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t px-5 py-3 text-xs sm:px-6"
          style={{
            borderColor: 'var(--dash-border, #e2e8f0)',
            backgroundColor: 'var(--dash-card-bg, #f8fafc)',
          }}
        >
          <button
            type="button"
            onClick={() => router.push(resolveProjectPreviewHref(project))}
            className="inline-flex items-center gap-1.5 font-mono font-medium hover:underline cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
            {displayHost}
            <ArrowUpRight className="h-3 w-3 opacity-55" aria-hidden="true" />
          </button>
          <span className="opacity-50" aria-hidden="true">·</span>
          <span className="opacity-75">{blueprint?.name ?? project.blueprintId}</span>
          <span className="opacity-50 hidden sm:inline" aria-hidden="true">·</span>
          <span className="opacity-75 hidden sm:inline">{themeLabel} theme</span>
          <span className="opacity-50 hidden md:inline" aria-hidden="true">·</span>
          <span className="font-mono text-[11px] opacity-65 hidden md:inline">{project.isolationStrategy}</span>
        </div>
      </section>

      {/* Key Snapshot Strip */}
      {(() => {
        const snapshotStats = [
          {
            label: 'Content',
            value: String(entryCount),
            detail: `${plural(mediaCount, 'asset')} · ${plural(menuCount, 'menu')}`,
            href: cmsRoutes.projectContent(project.id),
          },
          {
            label: 'Active plugins',
            value: String(activePluginCount),
            detail: `${themeLabel} theme`,
            href: cmsRoutes.projectPlugins(project.id),
          },
          {
            label: 'Domains',
            value: String(project.domains.length),
            detail: plural(dnsCount, 'DNS record'),
            href: cmsRoutes.projectSection(project.id, 'domains'),
          },
          {
            label: 'Releases',
            value: String(deployments.length),
            detail: `${plural(project.environments.length, 'env')} · ${plural(members.length, 'member')}`,
            href: cmsRoutes.projectSection(project.id, 'deployments'),
          },
        ];

        if (displayMode === 'line') {
          return (
            <div
              data-testid="project-overview-stats"
              data-display-mode={displayMode}
              className="overflow-hidden rounded-xl border divide-y divide-slate-200 dark:divide-slate-800"
              style={{
                borderColor: 'var(--dash-border, #e2e8f0)',
                backgroundColor: 'var(--dash-surface-bg, #ffffff)',
              }}
            >
              {snapshotStats.map((stat) => (
                <button
                  key={stat.label}
                  type="button"
                  onClick={() => router.push(stat.href)}
                  className="group flex w-full items-center justify-between gap-4 px-5 py-3 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/35 cursor-pointer"
                >
                  <div className="min-w-0 flex items-center gap-3">
                    <span className="text-sm font-medium">{stat.label}</span>
                    <span className="hidden sm:inline truncate text-xs opacity-55">{stat.detail}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-base font-bold tabular-nums">{stat.value}</span>
                    <ArrowRight className="h-3.5 w-3.5 opacity-35 transition-transform group-hover:translate-x-0.5 group-hover:opacity-80" aria-hidden="true" />
                  </div>
                </button>
              ))}
            </div>
          );
        }

        if (displayMode === 'boxed') {
          return (
            <div
              data-testid="project-overview-stats"
              data-display-mode={displayMode}
              className="grid grid-cols-2 gap-3 lg:grid-cols-4"
            >
              {snapshotStats.map((stat) => (
                <button
                  key={stat.label}
                  type="button"
                  onClick={() => router.push(stat.href)}
                  className="group flex flex-col items-start justify-between rounded-xl border p-4 text-left transition-colors hover:border-slate-400 dark:hover:border-slate-600 cursor-pointer"
                  style={{
                    borderColor: 'var(--dash-border, #cbd5e1)',
                    backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                  }}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider opacity-60">
                      {stat.label}
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 opacity-40 transition-opacity group-hover:opacity-100" aria-hidden="true" />
                  </div>
                  <span className="mt-2.5 font-mono text-2xl font-bold tabular-nums tracking-tight">
                    {stat.value}
                  </span>
                  <span
                    className="mt-2.5 w-full truncate border-t pt-2 text-[11px] opacity-65"
                    style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
                  >
                    {stat.detail}
                  </span>
                </button>
              ))}
            </div>
          );
        }

        return (
          <div
            data-testid="project-overview-stats"
            data-display-mode={displayMode}
            className="grid grid-cols-2 divide-y sm:divide-y-0 sm:grid-cols-4 rounded-xl border overflow-hidden sm:divide-x divide-slate-200 dark:divide-slate-800"
            style={{
              borderColor: 'var(--dash-border, #e2e8f0)',
              backgroundColor: 'var(--dash-surface-bg, #ffffff)',
            }}
          >
            {snapshotStats.map((stat, idx) => (
              <button
                key={stat.label}
                type="button"
                onClick={() => router.push(stat.href)}
                className={`group flex flex-col items-start p-4 sm:p-5 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/35 cursor-pointer ${
                  idx % 2 === 1 ? 'border-l sm:border-l-0 border-slate-200 dark:border-slate-800' : ''
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-xs font-medium opacity-60">{stat.label}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-60" aria-hidden="true" />
                </div>
                <span className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight">
                  {stat.value}
                </span>
                <span className="mt-1 truncate w-full text-[11px] opacity-60">{stat.detail}</span>
              </button>
            ))}
          </div>
        );
      })()}

      {/* Grouped Workspace Modules (Grid / Line / Boxed) */}
      <div
        data-testid="project-overview-sections"
        data-display-mode={displayMode}
        className={
          displayMode === 'line'
            ? 'space-y-3'
            : displayMode === 'boxed'
              ? 'space-y-4'
              : 'grid grid-cols-1 gap-4 lg:grid-cols-2 items-start'
        }
      >
        {moduleGroups.map((group) => (
          <section
            key={group.title}
            className="overflow-hidden rounded-xl border"
            style={{
              borderColor: 'var(--dash-border, #e2e8f0)',
              backgroundColor: 'var(--dash-surface-bg, #ffffff)',
            }}
          >
            <div
              className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b px-5 py-3.5"
              style={{
                borderColor: 'var(--dash-border, #e2e8f0)',
                backgroundColor:
                  displayMode === 'boxed' ? 'var(--dash-card-bg, #f8fafc)' : undefined,
              }}
            >
              <h2 className="text-sm font-bold tracking-tight">{group.title}</h2>
              <p className="text-xs opacity-60">{group.subtitle}</p>
            </div>

            {displayMode === 'line' ? (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {group.items.map((mod) => {
                  const Icon = mod.icon;
                  return (
                    <button
                      key={mod.href}
                      type="button"
                      onClick={() => router.push(mod.href)}
                      className="group flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/35 cursor-pointer"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0 opacity-60 group-hover:opacity-100" aria-hidden="true" />
                        <span className="truncate text-sm font-medium">{mod.label}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-[11px] opacity-60">{mod.meta}</span>
                        <ArrowRight className="h-3.5 w-3.5 opacity-30 transition-transform group-hover:translate-x-0.5 group-hover:opacity-80" aria-hidden="true" />
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : displayMode === 'boxed' ? (
              <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
                {group.items.map((mod) => {
                  const Icon = mod.icon;
                  return (
                    <button
                      key={mod.href}
                      type="button"
                      onClick={() => router.push(mod.href)}
                      className="group flex flex-col justify-between rounded-lg border p-4 text-left transition-colors hover:border-slate-400 dark:hover:border-slate-600 cursor-pointer"
                      style={{
                        borderColor: 'var(--dash-border, #cbd5e1)',
                        backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
                          style={{
                            borderColor: 'var(--dash-border, #e2e8f0)',
                            backgroundColor: 'var(--dash-card-bg, #f8fafc)',
                          }}
                        >
                          <Icon className="h-4 w-4 opacity-75 group-hover:opacity-100" aria-hidden="true" />
                        </div>
                        <ArrowUpRight className="h-3.5 w-3.5 opacity-30 transition-opacity group-hover:opacity-90" aria-hidden="true" />
                      </div>
                      <div className="mt-3.5 min-w-0">
                        <p className="truncate text-sm font-semibold">{mod.label}</p>
                        <p className="mt-0.5 truncate font-mono text-[11px] opacity-60">{mod.meta}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-px bg-slate-200 dark:bg-slate-800 sm:grid-cols-2">
                {group.items.map((mod) => {
                  const Icon = mod.icon;
                  return (
                    <button
                      key={mod.href}
                      type="button"
                      onClick={() => router.push(mod.href)}
                      className="group flex items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50/90 dark:hover:bg-slate-800/40 cursor-pointer"
                      style={{ backgroundColor: 'var(--dash-surface-bg, #ffffff)' }}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0 opacity-65 group-hover:opacity-100" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{mod.label}</p>
                          <p className="truncate font-mono text-[11px] opacity-60">{mod.meta}</p>
                        </div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-30 transition-transform group-hover:translate-x-0.5 group-hover:opacity-80" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        ))}
      </div>

      {/* Environments & Recent Deployments */}
      <div className={displayMode === 'line' ? 'space-y-3' : 'grid gap-4 lg:grid-cols-2'}>
        <section
          className="overflow-hidden rounded-xl border"
          style={{
            borderColor: 'var(--dash-border, #e2e8f0)',
            backgroundColor: 'var(--dash-surface-bg, #ffffff)',
          }}
        >
          <div
            className="flex items-center justify-between border-b px-5 py-3.5"
            style={{
              borderColor: 'var(--dash-border, #e2e8f0)',
              backgroundColor:
                displayMode === 'boxed' ? 'var(--dash-card-bg, #f8fafc)' : undefined,
            }}
          >
            <h2 className="text-sm font-bold tracking-tight">Environments</h2>
            <button
              type="button"
              onClick={() => router.push(cmsRoutes.projectSection(project.id, 'environments'))}
              className="text-xs font-semibold opacity-75 hover:opacity-100 hover:underline cursor-pointer"
            >
              Configure
            </button>
          </div>
          {displayMode === 'boxed' ? (
            <div className="grid grid-cols-1 gap-2.5 p-4 sm:grid-cols-2">
              {project.environments.map((env) => (
                <div
                  key={env.name}
                  className="rounded-lg border p-3.5 text-xs"
                  style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold capitalize">{env.name}</p>
                    <span className={`shrink-0 text-[11px] font-semibold ${getEnvStatusClass(env.status)}`}>
                      {formatStatusWord(env.status)}
                    </span>
                  </div>
                  <p className="mt-1 truncate font-mono text-[11px] opacity-60">{env.domain}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {project.environments.map((env) => (
                <div key={env.name} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold capitalize">{env.name}</p>
                    <p className="truncate font-mono text-[11px] opacity-60">{env.domain}</p>
                  </div>
                  <span className={`shrink-0 text-[11px] font-semibold ${getEnvStatusClass(env.status)}`}>
                    {formatStatusWord(env.status)}
                  </span>
                </div>
              ))}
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
            className="flex items-center justify-between border-b px-5 py-3.5"
            style={{
              borderColor: 'var(--dash-border, #e2e8f0)',
              backgroundColor:
                displayMode === 'boxed' ? 'var(--dash-card-bg, #f8fafc)' : undefined,
            }}
          >
            <h2 className="text-sm font-bold tracking-tight">Recent Deployments</h2>
            <button
              type="button"
              onClick={() => router.push(cmsRoutes.projectSection(project.id, 'deployments'))}
              className="text-xs font-semibold opacity-75 hover:opacity-100 hover:underline cursor-pointer"
            >
              Deploy
            </button>
          </div>
          {deployments.length === 0 ? (
            <p className="px-5 py-6 text-xs opacity-65">No deployments recorded yet.</p>
          ) : displayMode === 'boxed' ? (
            <div className="grid grid-cols-1 gap-2.5 p-4 sm:grid-cols-2">
              {deployments.slice(0, 4).map((dep) => (
                <div
                  key={dep.id}
                  className="rounded-lg border p-3.5 text-xs"
                  style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">
                      v{dep.version} <span className="opacity-40">·</span>{' '}
                      <span className="capitalize">{dep.environment}</span>
                    </p>
                    <span className={`shrink-0 text-[11px] font-semibold ${getEnvStatusClass(dep.status)}`}>
                      {formatStatusWord(dep.status)}
                    </span>
                  </div>
                  <p className="mt-1 truncate font-mono text-[11px] opacity-60">
                    {dep.provider} · {new Date(dep.createdAt).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {deployments.slice(0, 4).map((dep) => (
                <div key={dep.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      v{dep.version} <span className="opacity-40">·</span>{' '}
                      <span className="capitalize">{dep.environment}</span>
                    </p>
                    <p className="truncate font-mono text-[11px] opacity-60">
                      {dep.provider} · {new Date(dep.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <span className={`shrink-0 text-[11px] font-semibold ${getEnvStatusClass(dep.status)}`}>
                    {formatStatusWord(dep.status)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Plugin-Registered Sections */}
      {pluginSections.length > 0 && (
        <section
          className="overflow-hidden rounded-xl border"
          style={{
            borderColor: 'var(--dash-border, #e2e8f0)',
            backgroundColor: 'var(--dash-surface-bg, #ffffff)',
          }}
        >
          <div
            className="flex items-center justify-between border-b px-5 py-3.5"
            style={{
              borderColor: 'var(--dash-border, #e2e8f0)',
              backgroundColor:
                displayMode === 'boxed' ? 'var(--dash-card-bg, #f8fafc)' : undefined,
            }}
          >
            <h2 className="text-sm font-bold tracking-tight">Plugin-Registered Sections</h2>
            <button
              type="button"
              onClick={() => router.push(cmsRoutes.projectPlugins(project.id))}
              className="text-xs font-semibold opacity-75 hover:opacity-100 hover:underline cursor-pointer"
            >
              Manage Plugins
            </button>
          </div>
          {displayMode === 'line' ? (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {pluginSections.map((item) => (
                <button
                  key={`${item.registeredBy}:${item.id}`}
                  type="button"
                  onClick={() => router.push(item.path)}
                  className="group flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-xs transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/35 cursor-pointer"
                >
                  <div className="min-w-0 flex items-center gap-3">
                    <span className="truncate font-semibold">{item.label}</span>
                    <span className="hidden sm:inline truncate font-mono text-[11px] opacity-55">
                      {item.registeredBy}
                    </span>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-90" />
                </button>
              ))}
            </div>
          ) : displayMode === 'boxed' ? (
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
              {pluginSections.map((item) => (
                <button
                  key={`${item.registeredBy}:${item.id}`}
                  type="button"
                  onClick={() => router.push(item.path)}
                  className="group flex flex-col justify-between rounded-lg border p-3.5 text-left text-xs transition-colors hover:border-slate-400 dark:hover:border-slate-600 cursor-pointer"
                  style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="truncate font-semibold">{item.label}</p>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-35 group-hover:opacity-90" />
                  </div>
                  <p className="mt-2 truncate font-mono text-[11px] opacity-55">{item.registeredBy}</p>
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
              {pluginSections.map((item) => (
                <button
                  key={`${item.registeredBy}:${item.id}`}
                  type="button"
                  onClick={() => router.push(item.path)}
                  className="group flex items-center justify-between gap-2 rounded-lg border px-4 py-3 text-left text-xs transition-colors hover:border-slate-400 dark:hover:border-slate-600 cursor-pointer"
                  style={{
                    borderColor: 'var(--dash-border, #e2e8f0)',
                    backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{item.label}</p>
                    <p className="truncate font-mono text-[11px] opacity-55">{item.registeredBy}</p>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-90" />
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Flat Hairline Project Isolation Summary */}
      {isolationReport && (
        <section
          aria-label="Project isolation summary"
          className="overflow-hidden rounded-xl border"
          style={{
            borderColor: 'var(--dash-border, #e2e8f0)',
            backgroundColor: 'var(--dash-surface-bg, #ffffff)',
          }}
        >
          <div
            className="flex flex-col gap-1 border-b px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
            style={{
              borderColor: 'var(--dash-border, #e2e8f0)',
              backgroundColor:
                displayMode === 'boxed' ? 'var(--dash-card-bg, #f8fafc)' : undefined,
            }}
          >
            <div className="flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              <h2 className="text-sm font-bold tracking-tight">Project Isolation &amp; Owned Extensions</h2>
            </div>
            {(() => {
              const projectManifest = buildProjectMapManifest(snapshot, project.id);
              return (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] opacity-60">
                    {isolationReport.projectId} · {isolationReport.cacheNamespace}
                  </span>
                  {projectManifest ? (
                    <span
                      title="Deterministic Valdevra MAP v2.0.0 lockfile integrity digest"
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                        projectManifest.isolation.boundaryStatus === 'isolated'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300'
                      }`}
                    >
                      {projectManifest.extensions.lockfileDigest}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => router.push(cmsRoutes.architecture())}
                    className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  >
                    Verify
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!projectManifest) return;
                      try {
                        await navigator.clipboard.writeText(JSON.stringify(projectManifest, null, 2));
                        setManifestCopied(true);
                        window.setTimeout(() => setManifestCopied(false), 1800);
                      } catch {
                        setManifestCopied(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  >
                    {manifestCopied ? (
                      <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    )}
                    {manifestCopied ? 'Copied' : 'Manifest'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!projectManifest) return;
                      const blob = new Blob([JSON.stringify(projectManifest, null, 2)], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const link = document.createElement('a');
                      link.href = url;
                      link.download = `${project.slug || project.id}.manifest.json`;
                      document.body.appendChild(link);
                      link.click();
                      document.body.removeChild(link);
                      URL.revokeObjectURL(url);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    Export JSON
                  </button>
                </div>
              );
            })()}
          </div>
          <p className="border-b px-5 py-2.5 text-xs opacity-70" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
            Themes, plugins, settings, plugin storage, secrets, and cache namespaces belong exclusively to{' '}
            <strong>{project.name}</strong> and never affect Valdevra MAP Studio or other projects.
          </p>
          {(() => {
            const cells = [
              {
                label: 'Active theme',
                value: formatThemeLabel(isolationReport.activeThemeId),
                sub: `${isolationReport.installedThemes.length} installed`,
                mono: false,
              },
              {
                label: 'Active plugins',
                value: String(isolationReport.activePlugins.length),
                sub: `${isolationReport.installedPlugins.length} installed`,
                mono: true,
              },
              {
                label: 'Inactive plugins',
                value: String(isolationReport.inactivePlugins.length),
                sub: 'Unmounted',
                mono: true,
              },
              {
                label: 'Plugin configs',
                value: String(isolationReport.configuredPluginCount),
                sub: `${plural(isolationReport.storagePluginCount, 'bucket')}`,
                mono: true,
              },
              {
                label: 'Environments',
                value: String(isolationReport.environmentCount),
                sub: `${plural(isolationReport.publicVarCount, 'public var')}`,
                mono: true,
              },
              {
                label: 'Secrets',
                value: String(isolationReport.secretKeyCount),
                sub: 'AES-256-GCM',
                mono: true,
              },
            ];

            if (displayMode === 'line') {
              return (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {cells.map((cell) => (
                    <div key={cell.label} className="flex items-center justify-between gap-4 px-5 py-2.5">
                      <span className="opacity-65">{cell.label}</span>
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`truncate font-semibold ${cell.mono ? 'font-mono tabular-nums' : ''}`}>
                          {cell.value}
                        </span>
                        <span className="hidden sm:inline text-[11px] opacity-55">· {cell.sub}</span>
                      </div>
                    </div>
                  ))}
                </div>
              );
            }

            if (displayMode === 'boxed') {
              return (
                <div className="grid grid-cols-2 gap-2.5 p-4 text-xs sm:grid-cols-3 lg:grid-cols-6">
                  {cells.map((cell) => (
                    <div
                      key={cell.label}
                      className="rounded-lg border p-3"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                    >
                      <p className="text-[11px] opacity-60">{cell.label}</p>
                      <p className={`mt-1 truncate text-sm font-semibold ${cell.mono ? 'font-mono tabular-nums' : ''}`}>
                        {cell.value}
                      </p>
                      <p className="mt-0.5 text-[11px] opacity-55">{cell.sub}</p>
                    </div>
                  ))}
                </div>
              );
            }

            return (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 text-xs">
                {cells.map((cell) => (
                  <div key={cell.label} className="px-4 py-3.5">
                    <p className="text-[11px] opacity-60">{cell.label}</p>
                    <p className={`mt-1 truncate text-sm font-semibold ${cell.mono ? 'font-mono tabular-nums' : ''}`}>
                      {cell.value}
                    </p>
                    <p className="mt-0.5 text-[11px] opacity-55">{cell.sub}</p>
                  </div>
                ))}
              </div>
            );
          })()}
        </section>
      )}
    </div>
  );
}
