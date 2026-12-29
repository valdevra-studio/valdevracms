import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Download,
  History,
  Loader2,
  Lock,
  Package,
  PackagePlus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Tag,
  Terminal,
  Trash2,
} from '@/src/valdevra/iconsReact';
import {
  FRAMEWORK_PACKAGES_CATALOG,
  getPackageLifecycleLabel,
  type InertFrameworkPackageSpec,
  type PackageLifecycleStage,
} from '@/src/catalog/frameworkPackagesCatalog';
import {
  filterDirectoryPackagesForProject,
  findCatalogPackageByIdentifier,
  resolveProjectPackageTags,
} from '@/src/catalog/frameworkPackageDocs';
import { BUILTIN_APPLICATION_BLUEPRINTS } from '@/packages/cms/projects/src/blueprints';
import { navigateWithValdevra } from '@/src/core/navigation';
import { cmsRoutes } from '@/src/core/routes';
import { useValdevraStore } from '@/src/core/store';
import { getStudioAuthHeaders } from '@/src/valdevra/authBridge';
import { StudioAuthPanel } from '../StudioAuthPanel';
import { PackageDocsPanel } from '../PackageDocsPanel';

interface ProjectPackagesViewProps {
  projectId: string;
}

type ProjectPkgTab =
  | 'installed'
  | 'directory'
  | 'available'
  | 'updates'
  | 'disabled'
  | 'repositories'
  | 'history';

interface ProjectRepo {
  id: string;
  name: string;
  registryUrl: string;
  scopes: string[];
  authMode: string;
  credentialConfigured: boolean;
  status: string;
  lastSyncedAt: string | null;
  discoveredCount: number;
}

interface ProjectPkgRecord {
  name: string;
  key: string;
  version: string;
  latestAvailableVersion?: string;
  updateAvailable?: boolean;
  integrity: string;
  state: PackageLifecycleStage;
  enabled: boolean;
  downloadedAt: string | null;
  installedAt: string | null;
  lifecycleScriptsDetected: string[];
  lifecycleScriptsExecuted: boolean;
  rollbackSnapshots: Array<{ version: string; savedAt: string }>;
}

interface HistoryEvent {
  id: string;
  packageName: string;
  action: string;
  fromVersion?: string | null;
  toVersion?: string | null;
  outcome: string;
  detail: string;
  timestamp: string;
}

function authFetch(url: string, init?: RequestInit) {
  return fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...getStudioAuthHeaders(),
      ...(init?.headers ?? {}),
    },
  });
}

function readQueryParams(): { tab: string | null; pkg: string | null } {
  if (typeof window === 'undefined') return { tab: null, pkg: null };
  const params = new URLSearchParams(window.location.search);
  return {
    tab: params.get('tab'),
    pkg: params.get('pkg'),
  };
}

