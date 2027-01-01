import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  Globe,
  Layers,
  Lock,
  Plus,
  Search,
  Settings,
  Star,
  Trash2,
  X,
} from '@/src/valdevra/iconsReact';
import {
  buildProjectPublicUrl,
  defaultBlueprintRegistry,
  type ValdevraProject,
} from '@valdevra-cms/projects';
import { useValdevraRouter } from '@/src/core/navigation';
import { cmsRoutes, resolveProjectPreviewHref } from '@/src/core/routes';
import { useValdevraStore } from '@/src/core/store';
import { StudioAuthPanel } from '../StudioAuthPanel';
import { DashboardDisplayModeToggle } from '../shared/DashboardDisplayModeToggle';
import { useDashboardDisplayMode } from '../shared/dashboardLayoutMode';

interface ProjectsStudioViewProps {
  mode?: 'projects' | 'domains';
}

type StatusFilter = 'all' | 'active' | 'paused' | 'archived';

const MONOGRAM_TONES = [
  { bg: 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900', band: 'from-slate-100 via-slate-50 to-white dark:from-slate-800/70 dark:via-slate-900/50 dark:to-slate-900/20' },
  { bg: 'bg-emerald-700 text-white dark:bg-emerald-500 dark:text-slate-950', band: 'from-emerald-50/90 via-slate-50/60 to-white dark:from-emerald-950/45 dark:via-slate-900/40 dark:to-slate-900/20' },
  { bg: 'bg-indigo-700 text-white dark:bg-indigo-400 dark:text-slate-950', band: 'from-indigo-50/85 via-slate-50/60 to-white dark:from-indigo-950/45 dark:via-slate-900/40 dark:to-slate-900/20' },
  { bg: 'bg-sky-700 text-white dark:bg-sky-400 dark:text-slate-950', band: 'from-sky-50/85 via-slate-50/60 to-white dark:from-sky-950/45 dark:via-slate-900/40 dark:to-slate-900/20' },
  { bg: 'bg-amber-700 text-white dark:bg-amber-400 dark:text-slate-950', band: 'from-amber-50/85 via-slate-50/60 to-white dark:from-amber-950/40 dark:via-slate-900/40 dark:to-slate-900/20' },
] as const;

function getProjectTone(project: ValdevraProject) {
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

function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatThemeLabel(themeId?: string): string {
  if (!themeId) return 'Core fallback';
  return themeId
    .replace(/^valdevra-/, '')
    .split('-')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

function formatStatusLabel(status: ValdevraProject['status']): string {
  if (status === 'active') return 'Active';
  if (status === 'paused') return 'Paused';
  return 'Archived';
}

function getStatusTextClass(status: ValdevraProject['status']): string {
  if (status === 'active') return 'text-emerald-700 dark:text-emerald-400';
  if (status === 'paused') return 'text-amber-700 dark:text-amber-400';
  return 'text-slate-500 dark:text-slate-400';
}

export function ProjectsStudioView({ mode = 'projects' }: ProjectsStudioViewProps) {
  const router = useValdevraRouter();
  const { kernel, snapshot } = useValdevraStore();
  const [viewMode, setViewMode] = useDashboardDisplayMode();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'created'>('recent');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [domainStrategyFilter, setDomainStrategyFilter] = useState<'all' | 'root' | 'subdomain' | 'path' | 'custom'>('all');
  const [rootModalTarget, setRootModalTarget] = useState<ValdevraProject | null>(null);
  const [deleteModalTarget, setDeleteModalTarget] = useState<ValdevraProject | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteRetentionPolicy, setDeleteRetentionPolicy] = useState<'archive-backup' | 'purge'>('archive-backup');
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!rootModalTarget && !deleteModalTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRootModalTarget(null);
        setDeleteModalTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rootModalTarget, deleteModalTarget]);

  const projects = useMemo(() => snapshot?.projects ?? [], [snapshot?.projects]);
  const rootProjectId = snapshot?.rootProjectId ?? 'project-default';
  const primaryRootDomain = snapshot?.primaryRootDomain ?? 'domain.com';

  const statusCounts = useMemo(() => {
    let active = 0;
    let paused = 0;
    let archived = 0;
    for (const p of projects) {
      if (p.status === 'active') active += 1;
      else if (p.status === 'paused') paused += 1;
      else archived += 1;
    }
    return { all: projects.length, active, paused, archived };
  }, [projects]);

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    for (const p of projects) set.add(p.category || 'General');
    return Array.from(set);
  }, [projects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects
      .filter((p) => {
        if (favoritesOnly && !p.favorite) return false;
        if (statusFilter !== 'all' && p.status !== statusFilter) return false;
        if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
        if (q) {
          return (
            p.name.toLowerCase().includes(q) ||
            p.slug.toLowerCase().includes(q) ||
            p.primaryDomain.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (a.isRootProject !== b.isRootProject) return a.isRootProject ? -1 : 1;
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (sortBy === 'created') return b.createdAt.localeCompare(a.createdAt);
        return (b.lastAccessedAt ?? b.updatedAt).localeCompare(a.lastAccessedAt ?? a.updatedAt);
      });
  }, [categoryFilter, favoritesOnly, projects, search, sortBy, statusFilter]);

  const allDomainRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = projects.flatMap((project) =>
      project.domains.map((dom) => ({ project, dom }))
    );
    return rows.filter(({ project, dom }) => {
      if (domainStrategyFilter !== 'all' && dom.strategy !== domainStrategyFilter) return false;
      if (q) {
        return (
          dom.hostname.toLowerCase().includes(q) ||
          (dom.pathPrefix ?? '').toLowerCase().includes(q) ||
          project.name.toLowerCase().includes(q) ||
          project.slug.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [domainStrategyFilter, projects, search]);

  if (!kernel || !snapshot) return null;

  const rootProject = projects.find((p) => p.id === rootProjectId) ?? projects.find((p) => p.isRootProject);
  const canManageRoot = kernel.can('settings:write') || kernel.can('auth:manage');
  const totalDomains = projects.reduce((acc, p) => acc + p.domains.length, 0);
  const featuredRoot = filtered.find((p) => p.isRootProject) ?? null;
  const secondaryProjects = featuredRoot ? filtered.filter((p) => p.id !== featuredRoot.id) : filtered;
  const hasActiveFilters = Boolean(search.trim() || favoritesOnly || statusFilter !== 'all' || categoryFilter !== 'All');

  const handleResetFilters = () => {
    setSearch('');
    setFavoritesOnly(false);
    setStatusFilter('all');
    setCategoryFilter('All');
    setDomainStrategyFilter('all');
  };

  const handleConfirmSetRoot = async () => {
    if (!rootModalTarget) return;
    setBusy(true);
    setActionError(null);
    try {
      const res = await kernel.setRootProject(rootModalTarget.id);
      if (!res.ok) {
        setActionError(res.error ?? 'Failed to reassign Root Project.');
      } else {
        setRootModalTarget(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteModalTarget) return;
    setBusy(true);
    setActionError(null);
    try {
      const res = await kernel.deleteProject(deleteModalTarget.id, {
        retentionPolicy: deleteRetentionPolicy,
      });
      if (!res.ok) {
        setActionError(res.error ?? 'Failed to delete project.');
      } else {
        setDeleteModalTarget(null);
        setDeleteConfirmText('');
      }
    } finally {
      setBusy(false);
    }
  };

  const renderProjectCard = (project: ValdevraProject, featured = false) => {
    const bucket = snapshot.projectData?.[project.id];
    const displayHost = formatDisplayHost(project, primaryRootDomain);
    const bp = defaultBlueprintRegistry.get(project.blueprintId);
    const tone = getProjectTone(project);
    const entryCount = bucket?.entries.length ?? 0;
    const pluginCount = bucket?.enabledPlugins.length ?? 0;
    const domainCount = project.domains.length;
    const themeLabel = formatThemeLabel(bucket?.activeThemeId);

    return (
      <article
        key={project.id}
        data-testid={`project-card-${project.id}`}
        className={`group flex h-full flex-col overflow-hidden rounded-xl border transition-colors hover:border-slate-400/80 dark:hover:border-slate-600 ${
          featured ? 'lg:col-span-2' : ''
        }`}
        style={{
          borderColor: 'var(--dash-border, #e2e8f0)',
          backgroundColor: 'var(--dash-surface-bg, #ffffff)',
        }}
      >
        {/* Crisp Browser-Frame Preview Header Band */}
        <div
          className={`flex items-center justify-between gap-3 border-b bg-gradient-to-br px-4 py-2.5 ${tone.band}`}
          style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
        >
          <button
            type="button"
            onClick={() => router.push(resolveProjectPreviewHref(project))}
            className="flex min-w-0 items-center gap-2 text-left text-xs font-mono text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white cursor-pointer"
            title={`Open live preview for ${project.name}`}
          >
            <Globe className="h-3.5 w-3.5 shrink-0 opacity-65" aria-hidden="true" />
            <span className="truncate">{displayHost}</span>
            <ArrowUpRight className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-70" aria-hidden="true" />
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            {project.isRootProject ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Protected Root
              </span>
            ) : (
              <span className={`text-[11px] font-medium ${getStatusTextClass(project.status)}`}>
                {formatStatusLabel(project.status)}
              </span>
            )}
            <button
              type="button"
              aria-label={project.favorite ? 'Remove favorite' : 'Mark favorite'}
              onClick={() => void kernel.updateProject(project.id, { favorite: !project.favorite })}
              className="rounded-md p-1 transition-colors hover:bg-slate-200/70 dark:hover:bg-slate-700/60 cursor-pointer"
            >
              <Star
                className={`h-3.5 w-3.5 ${project.favorite ? 'text-amber-500' : 'opacity-40 hover:opacity-80'}`}
                fill={project.favorite ? 'currentColor' : 'none'}
              />
            </button>
          </div>
        </div>

        {/* Main Card Content */}
        <div className="flex flex-1 flex-col justify-between p-5">
          <div className="space-y-4">
            <div className="flex items-start gap-3.5">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xs font-bold tracking-tight ${tone.bg}`}
                aria-hidden="true"
              >
                {getProjectMonogram(project.name)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <button
                    type="button"
                    onClick={() => router.push(cmsRoutes.project(project.id))}
                    className="truncate text-left text-lg font-bold tracking-tight hover:underline cursor-pointer"
                  >
                    {project.name}
                  </button>
                  <span className="font-mono text-[11px] opacity-55">
                    {project.category || 'General'}
                  </span>
                </div>
                <p className={`mt-1 text-sm leading-relaxed opacity-75 ${featured ? 'line-clamp-2 max-w-2xl' : 'line-clamp-2'}`}>
                  {project.description}
                </p>
              </div>
            </div>

            {/* Clean Unboxed Hairline Metrics Row */}
            <div
              className={`grid gap-4 border-t pt-4 ${featured ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}
              style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
            >
              <div>
                <p className="text-[11px] opacity-55">Entries</p>
                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">{entryCount}</p>
              </div>
              <div>
                <p className="text-[11px] opacity-55">Active Plugins</p>
                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">{pluginCount}</p>
              </div>
              <div>
                <p className="text-[11px] opacity-55">Domains</p>
                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">{domainCount}</p>
              </div>
              {featured ? (
                <div>
                  <p className="text-[11px] opacity-55">Updated</p>
                  <p className="mt-0.5 text-sm font-medium">{formatShortDate(project.updatedAt)}</p>
                </div>
              ) : null}
            </div>

            {/* Quiet Typographic Metadata Line */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs opacity-65">
              <span>{bp?.name ?? project.blueprintId}</span>
              <span aria-hidden="true">·</span>
              <span>{themeLabel} theme</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[11px]">{project.hostingProvider}</span>
            </div>
          </div>

          {/* Aligned Action Footer */}
          <div
            className="mt-5 flex flex-wrap items-center gap-2 border-t pt-4"
            style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
          >
            <button
              type="button"
              onClick={() => router.push(cmsRoutes.project(project.id))}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 cursor-pointer"
            >
              Open Project
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => router.push(resolveProjectPreviewHref(project))}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
              style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Preview
            </button>
            <button
              type="button"
              onClick={() => router.push(cmsRoutes.projectSection(project.id, 'settings'))}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium opacity-75 transition-opacity hover:opacity-100 cursor-pointer"
              title={`Open settings for ${project.name}`}
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              Settings
            </button>

            <div className="ml-auto flex items-center gap-1">
              {!project.isRootProject && project.status === 'active' && canManageRoot ? (
                <button
                  type="button"
                  onClick={() => {
                    setActionError(null);
                    setRootModalTarget(project);
                  }}
                  className="rounded-lg border border-emerald-300 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/50 cursor-pointer"
                >
                  Set as Root
                </button>
              ) : null}
              {!project.isRootProject ? (
                <button
                  type="button"
                  aria-label={project.status === 'archived' ? `Restore ${project.name}` : `Archive ${project.name}`}
                  title={project.status === 'archived' ? 'Restore project' : 'Archive project'}
                  onClick={() => void kernel.archiveProject(project.id)}
                  className="rounded-lg p-2 opacity-65 transition-colors hover:bg-slate-100 hover:opacity-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Archive className="h-3.5 w-3.5" />
                </button>
              ) : null}
              <button
                type="button"
                aria-label={
                  project.isRootProject
                    ? `${project.name} is protected as the active Root Project`
                    : `Delete ${project.name}`
                }
                title={
                  project.isRootProject
                    ? 'Protected active Root Project — replace root before deleting'
                    : 'Delete project'
                }
                onClick={() => {
                  setActionError(null);
                  setDeleteConfirmText('');
                  setDeleteModalTarget(project);
                }}
                className={`rounded-lg p-2 transition-colors cursor-pointer ${
                  project.isRootProject
                    ? 'text-emerald-700 opacity-70 hover:bg-emerald-50 hover:opacity-100 dark:text-emerald-400 dark:hover:bg-emerald-950/40'
                    : 'text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40'
                }`}
              >
                {project.isRootProject ? <Lock className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-6">
      {/* Crisp Page Header + Single Hairline Summary Strip */}
      <div className="space-y-4 border-b pb-5" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-medium opacity-60">
              {mode === 'domains' ? 'Domain & Root Routing' : 'Valdevra MAP Studio'}
            </p>
            <h1 className="mt-1 text-2xl sm:text-[28px] font-bold tracking-tight">
              {mode === 'domains' ? 'Domains & Root Assignment' : 'Projects'}
            </h1>
            <p className="mt-1 max-w-2xl text-sm opacity-70">
              {mode === 'domains'
                ? 'Manage which project owns the public root domain and inspect path, subdomain, and custom domain mappings.'
                : 'Isolated workspaces with their own theme, plugins, content, domains, and deployment pipeline.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.push(cmsRoutes.projectNew())}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 cursor-pointer shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            New Project
          </button>
        </div>

        {/* Flat Hairline Inline Metrics (No Competing KPI Boxes) */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono font-semibold tabular-nums">{projects.length}</span>
            <span className="opacity-65">{projects.length === 1 ? 'project' : 'projects'}</span>
          </div>
          <span className="opacity-40" aria-hidden="true">·</span>
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {statusCounts.active}
            </span>
            <span className="opacity-65">active</span>
          </div>
          <span className="opacity-40" aria-hidden="true">·</span>
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono font-semibold tabular-nums">{totalDomains}</span>
            <span className="opacity-65">{totalDomains === 1 ? 'domain mapping' : 'domain mappings'}</span>
          </div>
          {rootProject ? (
            <>
              <span className="opacity-40 hidden sm:inline" aria-hidden="true">·</span>
              <div className="flex items-center gap-1.5">
                <span className="opacity-65">Root:</span>
                <button
                  type="button"
                  onClick={() => router.push(cmsRoutes.project(rootProject.id))}
                  className="font-semibold hover:underline cursor-pointer"
                >
                  {rootProject.name}
                </button>
                <span className="font-mono text-[11px] opacity-55">({primaryRootDomain}/)</span>
              </div>
            </>
          ) : null}
          <span className="opacity-40 hidden md:inline" aria-hidden="true">·</span>
          <div className="hidden md:flex items-center gap-1.5 opacity-60">
            <span>Reserved:</span>
            <span className="font-mono text-[11px]">/admin, /api</span>
          </div>
        </div>
      </div>

      {/* Server Authentication (Compact, Always Accessible) */}
      <StudioAuthPanel compact />

      {/* Clean Unified Filter & View Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-45" />
            <input
              type="text"
              aria-label="Filter projects by name, slug, or domain"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects or domains..."
              className="w-full rounded-lg border py-2 pl-9 pr-3 text-xs outline-none transition-shadow focus:ring-2 focus:ring-slate-400/30"
              style={{
                borderColor: 'var(--dash-border, #cbd5e1)',
                backgroundColor: 'var(--dash-surface-bg, #ffffff)',
              }}
            />
          </div>

          {mode === 'domains' ? (
            <select
              aria-label="Filter by domain strategy"
              value={domainStrategyFilter}
              onChange={(e) => setDomainStrategyFilter(e.target.value as 'all' | 'root' | 'subdomain' | 'path' | 'custom')}
              className="rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer"
              style={{
                borderColor: 'var(--dash-border, #cbd5e1)',
                backgroundColor: 'var(--dash-surface-bg, #ffffff)',
              }}
            >
              <option value="all">All strategies</option>
              <option value="root">Root</option>
              <option value="subdomain">Subdomain</option>
              <option value="path">Path</option>
              <option value="custom">Custom</option>
            </select>
          ) : (
            <div
              className="flex flex-wrap items-center gap-0.5 rounded-lg border p-1"
              style={{
                borderColor: 'var(--dash-border, #e2e8f0)',
                backgroundColor: 'var(--dash-card-bg, #f1f5f9)',
              }}
              role="tablist"
              aria-label="Filter by project status"
            >
              {([
                { id: 'all', label: 'All', count: statusCounts.all },
                { id: 'active', label: 'Active', count: statusCounts.active },
                { id: 'paused', label: 'Paused', count: statusCounts.paused },
                { id: 'archived', label: 'Archived', count: statusCounts.archived },
              ] as const).map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStatusFilter(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[10px] opacity-55 tabular-nums">{tab.count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {mode !== 'domains' ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFavoritesOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                favoritesOnly
                  ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'opacity-80 hover:opacity-100'
              }`}
              style={!favoritesOnly ? { borderColor: 'var(--dash-border, #cbd5e1)', backgroundColor: 'var(--dash-surface-bg, #ffffff)' } : undefined}
            >
              <Star className="h-3.5 w-3.5" fill={favoritesOnly ? 'currentColor' : 'none'} />
              Favorites
            </button>
            {categories.length > 2 ? (
              <select
                aria-label="Filter by project category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer"
                style={{
                  borderColor: 'var(--dash-border, #cbd5e1)',
                  backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                }}
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'All' ? 'All categories' : cat}
                  </option>
                ))}
              </select>
            ) : null}
            <select
              aria-label="Sort projects"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'recent' | 'name' | 'created')}
              className="rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer"
              style={{
                borderColor: 'var(--dash-border, #cbd5e1)',
                backgroundColor: 'var(--dash-surface-bg, #ffffff)',
              }}
            >
              <option value="recent">Recent</option>
              <option value="name">Name</option>
              <option value="created">Newest</option>
            </select>
            <DashboardDisplayModeToggle value={viewMode} onChange={setViewMode} />
          </div>
        ) : null}
      </div>

      {/* Central Domain Registry Table when mode === 'domains' */}
      {mode === 'domains' ? (
        <div
          className="overflow-x-auto rounded-xl border"
          style={{
            borderColor: 'var(--dash-border, #e2e8f0)',
            backgroundColor: 'var(--dash-surface-bg, #ffffff)',
          }}
        >
          <table className="w-full text-left text-xs">
            <thead className="border-b text-[11px] font-medium opacity-60" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
              <tr>
                <th className="px-4 py-3">Domain / Path</th>
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3">Strategy</th>
                <th className="px-4 py-3">Ownership</th>
                <th className="px-4 py-3">SSL</th>
                <th className="px-4 py-3">DNS Provider</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {allDomainRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center opacity-60">
                    No matching domain mappings.
                  </td>
                </tr>
              ) : (
                allDomainRows.map(({ project, dom }) => (
                  <tr
                    key={`${project.id}:${dom.id}`}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/35"
                  >
                    <td className="px-4 py-3.5 font-mono font-semibold">
                      <span className="inline-flex items-center gap-2">
                        {dom.hostname}{dom.pathPrefix ?? ''}
                        {dom.isRootMapping ? (
                          <span className="inline-flex items-center gap-1 font-sans text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Root
                          </span>
                        ) : null}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-medium">{project.name}</td>
                    <td className="px-4 py-3.5 capitalize opacity-80">{dom.strategy}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`text-[11px] font-medium ${
                          dom.verified
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {dom.verified ? 'Verified' : 'Unverified'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 capitalize opacity-80">{dom.sslStatus}</td>
                    <td className="px-4 py-3.5 opacity-80">
                      {dom.dnsProvider === 'manual' ? 'Manual DNS' : `${dom.dnsProvider} (Unconfigured)`}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {!project.isRootProject && project.status === 'active' && canManageRoot ? (
                          <button
                            type="button"
                            onClick={() => {
                              setActionError(null);
                              setRootModalTarget(project);
                            }}
                            className="rounded-lg border border-emerald-300 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/50 cursor-pointer"
                          >
                            Set Root
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => router.push(cmsRoutes.projectSection(project.id, 'domains'))}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
                        >
                          Manage
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : filtered.length === 0 ? (
        <div
          className="rounded-xl border p-12 text-center space-y-3"
          style={{
            borderColor: 'var(--dash-border, #e2e8f0)',
            backgroundColor: 'var(--dash-surface-bg, #ffffff)',
          }}
        >
          <Layers className="mx-auto h-7 w-7 opacity-35" />
          <div>
            <p className="text-sm font-semibold">No matching projects</p>
            <p className="mt-1 text-xs opacity-65">
              {hasActiveFilters
                ? 'Try clearing your search or status filters to see all projects.'
                : 'Create your first isolated workspace to get started.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer"
                style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
              >
                Clear filters
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => router.push(cmsRoutes.projectNew())}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              New Project
            </button>
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="space-y-4">
          {/* Root Spotlight + Inviting Create-New Tile on small workspaces */}
          {featuredRoot ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {renderProjectCard(featuredRoot, true)}
              <button
                type="button"
                onClick={() => router.push(cmsRoutes.projectNew())}
                className="group flex min-h-[210px] flex-col items-start justify-between rounded-xl border border-dashed p-5 text-left transition-colors hover:border-slate-500 dark:hover:border-slate-500 cursor-pointer"
                style={{
                  borderColor: 'var(--dash-border, #cbd5e1)',
                  backgroundColor: 'var(--dash-card-bg, #f8fafc)',
                }}
              >
                <div className="space-y-3.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg border bg-white transition-transform group-hover:scale-105 dark:bg-slate-900" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                    <Plus className="h-5 w-5 opacity-75" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-base font-bold tracking-tight">Create a new project</p>
                    <p className="text-xs leading-relaxed opacity-70">
                      Launch an isolated storefront, editorial publication, social network, or engineering workspace from a blueprint.
                    </p>
                  </div>
                </div>
                <span className="mt-5 inline-flex items-center gap-1 border-t w-full pt-4 text-xs font-semibold group-hover:underline" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                  Start setup
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </button>
            </div>
          ) : null}

          {/* Balanced Secondary Projects Grid */}
          {secondaryProjects.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {secondaryProjects.map((project) => renderProjectCard(project, false))}
            </div>
          ) : null}
        </div>
      ) : viewMode === 'boxed' ? (
        <div
          data-testid="projects-studio-boxed"
          className="overflow-hidden rounded-xl border p-4"
          style={{
            borderColor: 'var(--dash-border, #cbd5e1)',
            backgroundColor: 'var(--dash-card-bg, #f8fafc)',
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((project) => {
              const bucket = snapshot.projectData?.[project.id];
              const displayHost = formatDisplayHost(project, primaryRootDomain);
              const tone = getProjectTone(project);
              return (
                <article
                  key={project.id}
                  data-testid={`project-box-${project.id}`}
                  className="flex flex-col justify-between rounded-xl border p-4 transition-colors hover:border-slate-400 dark:hover:border-slate-600"
                  style={{
                    borderColor: 'var(--dash-border, #cbd5e1)',
                    backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                  }}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${tone.bg}`}
                        aria-hidden="true"
                      >
                        {getProjectMonogram(project.name)}
                      </div>
                      <button
                        type="button"
                        aria-label={project.favorite ? `Remove ${project.name} from favorites` : `Mark ${project.name} as favorite`}
                        onClick={() => void kernel.updateProject(project.id, { favorite: !project.favorite })}
                        className="rounded p-1 hover:bg-slate-200/70 dark:hover:bg-slate-700/60 cursor-pointer"
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${project.favorite ? 'text-amber-500' : 'opacity-30'}`}
                          fill={project.favorite ? 'currentColor' : 'none'}
                        />
                      </button>
                    </div>
                    <div className="mt-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => router.push(cmsRoutes.project(project.id))}
                        className="block w-full truncate text-left text-sm font-bold hover:underline cursor-pointer"
                      >
                        {project.name}
                      </button>
                      <p className="mt-0.5 truncate font-mono text-[11px] opacity-60">{displayHost}</p>
                    </div>
                    <div
                      className="mt-3 grid grid-cols-3 gap-2 border-t pt-2.5 text-center text-[11px]"
                      style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
                    >
                      <div>
                        <p className="font-mono font-bold tabular-nums">{bucket?.entries.length ?? 0}</p>
                        <p className="opacity-55">Entries</p>
                      </div>
                      <div>
                        <p className="font-mono font-bold tabular-nums">{bucket?.enabledPlugins.length ?? 0}</p>
                        <p className="opacity-55">Plugins</p>
                      </div>
                      <div>
                        <p className="font-mono font-bold tabular-nums">{project.domains.length}</p>
                        <p className="opacity-55">Domains</p>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-1.5 border-t pt-2.5" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                    <button
                      type="button"
                      onClick={() => router.push(cmsRoutes.project(project.id))}
                      className="flex-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => router.push(resolveProjectPreviewHref(project))}
                      className="rounded-lg border px-2.5 py-1.5 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                    >
                      Preview
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        <div
          className="overflow-x-auto rounded-xl border"
          style={{
            borderColor: 'var(--dash-border, #e2e8f0)',
            backgroundColor: 'var(--dash-surface-bg, #ffffff)',
          }}
        >
          <table className="w-full text-left text-xs">
            <thead className="border-b text-[11px] font-medium opacity-60" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
              <tr>
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3">Domain / Route</th>
                <th className="px-4 py-3">Status</th>
                {viewMode === 'line' ? (
                  <>
                    <th className="px-4 py-3 text-right">Entries</th>
                    <th className="px-4 py-3 text-right">Plugins</th>
                    <th className="px-4 py-3">Theme</th>
                  </>
                ) : null}
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((project) => {
                const bucket = snapshot.projectData?.[project.id];
                const displayHost = formatDisplayHost(project, primaryRootDomain);
                const tone = getProjectTone(project);
                return (
                  <tr
                    key={project.id}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/35"
                  >
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          aria-label={project.favorite ? `Remove ${project.name} from favorites` : `Mark ${project.name} as favorite`}
                          onClick={() => void kernel.updateProject(project.id, { favorite: !project.favorite })}
                          className="rounded p-1 hover:bg-slate-200/70 dark:hover:bg-slate-700/60 cursor-pointer"
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${project.favorite ? 'text-amber-500' : 'opacity-30'}`}
                            fill={project.favorite ? 'currentColor' : 'none'}
                          />
                        </button>
                        <div
                          className={`hidden sm:flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[10px] font-bold ${tone.bg}`}
                          aria-hidden="true"
                        >
                          {getProjectMonogram(project.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => router.push(cmsRoutes.project(project.id))}
                              className="truncate text-left font-semibold hover:underline cursor-pointer"
                            >
                              {project.name}
                            </button>
                            {project.isRootProject ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                                Root
                              </span>
                            ) : null}
                          </div>
                          <span className="block font-mono text-[11px] opacity-55">{project.slug}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[11px]">{displayHost}</td>
                    <td className={`px-4 py-3.5 font-medium ${getStatusTextClass(project.status)}`}>
                      {formatStatusLabel(project.status)}
                    </td>
                    {viewMode === 'line' ? (
                      <>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                          {bucket?.entries.length ?? 0}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                          {bucket?.enabledPlugins.length ?? 0}
                        </td>
                        <td className="px-4 py-3.5 opacity-75">
                          {formatThemeLabel(bucket?.activeThemeId)}
                        </td>
                      </>
                    ) : null}
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        {!project.isRootProject && project.status === 'active' && canManageRoot ? (
                          <button
                            type="button"
                            onClick={() => {
                              setActionError(null);
                              setRootModalTarget(project);
                            }}
                            className="rounded-lg border border-emerald-300 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/50 cursor-pointer"
                          >
                            Set Root
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => router.push(resolveProjectPreviewHref(project))}
                          aria-label={`Preview ${project.name}`}
                          title="Preview"
                          className="rounded-lg border p-1.5 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                        {!project.isRootProject ? (
                          <>
                            <button
                              type="button"
                              aria-label={project.status === 'archived' ? `Restore ${project.name}` : `Archive ${project.name}`}
                              title={project.status === 'archived' ? 'Restore project' : 'Archive project'}
                              onClick={() => void kernel.archiveProject(project.id)}
                              className="rounded-lg p-1.5 opacity-65 hover:bg-slate-100 hover:opacity-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${project.name}`}
                              title="Delete project"
                              onClick={() => {
                                setActionError(null);
                                setDeleteConfirmText('');
                                setDeleteModalTarget(project);
                              }}
                              className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => router.push(cmsRoutes.project(project.id))}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
                        >
                          Open
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Set as Root Project Modal */}
      {rootModalTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="set-root-modal-title"
            className="w-full max-w-lg rounded-2xl border p-6 shadow-2xl space-y-4"
            style={{
              borderColor: 'var(--dash-border, #e2e8f0)',
              backgroundColor: 'var(--dash-surface-bg, #ffffff)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="h-5 w-5 text-emerald-600" />
                <h2 id="set-root-modal-title" className="text-lg font-bold">Set as Root Project</h2>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setRootModalTarget(null)}
                className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed opacity-80">
              This will atomically reassign <span className="font-mono font-semibold">{primaryRootDomain}/</span> from{' '}
              <strong>{rootProject?.name}</strong> to <strong>{rootModalTarget.name}</strong>.
              The previous Root Project stays completely intact as a regular unprotected project at{' '}
              <span className="font-mono">/{rootProject?.slug}</span>.
            </p>
            <ul className="space-y-2 rounded-xl border p-3 text-xs" style={{ borderColor: 'var(--dash-border, #e2e8f0)', backgroundColor: 'var(--dash-card-bg, #f8fafc)' }}>
              {[
                'Target project is active and ready to serve root traffic',
                'Reserved routes (/admin, /api) remain locked to Valdevra MAP Studio',
                'All content, media, themes, and plugins on both projects stay preserved',
                'Audit record will be appended automatically',
              ].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            {actionError ? (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
                {actionError}
              </p>
            ) : null}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRootModalTarget(null)}
                className="rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer"
                style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmSetRoot()}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Reassigning...' : 'Confirm Root Assignment'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Protected Delete Modal */}
      {deleteModalTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-project-modal-title"
            className="w-full max-w-md rounded-2xl border p-6 shadow-2xl space-y-4"
            style={{
              borderColor: 'var(--dash-border, #e2e8f0)',
              backgroundColor: 'var(--dash-surface-bg, #ffffff)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400">
                <AlertTriangle className="h-5 w-5" />
                <h2 id="delete-project-modal-title" className="text-lg font-bold">
                  {deleteModalTarget.isRootProject ? 'Deletion Blocked' : 'Delete Project'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setDeleteModalTarget(null)}
                className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {deleteModalTarget.isRootProject ? (
              <>
                <p className="text-xs leading-relaxed">
                  <strong>{deleteModalTarget.name}</strong> is the active protected Root Project serving{' '}
                  <span className="font-mono">{primaryRootDomain}/</span>. Studio rules require another active
                  project to be assigned to the root domain before this project can be removed.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeleteModalTarget(null)}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
                  >
                    Understood
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-xs leading-relaxed opacity-80">
                  Deleting <strong>{deleteModalTarget.name}</strong> removes its live isolated content,
                  media, menus, deployments, and cache namespace. Choose a retention policy and type{' '}
                  <span className="font-mono font-bold">{deleteModalTarget.slug}</span> to confirm.
                </p>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold">Data retention policy</span>
                  <select
                    aria-label="Deletion data retention policy"
                    value={deleteRetentionPolicy}
                    onChange={(e) =>
                      setDeleteRetentionPolicy(
                        e.target.value === 'purge' ? 'purge' : 'archive-backup'
                      )
                    }
                    className="w-full rounded-lg border px-2.5 py-2 text-xs"
                    style={{
                      borderColor: 'var(--dash-border, #cbd5e1)',
                      backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                    }}
                  >
                    <option value="archive-backup">Archive final backup before deleting live resources</option>
                    <option value="purge">Purge all project data and backups permanently</option>
                  </select>
                </label>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder={deleteModalTarget.slug}
                  className="w-full rounded-lg border px-3 py-2 font-mono text-xs"
                  style={{
                    borderColor: 'var(--dash-border, #cbd5e1)',
                    backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                  }}
                />
                {actionError ? (
                  <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
                    {actionError}
                  </p>
                ) : null}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeleteModalTarget(null)}
                    className="rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy || deleteConfirmText.trim() !== deleteModalTarget.slug}
                    onClick={() => void handleConfirmDelete()}
                    className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-45 cursor-pointer"
                  >
                    {busy ? 'Deleting...' : 'Delete Project'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
