import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ExternalLink,
  Plug,
  ShieldCheck,
  Wand2,
  XCircle,
} from '@/src/valdevra/iconsReact';
import type { ValdevraComplianceReport } from '@cmsvaldevra/sdk';
import {
  getRequiredPluginIdsForTheme,
  getThemeDeclaredPluginIds,
  getThemePluginTags,
  getThemeRecipe,
  resolveThemeDependencyStatus,
} from '@/src/catalog/themeRecipes';
import { checkThemeCompliance } from '@/src/core/compliance';
import { navigateWithValdevra, useValdevraSearch } from '@/src/core/navigation';
import { parseQueryString } from '@/src/core/routing';
import {
  cmsRoutes,
  resolveProjectBackTarget,
  resolveProjectPreviewHref,
  type RouteOriginKey,
} from '@/src/core/routes';
import {
  autoCaptureComponentFeaturedImage,
  getSnapshotActionVisibility,
} from '@/src/core/componentSnapshots';
import { activateThemeWithDependencies } from '@/src/core/themeActivation';
import { useValdevraStore } from '@/src/core/store';
import { ThemeSettingsStudio } from './ExtensionSettingsStudio';

interface ThemeSettingsPageProps {
  themeId: string;
  sectionId?: string;
  source: 'library' | 'catalog';
}