export function ProjectPackagesView({ projectId }: ProjectPackagesViewProps) {
  const { snapshot } = useValdevraStore();
  const project = (snapshot?.projects ?? []).find((p) => p.id === projectId);
  const blueprint = project?.blueprintId
    ? BUILTIN_APPLICATION_BLUEPRINTS.find((b) => b.id === project.blueprintId) ?? null
    : null;

  const projectTags = useMemo(
    () => resolveProjectPackageTags(project, blueprint),
    [project, blueprint]
  );

  const initialQuery = useMemo(() => readQueryParams(), []);
  const initialPkgSpec = useMemo(
    () => (initialQuery.pkg ? findCatalogPackageByIdentifier(initialQuery.pkg) : null),
    [initialQuery.pkg]
  );
  const [tab, setTab] = useState<ProjectPkgTab>(() => {
    const valid: ProjectPkgTab[] = [
      'installed',
      'directory',
      'available',
      'updates',
      'disabled',
      'repositories',
      'history',
    ];
    if (initialQuery.tab && (valid as string[]).includes(initialQuery.tab)) {
      return initialQuery.tab as ProjectPkgTab;
    }
    if (initialQuery.pkg) {
      return 'directory';
    }
    return 'installed';
  });
  const [highlightedPkgKey, setHighlightedPkgKey] = useState<string | null>(initialQuery.pkg);
  const [docsPkg, setDocsPkg] = useState<InertFrameworkPackageSpec | null>(initialPkgSpec);

  const [dirSelectedTag, setDirSelectedTag] = useState<string>('all');
  const [dirSearch, setDirSearch] = useState<string>(
    () => (initialPkgSpec ? initialPkgSpec.canonicalNpmName : initialQuery.pkg ?? '')
  );
  const [dirShowAll, setDirShowAll] = useState<boolean>(() => Boolean(initialQuery.pkg));
  const [dirLimit, setDirLimit] = useState(18);
  const [installingCatalogId, setInstallingCatalogId] = useState<string | null>(null);

  const [repositories, setRepositories] = useState<ProjectRepo[]>([]);
  const [packages, setPackages] = useState<ProjectPkgRecord[]>([]);
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [storageNamespace, setStorageNamespace] = useState(`project/${projectId}/packages/`);
  const [internalRegistryUrl, setInternalRegistryUrl] = useState('');
  const [offlineMode, setOfflineMode] = useState(true);
  const [npmrcText, setNpmrcText] = useState('');
  const [busy, setBusy] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [repoName, setRepoName] = useState('Valdevra Internal Registry');
  const [repoUrl, setRepoUrl] = useState('');
  const [repoScopes, setRepoScopes] = useState('@valdevra');

  const loadData = useCallback(async () => {
    const authHeaders = getStudioAuthHeaders();
    if (!authHeaders.Authorization && Object.keys(authHeaders).length === 0) {
      setAuthRequired(true);
      setFeedback(null);
      setBusy(false);
      return;
    }
    setBusy(true);
    try {
      const [pkgRes, rcRes] = await Promise.all([
        authFetch(`/api/studio/projects/${encodeURIComponent(projectId)}/packages`),
        authFetch(`/api/studio/projects/${encodeURIComponent(projectId)}/packages/npmrc`),
      ]);
      if (pkgRes.ok) {
        setAuthRequired(false);
        const d = await pkgRes.json();
        setRepositories(d.repositories ?? []);
        const fetchedPackages: ProjectPkgRecord[] = d.packages ?? [];
        setPackages(fetchedPackages);
        setHistory(d.history ?? []);
        if (d.storageNamespace) setStorageNamespace(d.storageNamespace);
        if (typeof d.offlineMode === 'boolean') setOfflineMode(d.offlineMode);
        if (d.internalRegistryUrl) {
          setInternalRegistryUrl(d.internalRegistryUrl);
          setRepoUrl((prev) => prev || d.internalRegistryUrl);
        }
        if (initialQuery.pkg) {
          const needle = initialQuery.pkg.trim().toLowerCase();
          const match = fetchedPackages.find(
            (p) =>
              p.name.toLowerCase() === needle ||
              p.key.toLowerCase() === needle ||
              (initialPkgSpec && p.name.toLowerCase() === initialPkgSpec.canonicalNpmName.toLowerCase())
          );
          if (match) {
            setHighlightedPkgKey(match.key);
            if (!initialQuery.tab) {
              setTab(match.installedAt ? 'installed' : 'available');
            }
          }
        }
      } else if (pkgRes.status === 401) {
        setAuthRequired(true);
        setFeedback(null);
      } else {
        const d = await pkgRes.json().catch(() => ({}));
        setFeedback({ type: 'err', text: d.error || 'Failed to load project package state.' });
      }
      if (rcRes.ok) {
        const d = await rcRes.json();
        setNpmrcText(d.npmrc || '');
      }
    } catch {
      setFeedback({ type: 'err', text: 'Failed to load project package state.' });
    } finally {
      setBusy(false);
    }
  }, [projectId, initialQuery.pkg, initialQuery.tab, initialPkgSpec]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void loadData();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadData]);

  const handleAddRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/studio/projects/${encodeURIComponent(projectId)}/packages/repositories`, {
        method: 'POST',
        body: JSON.stringify({
          name: repoName.trim() || 'Valdevra Internal Registry',
          registryUrl: repoUrl.trim() || internalRegistryUrl,
          scopes: repoScopes
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          authMode: 'none',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Could not add repository.' });
        return;
      }
      setFeedback({
        type: 'ok',
        text: `Repository "${data.repository.name}" registered for this project only. Sync metadata to discover available packages.`,
      });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: 'Network error while adding repository.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSyncRepo = async (repoId: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch(
        `/api/studio/projects/${encodeURIComponent(projectId)}/packages/repositories/${encodeURIComponent(repoId)}/sync`,
        { method: 'POST' }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Sync failed.' });
        return;
      }
      setFeedback({
        type: 'ok',
        text: `Synced ${data.discovered} available package(s). Zero packages downloaded, installed, or enabled.`,
      });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: 'Network error while syncing repository.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveRepo = async (repoId: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch(
        `/api/studio/projects/${encodeURIComponent(projectId)}/packages/repositories/${encodeURIComponent(repoId)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setFeedback({ type: 'ok', text: 'Repository removed from this project.' });
        await loadData();
      } else {
        const data = await res.json().catch(() => ({}));
        setFeedback({ type: 'err', text: data.error || 'Could not remove repository.' });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Network error while removing repository.' });
    } finally {
      setBusy(false);
    }
  };

  const handlePackageAction = async (
    action: 'download' | 'install' | 'enable' | 'disable' | 'rollback' | 'uninstall',
    pkg: ProjectPkgRecord,
    targetVersion?: string
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      let res: Response;
      if (action === 'download' || action === 'install') {
        res = await authFetch(`/api/studio/projects/${encodeURIComponent(projectId)}/packages/${action}`, {
          method: 'POST',
          body: JSON.stringify({ name: pkg.name, version: targetVersion || pkg.version }),
        });
      } else if (action === 'uninstall') {
        res = await authFetch(
          `/api/studio/projects/${encodeURIComponent(projectId)}/packages/${encodeURIComponent(pkg.key)}`,
          { method: 'DELETE' }
        );
      } else {
        res = await authFetch(
          `/api/studio/projects/${encodeURIComponent(projectId)}/packages/${encodeURIComponent(pkg.key)}/${action}`,
          { method: 'POST' }
        );
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || `Package ${action} failed.` });
        return;
      }
      setFeedback({
        type: 'ok',
        text:
          action === 'install'
            ? `Installed ${pkg.name}@${targetVersion || pkg.version} inside project storage (DISABLED by default).`
            : `Completed "${action}" for ${pkg.name}.`,
      });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: `Network error during package ${action}.` });
    } finally {
      setBusy(false);
    }
  };

  const handleDirectInstallFromCatalog = async (spec: InertFrameworkPackageSpec) => {
    setInstallingCatalogId(spec.id);
    setFeedback(null);
    try {
      const res = await authFetch(
        `/api/studio/projects/${encodeURIComponent(projectId)}/packages/install-from-catalog`,
        {
          method: 'POST',
          body: JSON.stringify({ packageId: spec.id }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || `Could not install ${spec.canonicalNpmName}.` });
        return;
      }
      const depsCount = Array.isArray(data.addedDependencies) ? data.addedDependencies.length : 0;
      setFeedback({
        type: 'ok',
        text: `Installed ${spec.canonicalNpmName}@${spec.version} directly into this project (DISABLED by default; full README.md docs included${depsCount ? `; ${depsCount} catalog dep(s) resolved` : ''}).`,
      });
      setHighlightedPkgKey(data.package?.key ?? null);
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: `Network error while installing ${spec.canonicalNpmName}.` });
    } finally {
      setInstallingCatalogId(null);
    }
  };

  const installedList = packages.filter((p) => p.installedAt);
  const availableList = packages.filter((p) => !p.installedAt);
  const updatesList = packages.filter((p) => p.updateAvailable);
  const disabledList = packages.filter((p) => p.installedAt && !p.enabled);

  const installedByCanonical = useMemo(() => {
    const map = new Map<string, ProjectPkgRecord>();
    for (const p of packages) {
      map.set(p.name.toLowerCase(), p);
      map.set(p.key.toLowerCase(), p);
    }
    return map;
  }, [packages]);

  const directoryMatchesAll = useMemo(
    () =>
      filterDirectoryPackagesForProject(FRAMEWORK_PACKAGES_CATALOG, projectTags, {
        showAll: false,
      }),
    [projectTags]
  );

  const directoryFiltered = useMemo(
    () =>
      filterDirectoryPackagesForProject(FRAMEWORK_PACKAGES_CATALOG, projectTags, {
        selectedTag: dirSelectedTag,
        search: dirSearch,
        showAll: dirShowAll,
      }),
    [projectTags, dirSelectedTag, dirSearch, dirShowAll]
  );

  const visibleList =
    tab === 'installed'
      ? installedList
      : tab === 'available'
        ? availableList
        : tab === 'updates'
          ? updatesList
          : tab === 'disabled'
            ? disabledList
            : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigateWithValdevra(cmsRoutes.project(projectId))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Project
            </button>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              {project?.name ?? projectId} · Packages
            </h1>
            <span className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-sky-800 dark:border-sky-500/35 dark:bg-sky-950/60 dark:text-sky-200">
              {offlineMode ? 'Internal / Offline Mode' : 'Internal + Import'}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Isolated project package environment:{' '}
            <code className="font-mono text-[11px]">{storageNamespace}</code>. Zero impact on Studio or other projects.
          </p>
        </div>

        {!authRequired ? (
          <button
            type="button"
            onClick={() => setTab('directory')}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
            Install from Directory ({directoryMatchesAll.length})
          </button>
        ) : null}
      </div>

      {authRequired ? (
        <StudioAuthPanel
          title="Sign in to manage project packages"
          onAuthenticated={() => {
            setAuthRequired(false);
            void loadData();
          }}
        />
      ) : null}

      {!authRequired ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
              <p className="text-[11px] font-medium text-slate-500 uppercase">Repositories</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{repositories.length}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
              <p className="text-[11px] font-medium text-slate-500 uppercase">Installed</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{installedList.length}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
              <p className="text-[11px] font-medium text-slate-500 uppercase">Disabled (Default)</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-300">{disabledList.length}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
              <p className="text-[11px] font-medium text-slate-500 uppercase">Directory Matches</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-sky-700 dark:text-sky-300">{directoryMatchesAll.length}</p>
            </div>
          </div>

          {feedback ? (
            <div
              role="status"
              className={`flex items-start justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/35 dark:bg-rose-950/40 dark:text-rose-200'
              }`}
            >
              <div className="flex items-start gap-2">
                {feedback.type === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden="true" />
                )}
                <span>{feedback.text}</span>
              </div>
              <button type="button" onClick={() => setFeedback(null)} className="text-[11px] font-semibold cursor-pointer">
                Dismiss
              </button>
            </div>
          ) : null}

          <div className="valdevra-scroll-strip flex flex-nowrap sm:flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1 w-full sm:w-fit max-w-full overflow-x-auto">
            {(
              [
                { id: 'installed', label: `Installed (${installedList.length})` },
                { id: 'directory', label: `Directory (${directoryMatchesAll.length})` },
                { id: 'available', label: `Available (${availableList.length})` },
                { id: 'updates', label: `Updates (${updatesList.length})` },
                { id: 'disabled', label: `Disabled (${disabledList.length})` },
                { id: 'repositories', label: `Repositories (${repositories.length})` },
                { id: 'history', label: `History (${history.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                data-testid={`project-packages-tab-${t.id}`}
                onClick={() => setTab(t.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {docsPkg ? (
            <PackageDocsPanel
              pkg={docsPkg}
              registryUrl={internalRegistryUrl || 'http://localhost:3000/api/studio/npm'}
              onClose={() => setDocsPkg(null)}
              actionSlot={(() => {
                const existing = installedByCanonical.get(docsPkg.canonicalNpmName.toLowerCase());
                if (existing?.installedAt) {
                  return (
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/50 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {existing.enabled ? 'Enabled in Project' : 'Installed (Disabled)'}
                    </span>
                  );
                }
                return (
                  <button
                    type="button"
                    disabled={installingCatalogId === docsPkg.id}
                    onClick={() => void handleDirectInstallFromCatalog(docsPkg)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    {installingCatalogId === docsPkg.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Install Directly
                  </button>
                );
              })()}
            />
          ) : null}

          {tab === 'directory' ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <h2 className="text-sm font-bold text-slate-900">
                      Recommended Directory for {project?.name ?? projectId}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Filtered by this project&apos;s tags
                      {blueprint ? ` (${blueprint.name})` : ''}. Install directly into your project storage (disabled by default) with complete docs &amp; implementation guides.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={dirShowAll}
                      onChange={(e) => {
                        setDirShowAll(e.target.checked);
                        setDirSelectedTag('all');
                        setDirLimit(18);
                      }}
                      className="rounded border-slate-300"
                    />
                    <span>Show all {FRAMEWORK_PACKAGES_CATALOG.length}</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDirSelectedTag('all');
                      setDirLimit(18);
                    }}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      dirSelectedTag === 'all'
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {dirShowAll ? 'All Directory Tags' : 'All Project Tags'}
                  </button>
                  {projectTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      data-testid={`project-dir-tag-${tag}`}
                      onClick={() => {
                        setDirSelectedTag(tag);
                        setDirLimit(18);
                      }}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[11px] font-medium cursor-pointer ${
                        dirSelectedTag === tag
                          ? 'border-sky-700 bg-sky-700 text-white'
                          : 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 dark:border-sky-500/35 dark:bg-sky-950/50 dark:text-sky-200'
                      }`}
                    >
                      <Tag className="h-2.5 w-2.5" aria-hidden="true" />
                      {tag}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={dirSearch}
                    onChange={(e) => {
                      setDirSearch(e.target.value);
                      setDirLimit(18);
                    }}
                    placeholder="Filter directory packages by name, @valdevra/..., category, or tag..."
                    aria-label="Filter project directory packages"
                    className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
                {directoryFiltered.slice(0, dirLimit).map(({ pkg, matchedTags }) => {
                  const installedRec = installedByCanonical.get(pkg.canonicalNpmName.toLowerCase());
                  const isInstalled = Boolean(installedRec?.installedAt);
                  const isInstalling = installingCatalogId === pkg.id;
                  const isHighlighted =
                    highlightedPkgKey !== null &&
                    (highlightedPkgKey.toLowerCase() === pkg.id.toLowerCase() ||
                      highlightedPkgKey.toLowerCase() === pkg.canonicalNpmName.toLowerCase());

                  return (
                    <div
                      key={pkg.id}
                      data-testid={`project-dir-pkg-${pkg.id}`}
                      className={`flex flex-col justify-between gap-3 rounded-lg border bg-white dark:bg-slate-900/70 p-4 transition-colors ${
                        isHighlighted
                          ? 'border-sky-500 ring-2 ring-sky-200 dark:ring-sky-500/30'
                          : 'border-slate-200 hover:border-slate-300 dark:border-slate-700/80 dark:hover:border-slate-600'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{pkg.name}</h3>
                            <p className="flex items-center gap-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 min-w-0">
                              <span className="truncate" title={pkg.canonicalNpmName}>{pkg.canonicalNpmName}</span>
                              <span className="shrink-0">· v{pkg.version}</span>
                            </p>
                          </div>
                          <span className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {pkg.hasExecutableRuntime ? 'RUNTIME' : 'SPEC'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{pkg.description}</p>
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {pkg.categoryLabel}
                          </span>
                          {matchedTags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] text-sky-800 dark:border-sky-500/30 dark:bg-sky-950/50 dark:text-sky-200"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5">
                        <button
                          type="button"
                          onClick={() => setDocsPkg(pkg)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          <BookOpen className="h-3 w-3" aria-hidden="true" />
                          <span>Docs &amp; Guide</span>
                        </button>

                        {isInstalled ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/50 dark:text-emerald-300 whitespace-nowrap">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            {installedRec?.enabled ? 'Enabled' : 'Installed'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isInstalling || busy}
                            onClick={() => void handleDirectInstallFromCatalog(pkg)}
                            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            {isInstalling ? (
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <PackagePlus className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>Install Directly</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {directoryFiltered.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400">
                  No packages match the selected tag and search filter. Try another project tag or enable &quot;Show all&quot;.
                </div>
              ) : null}

              {directoryFiltered.length > dirLimit ? (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setDirLimit((n) => n + 18)}
                    className="rounded-md border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    Show more ({directoryFiltered.length - dirLimit} remaining)
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'repositories' ? (
            <div className="space-y-4">
              <form onSubmit={handleAddRepo} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700 dark:bg-slate-900/70">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-slate-700 dark:text-slate-300" aria-hidden="true" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Register Project-Scoped Package Repository</h2>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Adding a repository only binds this project. It never installs or enables packages and never modifies other projects or Studio.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    value={repoName}
                    onChange={(e) => setRepoName(e.target.value)}
                    aria-label="Repository name"
                    placeholder="Repository name"
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400"
                  />
                  <input
                    type="url"
                    value={repoUrl}
                    onChange={(e) => setRepoUrl(e.target.value)}
                    aria-label="Repository registry URL"
                    placeholder="http://localhost:3000/api/studio/npm"
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400"
                  />
                  <input
                    type="text"
                    value={repoScopes}
                    onChange={(e) => setRepoScopes(e.target.value)}
                    aria-label="Repository scopes"
                    placeholder="@valdevra"
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 cursor-pointer"
                >
                  Add Repository to Project
                </button>
              </form>

              <div className="space-y-2.5">
                {repositories.map((repo) => (
                  <div
                    key={repo.id}
                    className="rounded-lg border border-slate-200 bg-white p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700 dark:bg-slate-900/70"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{repo.name}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {repo.scopes.join(', ')}
                        </span>
                        {repo.credentialConfigured ? (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                            Secured Credential
                          </span>
                        ) : null}
                      </div>
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">{repo.registryUrl}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Discovered: {repo.discoveredCount} · Last synced:{' '}
                        {repo.lastSyncedAt ? new Date(repo.lastSyncedAt).toLocaleString() : 'Never'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSyncRepo(repo.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        Sync Metadata
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveRepo(repo.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-900/60 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
                {repositories.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400">
                    No repositories registered for this project yet. Install directly from the <strong>Directory</strong> tab or register one above.
                  </div>
                ) : null}
              </div>

              {npmrcText ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 dark:border-slate-700 dark:bg-slate-900/70">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                    Generated Project <code>.npmrc</code> (Secret-Safe)
                  </div>
                  <pre className="overflow-x-auto rounded border border-slate-200 bg-white p-3 font-mono text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                    {npmrcText}
                  </pre>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab !== 'repositories' && tab !== 'history' && tab !== 'directory' ? (
            <div className="space-y-2.5">
              {visibleList.map((pkg) => {
                const catalogSpec = findCatalogPackageByIdentifier(pkg.name) ?? findCatalogPackageByIdentifier(pkg.key);
                const isHighlighted =
                  highlightedPkgKey !== null &&
                  (highlightedPkgKey.toLowerCase() === pkg.key.toLowerCase() ||
                    highlightedPkgKey.toLowerCase() === pkg.name.toLowerCase());
                return (
                  <div
                    key={pkg.key}
                    data-testid={`project-pkg-row-${pkg.key}`}
                    className={`rounded-lg border bg-white dark:bg-slate-900/70 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${
                      isHighlighted
                        ? 'border-sky-500 ring-2 ring-sky-200 dark:ring-sky-500/30'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Package className="h-4 w-4 text-slate-600 dark:text-slate-300" aria-hidden="true" />
                        <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">{pkg.name}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          v{pkg.version}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            pkg.state === 'ENABLED'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : pkg.state === 'INSTALLED_DISABLED' || pkg.state === 'DISABLED'
                                ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/50 dark:text-amber-200'
                                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {getPackageLifecycleLabel(pkg.state)}
                        </span>
                        {pkg.updateAvailable && pkg.latestAvailableVersion ? (
                          <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-900 dark:bg-sky-950/60 dark:text-sky-200">
                            Update: v{pkg.latestAvailableVersion}
                          </span>
                        ) : null}
                      </div>
                      <p className="font-mono text-[10px] text-slate-500 truncate">
                        {pkg.integrity.slice(0, 36)}… · Lifecycle scripts executed: {pkg.lifecycleScriptsExecuted ? 'yes' : 'no (blocked)'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {catalogSpec ? (
                        <button
                          type="button"
                          onClick={() => setDocsPkg(catalogSpec)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <BookOpen className="h-3 w-3" aria-hidden="true" />
                          Docs
                        </button>
                      ) : null}
                      {!pkg.installedAt ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handlePackageAction('download', pkg)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            Download
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handlePackageAction('install', pkg)}
                            className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                          >
                            Install (Disabled)
                          </button>
                        </>
                      ) : (
                        <>
                          {pkg.updateAvailable && pkg.latestAvailableVersion ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePackageAction('install', pkg, pkg.latestAvailableVersion)}
                              className="rounded-md bg-sky-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-800 cursor-pointer"
                            >
                              Update to v{pkg.latestAvailableVersion}
                            </button>
                          ) : null}
                          {pkg.enabled ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePackageAction('disable', pkg)}
                              className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/50 dark:text-amber-200 cursor-pointer"
                            >
                              Disable
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePackageAction('enable', pkg)}
                              className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                            >
                              Enable
                            </button>
                          )}
                          {pkg.rollbackSnapshots.length > 0 ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePackageAction('rollback', pkg)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              Rollback
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handlePackageAction('uninstall', pkg)}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800 dark:border-rose-500/35 dark:bg-rose-950/50 dark:text-rose-200 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                            Uninstall
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {visibleList.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 space-y-2">
                  <p>
                    No packages in the <strong>{tab}</strong> view for this project yet.
                  </p>
                  {tab === 'installed' ? (
                    <button
                      type="button"
                      onClick={() => setTab('directory')}
                      className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                    >
                      <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      Browse Project Directory
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'history' ? (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 text-xs font-bold text-slate-900">
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                Project Package History ({history.length})
              </div>
              <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                {history.map((ev) => (
                  <div key={ev.id} className="px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-slate-900">{ev.action}</span>{' '}
                      <span className="font-mono text-[11px] text-slate-500">{ev.packageName}</span>
                      <p className="text-[11px] text-slate-600">{ev.detail}</p>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">
                      {ev.outcome} · {new Date(ev.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
                {history.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500">
                    No package operations recorded for this project yet.
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