export function ThemeSettingsPage({
  themeId,
  sectionId,
  source,
}: ThemeSettingsPageProps) {
  const { kernel, snapshot, activeProjectId } = useValdevraStore();
  const navSearch = useValdevraSearch();
  const query = parseQueryString(navSearch);
  const [complianceReport, setComplianceReport] = useState<ValdevraComplianceReport | null>(null);
  const [recipeBusy, setRecipeBusy] = useState<'install' | 'demo' | null>(null);
  const [busyPluginId, setBusyPluginId] = useState<string | null>(null);
  const requestedPluginTag =
    typeof query.tag === 'string' && query.tag.trim() ? query.tag.trim().toLowerCase() : null;

  const theme = useMemo(() => {
    if (!kernel) return undefined;
    return kernel.getThemeById(themeId) ?? kernel.getCatalogThemeEntry(themeId)?.theme;
  }, [kernel, themeId]);

  if (!kernel || !snapshot) return null;

  const fallbackBack = activeProjectId
    ? source === 'catalog'
      ? { label: 'Theme Catalog', href: cmsRoutes.projectCatalog(activeProjectId, 'themes') }
      : { label: 'Project Themes', href: cmsRoutes.projectThemes(activeProjectId) }
    : source === 'catalog'
      ? { label: 'Theme Catalog', href: cmsRoutes.catalog('themes') }
      : { label: 'My Themes', href: cmsRoutes.themes() };
  const backTarget = resolveProjectBackTarget(query.from, activeProjectId, fallbackBack);
  const originKey = query.from as RouteOriginKey | undefined;
  const activeProject = activeProjectId
    ? (snapshot.projects ?? []).find((p) => p.id === activeProjectId)
    : undefined;

  if (!theme) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8 space-y-4">
        <button
          type="button"
          onClick={() => navigateWithValdevra(backTarget.href)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to {backTarget.label}</span>
        </button>
        <div className="space-y-1.5">
          <h1 className="text-xl font-bold text-slate-900">Theme Not Found</h1>
          <p className="text-sm text-slate-600">
            No installed or catalog theme matches <code className="font-mono text-xs">{themeId}</code>.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              navigateWithValdevra(
                activeProjectId ? cmsRoutes.projectThemes(activeProjectId) : cmsRoutes.themes()
              )
            }
            className="rounded-md bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            Open My Themes
          </button>
          <button
            type="button"
            onClick={() =>
              navigateWithValdevra(
                activeProjectId
                  ? cmsRoutes.projectCatalog(activeProjectId, 'themes')
                  : cmsRoutes.catalog('themes')
              )
            }
            className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Browse Theme Catalog
          </button>
        </div>
      </div>
    );
  }

  const canManage = kernel.can('settings:write');
  const projectBucket = activeProjectId ? snapshot.projectData?.[activeProjectId] : undefined;
  const inAccount =
    activeProjectId && projectBucket
      ? (projectBucket.installedThemes ?? [projectBucket.activeThemeId]).includes(theme.manifest.id)
      : kernel.getUserThemeIds().includes(theme.manifest.id);
  const isActive = activeProjectId
    ? projectBucket?.activeThemeId === theme.manifest.id
    : snapshot.activeThemeId === theme.manifest.id;
  const themeValues = activeProjectId
    ? (projectBucket?.themeCustomizers?.[theme.manifest.id] ?? {})
    : (snapshot.themeCustomizers[theme.manifest.id] ?? {});
  const recipe = getThemeRecipe(theme.manifest.id);
  const effectiveEnabled = projectBucket?.enabledPlugins ?? snapshot.enabledPlugins;
  const effectiveEnabledSet = new Set(effectiveEnabled);
  const effectiveLinked = (
    (projectBucket?.themeLinkedPlugins ?? snapshot.themeLinkedPlugins)?.[theme.manifest.id] ?? []
  ).filter((pid) => effectiveEnabledSet.has(pid));
  const declaredIds = getThemeDeclaredPluginIds(theme.manifest.id);
  const declaredSet = new Set(declaredIds.allDeclaredIds);
  const linkedDeclaredCount = effectiveLinked.filter((pid) => declaredSet.has(pid)).length;
  const linkedManualCount = effectiveLinked.filter((pid) => !declaredSet.has(pid)).length;
  const themeCatalogTags = kernel.getCatalogThemeEntry(theme.manifest.id)?.tags ?? [];
  const themePluginTags = getThemePluginTags(theme.manifest.id, themeCatalogTags);
  const depStatus = resolveThemeDependencyStatus(
    theme.manifest.id,
    effectiveEnabled,
    effectiveLinked
  );

  const handleSectionChange = (nextSectionId: string) => {
    const nextUrl = activeProjectId
      ? cmsRoutes.projectThemeSettings(activeProjectId, theme.manifest.id, nextSectionId)
      : source === 'catalog'
        ? cmsRoutes.catalogTheme(theme.manifest.id, nextSectionId, { from: originKey })
        : cmsRoutes.themeSettings(theme.manifest.id, nextSectionId, { from: originKey });
    navigateWithValdevra(nextUrl, { replace: true });
  };

  const handleInstallAllRecommended = async () => {
    const ids = getRequiredPluginIdsForTheme(theme.manifest.id);
    if (ids.length === 0) return;
    setRecipeBusy('install');
    try {
      if (activeProjectId) {
        for (const pid of ids) {
          await kernel.activatePluginFromThemeInProject(activeProjectId, theme.manifest.id, pid);
        }
      } else {
        await kernel.installRecommendedPluginsForTheme(theme.manifest.id, ids);
      }
    } finally {
      setRecipeBusy(null);
    }
  };

  const handleInstallSingleDependency = async (pluginId: string) => {
    setBusyPluginId(pluginId);
    try {
      if (activeProjectId) {
        await kernel.activatePluginFromThemeInProject(activeProjectId, theme.manifest.id, pluginId);
      } else {
        await kernel.activatePluginFromTheme(theme.manifest.id, pluginId);
      }
    } finally {
      setBusyPluginId(null);
    }
  };

  const handleApplyDemo = async () => {
    if (!recipe) return;
    setRecipeBusy('demo');
    try {
      if (depStatus.missingRequiredIds.length > 0) {
        if (activeProjectId) {
          for (const pid of depStatus.missingRequiredIds) {
            await kernel.activatePluginFromThemeInProject(activeProjectId, theme.manifest.id, pid);
          }
        } else {
          await kernel.installRecommendedPluginsForTheme(
            theme.manifest.id,
            depStatus.missingRequiredIds
          );
        }
      }
      if (activeProjectId) {
        await kernel.applyThemeDemoConfigInProject(
          activeProjectId,
          theme.manifest.id,
          recipe.demoThemeCustomizer,
          recipe.demoPluginSettings
        );
      } else {
        await kernel.applyThemeDemoConfig(
          theme.manifest.id,
          recipe.demoThemeCustomizer,
          recipe.demoPluginSettings
        );
      }
    } finally {
      setRecipeBusy(null);
    }
  };

  return (
    <div className="space-y-5 min-w-0">
      {/* Dedicated Window Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigateWithValdevra(backTarget.href)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to {backTarget.label}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {source === 'catalog' && inAccount ? (
              <button
                type="button"
                onClick={() =>
                  navigateWithValdevra(
                    activeProjectId
                      ? cmsRoutes.projectThemeSettings(activeProjectId, theme.manifest.id, sectionId)
                      : cmsRoutes.themeSettings(theme.manifest.id, sectionId, {
                          from: 'catalog-themes',
                        })
                  )
                }
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Open in My Themes
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setComplianceReport(checkThemeCompliance(theme))}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>SDK Check</span>
            </button>
            {getSnapshotActionVisibility(kernel, snapshot).showSettingsCaptureButtons ? (
              <button
                type="button"
                onClick={() =>
                  void autoCaptureComponentFeaturedImage(kernel, {
                    kind: 'website-theme',
                    id: theme.manifest.id,
                    title: theme.manifest.name,
                    description: theme.manifest.description,
                    version: theme.manifest.version,
                    category: kernel.getCatalogThemeEntry(theme.manifest.id)?.category,
                    palette: {
                      background: theme.tokens.colors.background,
                      surface: theme.tokens.colors.surface,
                      surfaceMuted: theme.tokens.colors.surfaceMuted,
                      text: theme.tokens.colors.text,
                      textMuted: theme.tokens.colors.textMuted,
                      border: theme.tokens.colors.border,
                      accent: theme.tokens.colors.accent,
                      accentText: theme.tokens.colors.accentText,
                      cardRadius: theme.tokens.radii.card,
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Capture Screenshot</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() =>
                navigateWithValdevra(
                  activeProjectId
                    ? resolveProjectPreviewHref(activeProject, {
                        previewTheme: theme.manifest.id,
                        from: originKey ?? 'themes',
                        fromProjectId: activeProjectId,
                      })
                    : cmsRoutes.previewTheme(theme.manifest.id, {
                        from: originKey ?? 'themes',
                      })
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Preview Live</span>
            </button>
            {!inAccount ? (
              <button
                type="button"
                disabled={!canManage}
                onClick={async () => {
                  if (activeProjectId) {
                    await kernel.installThemeInProject(activeProjectId, theme.manifest.id);
                  } else {
                    await kernel.addThemeToAccount(theme.manifest.id);
                  }
                }}
                className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                {activeProjectId ? 'Add to Project' : 'Add to My Themes'}
              </button>
            ) : !isActive ? (
              <button
                type="button"
                disabled={!canManage}
                onClick={async () => {
                  await activateThemeWithDependencies(
                    kernel,
                    theme.manifest.id,
                    activeProjectId ? { projectId: activeProjectId } : undefined
                  );
                }}
                className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                Activate Theme
              </button>
            ) : null}
          </div>
        </div>

        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {theme.manifest.name}
            </h1>
            {isActive ? (
              <span className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                Active
              </span>
            ) : inAccount ? (
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                Installed
              </span>
            ) : (
              <span className="rounded bg-sky-50 border border-sky-200 px-2 py-0.5 text-[11px] font-medium text-sky-800">
                Catalog Preview
              </span>
            )}
          </div>
          <p className="text-sm text-slate-600 max-w-3xl">{theme.manifest.description}</p>
          <p className="font-mono text-[11px] text-slate-400 break-words">
            {theme.manifest.id} · v{theme.manifest.version} · API {theme.manifest.apiVersion} · by {theme.manifest.author}
          </p>
        </div>
      </div>

      {/* Compact Theme-Scoped Plugins Strip */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900/60">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Plug className="h-3.5 w-3.5 text-slate-700 shrink-0 dark:text-slate-300" aria-hidden="true" />
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {effectiveLinked.length} Active Plugin{effectiveLinked.length === 1 ? '' : 's'} Connected to This Theme
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              ({linkedDeclaredCount} declared · {linkedManualCount} manual)
            </span>
          </div>
          {themePluginTags.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Theme tags:</span>
              {themePluginTags.slice(0, 7).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    const base = activeProjectId
                      ? cmsRoutes.projectThemeSettings(
                          activeProjectId,
                          theme.manifest.id,
                          'theme-plugins-hub'
                        )
                      : cmsRoutes.themeSettings(theme.manifest.id, 'theme-plugins-hub', {
                          from: originKey,
                        });
                    const sep = base.includes('?') ? '&' : '?';
                    navigateWithValdevra(`${base}${sep}tag=${encodeURIComponent(tag)}`, {
                      replace: true,
                    });
                  }}
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700 hover:border-slate-400 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  #{tag}
                </button>
              ))}
              {themePluginTags.length > 7 ? (
                <span className="text-[10px] text-slate-400">+{themePluginTags.length - 7}</span>
              ) : null}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => {
            const base = activeProjectId
              ? cmsRoutes.projectThemeSettings(
                  activeProjectId,
                  theme.manifest.id,
                  'theme-plugins-hub'
                )
              : cmsRoutes.themeSettings(theme.manifest.id, 'theme-plugins-hub', {
                  from: originKey,
                });
            navigateWithValdevra(base, { replace: true });
          }}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
        >
          <Plug className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Plugins by Tags</span>
        </button>
      </div>

      {/* Inline Required Plugin Notice (only inside activated theme when any required plugin is still missing) */}
      {isActive && depStatus.missingRequiredIds.length > 0 ? (() => {
        const globalOnlySet = new Set(depStatus.globalOnlyRequiredIds);
        return (
          <div
            role="status"
            data-testid="active-theme-dependencies-notice"
            className="min-w-0 overflow-hidden rounded-lg border border-amber-300 bg-amber-50 p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <Plug className="h-4 w-4 text-amber-700 mt-0.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-bold leading-snug text-amber-950 break-words">
                    {depStatus.missingRequiredIds.length} Required Plugin
                    {depStatus.missingRequiredIds.length === 1 ? '' : 's'} Missing for {theme.manifest.name}
                  </p>
                  <p className="text-xs leading-relaxed text-amber-900/90 break-words">
                    Activate and connect them to unlock their live settings right inside this theme workspace.
                  </p>
                </div>
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:shrink-0 sm:flex-row sm:flex-wrap sm:items-center">
                <button
                  type="button"
                  disabled={!canManage || recipeBusy !== null}
                  onClick={() => void handleInstallAllRecommended()}
                  className="inline-flex min-h-9 w-full items-center justify-center rounded-md bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-950 disabled:opacity-45 cursor-pointer sm:min-h-0 sm:w-auto whitespace-nowrap"
                >
                  {recipeBusy === 'install'
                    ? 'Activating...'
                    : `Activate All (${depStatus.missingRequiredIds.length})`}
                </button>
                {recipe ? (
                  <button
                    type="button"
                    disabled={!canManage || recipeBusy !== null}
                    onClick={() => void handleApplyDemo()}
                    className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-45 cursor-pointer sm:min-h-0 sm:w-auto whitespace-nowrap"
                  >
                    <Wand2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{recipeBusy === 'demo' ? 'Applying...' : 'Apply Demo Preset'}</span>
                  </button>
                ) : null}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap">
              {depStatus.missingRequiredIds.map((pid) => {
                const pObj = kernel.getPluginById(pid) ?? kernel.getCatalogPluginEntry(pid)?.plugin;
                const isGlobalOnly = globalOnlySet.has(pid);
                const isBusy = busyPluginId === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    disabled={!canManage || busyPluginId !== null}
                    onClick={() => void handleInstallSingleDependency(pid)}
                    className="inline-flex min-h-9 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-amber-300 bg-white px-3 py-1.5 text-left text-[11px] font-medium text-amber-950 hover:bg-amber-100 disabled:opacity-45 cursor-pointer sm:min-h-0 lg:w-auto lg:justify-start"
                  >
                    <span className="min-w-0 truncate">
                      {pObj?.manifest.name ?? pid}
                    </span>
                    <span className="shrink-0 font-semibold text-amber-800">
                      {isBusy ? 'Linking...' : isGlobalOnly ? 'Link' : '+ Activate'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })() : null}

      {/* Inline Compliance Report */}
      {complianceReport ? (
        <div
          className={`rounded-lg border p-4 text-xs space-y-2 ${
            complianceReport.valid
              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
              : 'border-red-200 bg-red-50 text-red-950'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              {complianceReport.valid ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              ) : (
                <XCircle className="h-4 w-4 text-red-700" aria-hidden="true" />
              )}
              SDK Contract Audit: {complianceReport.targetId} (
              {complianceReport.valid ? 'COMPLIANT' : 'FAILED'})
            </span>
            <button
              type="button"
              onClick={() => setComplianceReport(null)}
              className="underline text-[11px] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 pt-1">
            {complianceReport.items.map((item) => (
              <div key={item.id} className="flex items-start gap-2">
                {item.status === 'pass' ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                ) : (
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <p className="font-medium">{item.label}</p>
                  <p className="opacity-85 break-words">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Full-Page Responsive Theme Settings Workspace */}
      <ThemeSettingsStudio
        theme={theme}
        values={themeValues}
        canManage={canManage}
        isActive={isActive}
        inAccount={inAccount}
        fullPage
        initialSectionId={sectionId}
        requestedPluginTag={requestedPluginTag}
        onSectionChange={handleSectionChange}
        onSave={async (next) => {
          if (activeProjectId) {
            await kernel.configureThemeInProject(activeProjectId, theme.manifest.id, next);
          } else {
            await kernel.updateThemeCustomizer(theme.manifest.id, next);
          }
          kernel.notify({ title: `${theme.manifest.name} settings saved`, variant: 'success' });
        }}
        onQuickApply={async (next, msg) => {
          if (activeProjectId) {
            await kernel.configureThemeInProject(activeProjectId, theme.manifest.id, next);
          } else {
            await kernel.updateThemeCustomizer(theme.manifest.id, next);
          }
          if (msg) {
            kernel.notify({ title: msg.title, description: msg.description, variant: 'success' });
          }
        }}
        onActivate={async () => {
          await activateThemeWithDependencies(
            kernel,
            theme.manifest.id,
            activeProjectId ? { projectId: activeProjectId } : undefined
          );
        }}
        onAddToAccount={async () => {
          if (activeProjectId) {
            await kernel.installThemeInProject(activeProjectId, theme.manifest.id);
          } else {
            await kernel.addThemeToAccount(theme.manifest.id);
          }
        }}
        onRunSdkCheck={() => setComplianceReport(checkThemeCompliance(theme))}
      />
    </div>
  );
}
