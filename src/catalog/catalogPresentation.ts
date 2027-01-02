import type {
  ValdevraCatalogDashboardThemeEntry,
  ValdevraCatalogPluginEntry,
  ValdevraCatalogThemeEntry,
  ValdevraDashboardTheme,
  ValdevraResponsiveContract,
  ValdevraTheme,
} from '@cmsvaldevra/sdk';
import type { KernelSnapshot, ValdevraKernel } from '@/src/core/kernel';
import { cmsRoutes, resolveProjectPreviewHref } from '@/src/core/routes';
import {
  getThemePresets,
  getThemeRecipe,
  THEME_PLUGIN_RECIPES,
} from '@/src/catalog/themeRecipes';
import {
  MASTER_PLUGIN_CATALOG,
  getMasterPluginsContainingPlugin,
} from '@/src/catalog/masterPluginsCatalog';
import {
  getDashboardPluginMeta,
  isDashboardPluginId,
} from '@/src/catalog/dashboardPluginsCatalog';
import {
  getCatalogThemeSurfaceLabel,
  getCatalogThemeSurface,
} from '@/src/catalog/catalogTaxonomy';
import { DEFAULT_DASHBOARD_THEME_ID } from '@/src/catalog/dashboardThemesCatalog';
import {
  DASHBOARD_WIDGET_CATALOG,
  WEBSITE_WIDGET_CATALOG,
} from '@/src/catalog/widgetsCatalog';
import {
  FRAMEWORK_PACKAGES_CATALOG,
} from '@/src/catalog/frameworkPackagesCatalog';

export type CatalogPresentationKind =
  | 'plugin'
  | 'theme'
  | 'dashboard-theme'
  | 'master-plugin'
  | 'website-widget'
  | 'dashboard-widget'
  | 'framework-package';

export type ProjectInstallStatus = 'not-installed' | 'installed-disabled' | 'active';

export interface ProjectInstallRow {
  projectId: string;
  name: string;
  slug: string;
  isRootProject: boolean;
  installed: boolean;
  active: boolean;
  linkedToActiveTheme: boolean;
  linkedToActiveDashboard: boolean;
  status: ProjectInstallStatus;
}

export interface CatalogDimensionSpec {
  label: string;
  value: string;
  group: 'layout' | 'footprint' | 'runtime' | 'identity';
}

export interface CatalogDependencyItem {
  id: string;
  name: string;
  kind: 'plugin' | 'master' | 'npm' | 'theme';
  role: 'required' | 'recommended' | 'optional' | 'internal' | 'suite';
  version?: string;
  note?: string;
  inCatalog: boolean;
  statusInProject: ProjectInstallStatus | 'external' | 'missing-from-catalog';
  href?: string;
}

export interface CatalogConflictItem {
  id: string;
  name: string;
  reason: string;
}

export interface CatalogDependentItem {
  id: string;
  name: string;
  kind: 'theme' | 'dashboard-theme' | 'master' | 'plugin';
  relation: 'required-by' | 'recommended-by' | 'optional-for' | 'member-of' | 'dependency-of';
  version?: string;
  href?: string;
}

export interface CatalogRelatedItem {
  id: string;
  name: string;
  kind: CatalogPresentationKind;
  version: string;
  category: string;
  description: string;
  surfaceLabel: string;
  href: string;
}

export interface CatalogPresetSummary {
  id: string;
  name: string;
  description: string;
  requiredCount: number;
  recommendedCount: number;
}

export interface CatalogColorTokens {
  background: string;
  surface: string;
  surfaceMuted: string;
  text: string;
  textMuted: string;
  border: string;
  accent: string;
  accentText: string;
}

export interface CatalogPresentationModel {
  kind: CatalogPresentationKind;
  id: string;
  name: string;
  version: string;
  apiVersion: string;
  author: string;
  description: string;
  category: string;
  tags: string[];
  surfaceLabel: string;
  isCore: boolean;
  isDashboardPlugin: boolean;
  isExternal: boolean;
  exclusiveDomain?: string;
  coreSubsystem?: string;
  responsive?: ValdevraResponsiveContract;
  dimensions: CatalogDimensionSpec[];
  internalDependencies: CatalogDependencyItem[];
  packageDependencies: CatalogDependencyItem[];
  conflicts: CatalogConflictItem[];
  masterMemberships: CatalogDependentItem[];
  dependents: CatalogDependentItem[];
  presets: CatalogPresetSummary[];
  permissions: string[];
  supports: string[];
  targetSlots: string[];
  compatibleDashboardTypes: string[];
  typography?: { displayFont: string; bodyFont: string; monoFont: string };
  colorTokens?: CatalogColorTokens;
  previewSwatches?: readonly [string, string, string];
  defaultWidgetCount?: number;
  requiredPluginIds: string[];
  projectMatrix: ProjectInstallRow[];
  targetProject: ProjectInstallRow | null;
  relatedItems: CatalogRelatedItem[];
  backToCatalogHref: string;
  previewHref?: string;
  settingsHref?: string;
}

/** Minimal read-only kernel surface needed to build presentation models. */
export interface CatalogPresentationKernelReader {
  getPluginCatalog(): ValdevraCatalogPluginEntry[];
  getThemeCatalog(): ValdevraCatalogThemeEntry[];
  getDashboardThemeCatalog(): ValdevraCatalogDashboardThemeEntry[];
  getCatalogPluginEntry(id: string): ValdevraCatalogPluginEntry | undefined;
  getCatalogThemeEntry(id: string): ValdevraCatalogThemeEntry | undefined;
  getCatalogDashboardThemeEntry(id: string): ValdevraCatalogDashboardThemeEntry | undefined;
  getDashboardThemeById(id: string): ValdevraDashboardTheme | undefined;
  getThemeById(id: string): ValdevraTheme | undefined;
}

export function resolveDefaultTargetProjectId(
  snapshot: Pick<KernelSnapshot, 'projects' | 'rootProjectId' | 'activeProjectContextId'>,
  preferredProjectId?: string | null
): string | null {
  const projects = snapshot.projects ?? [];
  if (projects.length === 0) return null;
  if (preferredProjectId && projects.some((p) => p.id === preferredProjectId)) {
    return preferredProjectId;
  }
  if (
    snapshot.activeProjectContextId &&
    projects.some((p) => p.id === snapshot.activeProjectContextId)
  ) {
    return snapshot.activeProjectContextId;
  }
  if (snapshot.rootProjectId && projects.some((p) => p.id === snapshot.rootProjectId)) {
    return snapshot.rootProjectId;
  }
  return projects[0]!.id;
}

export function buildProjectInstallMatrix(
  snapshot: Pick<KernelSnapshot, 'projects' | 'projectData' | 'rootProjectId'> &
    Partial<Pick<KernelSnapshot, 'dashboardPreferences'>>,
  kind: CatalogPresentationKind,
  itemId: string
): ProjectInstallRow[] {
  const projects = snapshot.projects ?? [];
  return projects.map((project) => {
    const bucket = snapshot.projectData?.[project.id];
    const isRootProject = project.id === snapshot.rootProjectId;

    if (!bucket) {
      return {
        projectId: project.id,
        name: project.name,
        slug: project.slug,
        isRootProject,
        installed: false,
        active: false,
        linkedToActiveTheme: false,
        linkedToActiveDashboard: false,
        status: 'not-installed',
      };
    }

    if (kind === 'plugin') {
      const enabledSet = new Set(bucket.enabledPlugins ?? []);
      const installedSet = new Set([...(bucket.installedPlugins ?? []), ...enabledSet]);
      const active = enabledSet.has(itemId);
      const installed = installedSet.has(itemId);
      const linkedToActiveTheme = Boolean(
        bucket.activeThemeId &&
          (bucket.themeLinkedPlugins?.[bucket.activeThemeId] ?? []).includes(itemId)
      );
      const linkedToActiveDashboard = Boolean(
        bucket.activeDashboardThemeId &&
          (bucket.dashboardThemeLinkedPlugins?.[bucket.activeDashboardThemeId] ?? []).includes(
            itemId
          )
      );
      return {
        projectId: project.id,
        name: project.name,
        slug: project.slug,
        isRootProject,
        installed,
        active,
        linkedToActiveTheme,
        linkedToActiveDashboard,
        status: active ? 'active' : installed ? 'installed-disabled' : 'not-installed',
      };
    }

    if (kind === 'theme') {
      const active = bucket.activeThemeId === itemId;
      const installedThemes = new Set([
        ...(bucket.installedThemes ?? []),
        ...(bucket.activeThemeId ? [bucket.activeThemeId] : []),
      ]);
      const installed = active || installedThemes.has(itemId);
      return {
        projectId: project.id,
        name: project.name,
        slug: project.slug,
        isRootProject,
        installed,
        active,
        linkedToActiveTheme: active,
        linkedToActiveDashboard: false,
        status: active ? 'active' : installed ? 'installed-disabled' : 'not-installed',
      };
    }

    if (kind === 'dashboard-theme') {
      const activeDashId = bucket.activeDashboardThemeId ?? DEFAULT_DASHBOARD_THEME_ID;
      const active = activeDashId === itemId;
      const installedDashThemes = new Set([
        ...(bucket.installedDashboardThemes ?? []),
        DEFAULT_DASHBOARD_THEME_ID,
        activeDashId,
      ]);
      const installed = active || installedDashThemes.has(itemId);
      return {
        projectId: project.id,
        name: project.name,
        slug: project.slug,
        isRootProject,
        installed,
        active,
        linkedToActiveTheme: false,
        linkedToActiveDashboard: active,
        status: active ? 'active' : installed ? 'installed-disabled' : 'not-installed',
      };
    }

    if (kind === 'master-plugin') {
      const suite = MASTER_PLUGIN_CATALOG.find((m) => m.id === itemId);
      const memberIds = suite?.members.map((m) => m.pluginId) ?? [];
      const enabledSet = new Set(bucket.enabledPlugins ?? []);
      const installedSet = new Set([...(bucket.installedPlugins ?? []), ...enabledSet]);
      const installedCount = memberIds.filter((id) => installedSet.has(id)).length;
      const activeCount = memberIds.filter((id) => enabledSet.has(id)).length;
      const allActive = memberIds.length > 0 && activeCount === memberIds.length;
      const anyInstalled = installedCount > 0;
      return {
        projectId: project.id,
        name: project.name,
        slug: project.slug,
        isRootProject,
        installed: anyInstalled,
        active: allActive,
        linkedToActiveTheme: false,
        linkedToActiveDashboard: false,
        status: allActive ? 'active' : anyInstalled ? 'installed-disabled' : 'not-installed',
      };
    }

    if (kind === 'dashboard-widget') {
      const activeDashId = bucket.activeDashboardThemeId ?? DEFAULT_DASHBOARD_THEME_ID;
      const order = snapshot.dashboardPreferences?.[activeDashId]?.widgetOrder ?? [];
      const active = order.some((w) => w.id === itemId && w.visible !== false);
      return {
        projectId: project.id,
        name: project.name,
        slug: project.slug,
        isRootProject,
        installed: active,
        active,
        linkedToActiveTheme: false,
        linkedToActiveDashboard: active,
        status: active ? 'active' : 'not-installed',
      };
    }

    return {
      projectId: project.id,
      name: project.name,
      slug: project.slug,
      isRootProject,
      installed: false,
      active: false,
      linkedToActiveTheme: false,
      linkedToActiveDashboard: false,
      status: 'not-installed',
    };
  });
}

function getPluginStatusInProject(
  snapshot: Pick<KernelSnapshot, 'projectData'>,
  projectId: string | null,
  pluginId: string
): ProjectInstallStatus {
  if (!projectId) return 'not-installed';
  const bucket = snapshot.projectData?.[projectId];
  if (!bucket) return 'not-installed';
  if ((bucket.enabledPlugins ?? []).includes(pluginId)) return 'active';
  if ((bucket.installedPlugins ?? []).includes(pluginId)) return 'installed-disabled';
  return 'not-installed';
}

function buildResponsiveDimensions(
  responsive?: ValdevraResponsiveContract
): CatalogDimensionSpec[] {
  if (!responsive) return [];
  const specs: CatalogDimensionSpec[] = [];
  if (typeof responsive.minViewportPx === 'number') {
    specs.push({
      label: 'Min Viewport Width',
      value: `${responsive.minViewportPx}px+`,
      group: 'layout',
    });
  }
  if (responsive.supportedViewports?.length) {
    specs.push({
      label: 'Supported Viewports',
      value: responsive.supportedViewports.join(', '),
      group: 'layout',
    });
  }
  specs.push({
    label: 'Fluid Layout',
    value: responsive.fluidLayout ? 'Yes (responsive)' : 'Fixed',
    group: 'layout',
  });
  if (responsive.mobileNavigation) {
    specs.push({
      label: 'Mobile Navigation',
      value: responsive.mobileNavigation,
      group: 'layout',
    });
  }
  if (typeof responsive.touchFriendly === 'boolean') {
    specs.push({
      label: 'Touch Friendly',
      value: responsive.touchFriendly ? 'Yes' : 'No',
      group: 'layout',
    });
  }
  if (typeof responsive.containerQueries === 'boolean') {
    specs.push({
      label: 'Container Queries',
      value: responsive.containerQueries ? 'Enabled' : 'Standard media queries',
      group: 'layout',
    });
  }
  return specs;
}

function resolveProjectPreviewLink(
  snapshot: Pick<KernelSnapshot, 'projects'>,
  targetProjectId: string | null,
  themeId: string
): string {
  if (!targetProjectId) {
    return cmsRoutes.previewTheme(themeId, { from: 'catalog-themes' });
  }
  const project = (snapshot.projects ?? []).find((p) => p.id === targetProjectId);
  return resolveProjectPreviewHref(project, {
    previewTheme: themeId,
    from: 'catalog-themes',
    fromProjectId: targetProjectId,
  });
}

function buildProjectSettingsLink(
  kind: CatalogPresentationKind,
  itemId: string,
  targetProject: ProjectInstallRow | null
): string | undefined {
  if (!targetProject || !targetProject.installed) return undefined;
  if (kind === 'plugin') {
    return cmsRoutes.projectPluginSettings(targetProject.projectId, itemId);
  }
  if (kind === 'theme') {
    return cmsRoutes.projectThemeSettings(targetProject.projectId, itemId);
  }
  return cmsRoutes.projectDashboardThemeSettings(targetProject.projectId, itemId);
}

export function buildPluginPresentationModel(
  kernel: CatalogPresentationKernelReader | ValdevraKernel,
  snapshot: KernelSnapshot,
  pluginId: string,
  preferredProjectId?: string | null
): CatalogPresentationModel | null {
  const entry = kernel.getCatalogPluginEntry(pluginId);
  if (!entry) return null;

  const { plugin } = entry;
  const manifest = plugin.manifest;
  const isDashPlugin = isDashboardPluginId(pluginId);
  const dashMeta = isDashPlugin ? getDashboardPluginMeta(pluginId) : undefined;
  const targetProjectId = resolveDefaultTargetProjectId(snapshot, preferredProjectId);
  const projectMatrix = buildProjectInstallMatrix(snapshot, 'plugin', pluginId);
  const targetProject =
    projectMatrix.find((row) => row.projectId === targetProjectId) ?? null;

  const allPluginEntries = kernel.getPluginCatalog();
  const pluginEntryMap = new Map(allPluginEntries.map((e) => [e.id, e]));

  const internalDependencies: CatalogDependencyItem[] = Object.entries(
    manifest.dependencies ?? {}
  ).map(([depId, versionRange]) => {
    const depEntry = pluginEntryMap.get(depId);
    const inCatalog = Boolean(depEntry);
    return {
      id: depId,
      name: depEntry?.plugin.manifest.name ?? depId,
      kind: 'plugin',
      role: 'internal',
      version: versionRange,
      inCatalog,
      statusInProject: inCatalog
        ? getPluginStatusInProject(snapshot, targetProjectId, depId)
        : 'missing-from-catalog',
      href: inCatalog
        ? cmsRoutes.catalogPlugin(depId, undefined, {
            from: 'catalog-plugins',
            projectId: targetProjectId ?? undefined,
          })
        : undefined,
    };
  });

  const packageDependencies: CatalogDependencyItem[] = Object.entries(
    manifest.npmDependencies ?? {}
  ).map(([pkgName, versionRange]) => ({
    id: pkgName,
    name: pkgName,
    kind: 'npm',
    role: 'required',
    version: versionRange,
    inCatalog: false,
    statusInProject: 'external',
  }));

  const conflicts: CatalogConflictItem[] = Object.entries(manifest.conflicts ?? {}).map(
    ([conflictId, reason]) => ({
      id: conflictId,
      name: pluginEntryMap.get(conflictId)?.plugin.manifest.name ?? conflictId,
      reason,
    })
  );

  const masterMemberships: CatalogDependentItem[] = getMasterPluginsContainingPlugin(pluginId).map(
    (suite) => ({
      id: suite.id,
      name: suite.name,
      kind: 'master',
      relation: 'member-of',
      version: suite.version,
      href: cmsRoutes.catalog('master-plugins'),
    })
  );

  const dependents: CatalogDependentItem[] = [];
  // Reverse deps from website theme recipes
  for (const [themeId, recipe] of Object.entries(THEME_PLUGIN_RECIPES)) {
    const themeEntry = kernel.getCatalogThemeEntry(themeId);
    const themeName = themeEntry?.theme.manifest.name ?? themeId;
    const match = (recipe.plugins ?? []).find((r) => r.id === pluginId);
    if (match) {
      dependents.push({
        id: themeId,
        name: themeName,
        kind: 'theme',
        relation: match.role === 'required' ? 'required-by' : 'optional-for',
        version: themeEntry?.theme.manifest.version,
        href: cmsRoutes.catalogTheme(themeId, undefined, {
          from: 'catalog-themes',
          projectId: targetProjectId ?? undefined,
        }),
      });
    }
  }
  // Reverse deps from dashboard themes
  for (const dtEntry of kernel.getDashboardThemeCatalog()) {
    const match = (dtEntry.theme.manifest.dependencies ?? []).find(
      (dep) => dep.pluginId === pluginId
    );
    if (match) {
      dependents.push({
        id: dtEntry.id,
        name: dtEntry.theme.manifest.name,
        kind: 'dashboard-theme',
        relation: match.required ? 'required-by' : 'optional-for',
        version: dtEntry.theme.manifest.version,
        href: cmsRoutes.catalogDashboardTheme(dtEntry.id, undefined, {
          from: 'catalog-dashboard-themes',
          projectId: targetProjectId ?? undefined,
        }),
      });
    }
  }
  // Reverse deps from other plugins
  for (const otherEntry of allPluginEntries) {
    if (otherEntry.id === pluginId) continue;
    if (otherEntry.plugin.manifest.dependencies?.[pluginId]) {
      dependents.push({
        id: otherEntry.id,
        name: otherEntry.plugin.manifest.name,
        kind: 'plugin',
        relation: 'dependency-of',
        version: otherEntry.plugin.manifest.version,
        href: cmsRoutes.catalogPlugin(otherEntry.id, undefined, {
          from: 'catalog-plugins',
          projectId: targetProjectId ?? undefined,
        }),
      });
    }
  }

  const dimensions: CatalogDimensionSpec[] = [
    { label: 'Plugin ID', value: manifest.id, group: 'identity' },
    { label: 'Version', value: `v${manifest.version}`, group: 'identity' },
    { label: 'SDK API Version', value: `v${manifest.apiVersion}`, group: 'runtime' },
    { label: 'Surface', value: isDashPlugin ? 'Dashboard Plugin' : 'Website & CMS Plugin', group: 'runtime' },
    { label: 'Internal Dependencies', value: String(internalDependencies.length), group: 'footprint' },
    { label: 'NPM Dependencies', value: String(packageDependencies.length), group: 'footprint' },
    { label: 'Declared Permissions', value: String(manifest.permissions.length), group: 'footprint' },
    { label: 'Reverse Dependents', value: String(dependents.length), group: 'footprint' },
    ...buildResponsiveDimensions(manifest.responsive),
  ];
  if (manifest.exclusiveDomain) {
    dimensions.push({
      label: 'Exclusive Domain',
      value: manifest.exclusiveDomain,
      group: 'runtime',
    });
  }
  if (manifest.coreSubsystem) {
    dimensions.push({
      label: 'Core Subsystem',
      value: manifest.coreSubsystem,
      group: 'runtime',
    });
  }

  const requiredPluginIds = internalDependencies
    .filter((d) => d.inCatalog)
    .map((d) => d.id);

  // Related plugins: same category or sharing a master suite
  const suiteSiblingIds = new Set<string>();
  for (const suite of getMasterPluginsContainingPlugin(pluginId)) {
    for (const member of suite.members) {
      if (member.pluginId !== pluginId) suiteSiblingIds.add(member.pluginId);
    }
  }

  const relatedItems: CatalogRelatedItem[] = allPluginEntries
    .filter((candidate) => candidate.id !== pluginId)
    .map((candidate) => {
      const sameCategory = candidate.category === entry.category;
      const inSameSuite = suiteSiblingIds.has(candidate.id);
      const score = (inSameSuite ? 2 : 0) + (sameCategory ? 1 : 0);
      return { candidate, score };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.candidate.plugin.manifest.name.localeCompare(b.candidate.plugin.manifest.name))
    .slice(0, 6)
    .map(({ candidate }) => ({
      id: candidate.id,
      name: candidate.plugin.manifest.name,
      kind: 'plugin' as const,
      version: candidate.plugin.manifest.version,
      category: candidate.category,
      description: candidate.plugin.manifest.description,
      surfaceLabel: isDashboardPluginId(candidate.id) ? 'Dashboard Plugin' : 'Plugin',
      href: cmsRoutes.catalogPlugin(candidate.id, undefined, {
        from: 'catalog-plugins',
        projectId: targetProjectId ?? undefined,
      }),
    }));

  return {
    kind: 'plugin',
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    apiVersion: manifest.apiVersion,
    author: manifest.author,
    description: manifest.description,
    category: entry.category,
    tags: [...entry.tags],
    surfaceLabel: isDashPlugin ? 'Dashboard Plugin' : entry.isCore ? 'Core Module' : 'Plugin',
    isCore: Boolean(entry.isCore || manifest.isCoreModule),
    isDashboardPlugin: isDashPlugin,
    isExternal: (snapshot.externalPluginPackageIds ?? []).includes(pluginId),
    exclusiveDomain: manifest.exclusiveDomain,
    coreSubsystem: manifest.coreSubsystem,
    responsive: manifest.responsive,
    dimensions,
    internalDependencies,
    packageDependencies,
    conflicts,
    masterMemberships,
    dependents,
    presets: [],
    permissions: [...manifest.permissions],
    supports: [],
    targetSlots: dashMeta ? [...dashMeta.targetSlots] : [],
    compatibleDashboardTypes: dashMeta ? [...dashMeta.compatibleDashboardTypes] : [],
    requiredPluginIds,
    projectMatrix,
    targetProject,
    relatedItems,
    backToCatalogHref: targetProjectId
      ? cmsRoutes.projectCatalog(targetProjectId, isDashPlugin ? 'dashboard-plugins' : 'plugins')
      : cmsRoutes.catalog(isDashPlugin ? 'dashboard-plugins' : 'plugins'),
    settingsHref: buildProjectSettingsLink('plugin', pluginId, targetProject),
  };
}

export function buildThemePresentationModel(
  kernel: CatalogPresentationKernelReader | ValdevraKernel,
  snapshot: KernelSnapshot,
  themeId: string,
  preferredProjectId?: string | null
): CatalogPresentationModel | null {
  const entry = kernel.getCatalogThemeEntry(themeId);
  if (!entry) return null;

  const { theme } = entry;
  const manifest = theme.manifest;
  const surface = getCatalogThemeSurface(entry);
  const surfaceLabel = getCatalogThemeSurfaceLabel(surface);
  const targetProjectId = resolveDefaultTargetProjectId(snapshot, preferredProjectId);
  const projectMatrix = buildProjectInstallMatrix(snapshot, 'theme', themeId);
  const targetProject =
    projectMatrix.find((row) => row.projectId === targetProjectId) ?? null;

  const allPluginEntries = kernel.getPluginCatalog();
  const pluginEntryMap = new Map(allPluginEntries.map((e) => [e.id, e]));
  const recipe = getThemeRecipe(themeId);
  const presetsRaw = getThemePresets(themeId);

  const internalDependencies: CatalogDependencyItem[] = [];
  const seenDepIds = new Set<string>();

  for (const masterId of recipe?.requiredMasterPlugins ?? []) {
    const suite = MASTER_PLUGIN_CATALOG.find((m) => m.id === masterId);
    internalDependencies.push({
      id: masterId,
      name: suite?.name ?? masterId,
      kind: 'master',
      role: 'suite',
      version: suite?.version,
      note: suite ? `${suite.members.length} plugins in suite` : undefined,
      inCatalog: Boolean(suite),
      statusInProject: suite ? 'active' : 'missing-from-catalog',
      href: cmsRoutes.catalog('master-plugins'),
    });
    seenDepIds.add(masterId);
  }

  for (const spec of recipe?.plugins ?? []) {
    if (seenDepIds.has(spec.id)) continue;
    seenDepIds.add(spec.id);
    const depEntry = pluginEntryMap.get(spec.id);
    internalDependencies.push({
      id: spec.id,
      name: depEntry?.plugin.manifest.name ?? spec.id,
      kind: 'plugin',
      role: spec.role === 'required' ? 'required' : 'recommended',
      version: depEntry?.plugin.manifest.version,
      note: spec.reason,
      inCatalog: Boolean(depEntry),
      statusInProject: depEntry
        ? getPluginStatusInProject(snapshot, targetProjectId, spec.id)
        : 'missing-from-catalog',
      href: depEntry
        ? cmsRoutes.catalogPlugin(spec.id, undefined, {
            from: 'catalog-plugins',
            projectId: targetProjectId ?? undefined,
          })
        : undefined,
    });
  }

  const supports: string[] = [];
  if (manifest.supports.darkMode) supports.push('Dark Mode');
  if (manifest.supports.menus.length > 0) {
    supports.push(`${manifest.supports.menus.length} Menu Slot${manifest.supports.menus.length === 1 ? '' : 's'} (${manifest.supports.menus.join(', ')})`);
  }
  if (manifest.supports.widgetAreas.length > 0) {
    supports.push(`${manifest.supports.widgetAreas.length} Widget Area${manifest.supports.widgetAreas.length === 1 ? '' : 's'} (${manifest.supports.widgetAreas.join(', ')})`);
  }

  const dimensions: CatalogDimensionSpec[] = [
    { label: 'Theme ID', value: manifest.id, group: 'identity' },
    { label: 'Version', value: `v${manifest.version}`, group: 'identity' },
    { label: 'SDK API Version', value: `v${manifest.apiVersion}`, group: 'runtime' },
    { label: 'Surface', value: surfaceLabel, group: 'runtime' },
    { label: 'Container Max Width', value: theme.tokens.spacing.containerMax, group: 'layout' },
    { label: 'Section Gap', value: theme.tokens.spacing.sectionGap, group: 'layout' },
    { label: 'Card Radius', value: theme.tokens.radii.card, group: 'layout' },
    { label: 'Button Radius', value: theme.tokens.radii.button, group: 'layout' },
    { label: 'Menu Locations', value: String(manifest.supports.menus.length), group: 'footprint' },
    { label: 'Widget Areas', value: String(manifest.supports.widgetAreas.length), group: 'footprint' },
    { label: 'Theme Presets', value: String(presetsRaw.length), group: 'footprint' },
    { label: 'Dark Mode Support', value: manifest.supports.darkMode ? 'Yes' : 'Light only', group: 'layout' },
    ...buildResponsiveDimensions(manifest.responsive),
  ];

  const requiredPluginIds = internalDependencies
    .filter((d) => d.kind === 'plugin' && d.role === 'required' && d.inCatalog)
    .map((d) => d.id);

  const presets: CatalogPresetSummary[] = presetsRaw.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    requiredCount: (p.requiredPlugins ?? []).length,
    recommendedCount: (p.optionalPlugins ?? []).length,
  }));

  const relatedItems: CatalogRelatedItem[] = kernel
    .getThemeCatalog()
    .filter((candidate) => candidate.id !== themeId)
    .map((candidate) => {
      const sameCategory = candidate.category === entry.category;
      const sameSurface = getCatalogThemeSurface(candidate) === surface;
      return { candidate, score: (sameCategory ? 2 : 0) + (sameSurface ? 1 : 0) };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.candidate.theme.manifest.name.localeCompare(b.candidate.theme.manifest.name))
    .slice(0, 6)
    .map(({ candidate }) => ({
      id: candidate.id,
      name: candidate.theme.manifest.name,
      kind: 'theme' as const,
      version: candidate.theme.manifest.version,
      category: candidate.category,
      description: candidate.theme.manifest.description,
      surfaceLabel: getCatalogThemeSurfaceLabel(getCatalogThemeSurface(candidate)),
      href: cmsRoutes.catalogTheme(candidate.id, undefined, {
        from: 'catalog-themes',
        projectId: targetProjectId ?? undefined,
      }),
    }));

  return {
    kind: 'theme',
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    apiVersion: manifest.apiVersion,
    author: manifest.author,
    description: manifest.description,
    category: entry.category,
    tags: [...entry.tags],
    surfaceLabel,
    isCore: Boolean(entry.isCore),
    isDashboardPlugin: false,
    isExternal: (snapshot.externalThemePackageIds ?? []).includes(themeId),
    responsive: manifest.responsive,
    dimensions,
    internalDependencies,
    packageDependencies: [],
    conflicts: [],
    masterMemberships: [],
    dependents: [],
    presets,
    permissions: [],
    supports,
    targetSlots: [...manifest.supports.widgetAreas],
    compatibleDashboardTypes: [],
    typography: { ...theme.tokens.typography },
    colorTokens: { ...theme.tokens.colors },
    requiredPluginIds,
    projectMatrix,
    targetProject,
    relatedItems,
    backToCatalogHref: targetProjectId
      ? cmsRoutes.projectCatalog(targetProjectId, 'themes')
      : cmsRoutes.catalog('themes'),
    previewHref: resolveProjectPreviewLink(snapshot, targetProjectId, themeId),
    settingsHref: buildProjectSettingsLink('theme', themeId, targetProject),
  };
}

export function buildDashboardThemePresentationModel(
  kernel: CatalogPresentationKernelReader | ValdevraKernel,
  snapshot: KernelSnapshot,
  themeId: string,
  preferredProjectId?: string | null
): CatalogPresentationModel | null {
  const entry = kernel.getCatalogDashboardThemeEntry(themeId);
  const dt = entry?.theme ?? kernel.getDashboardThemeById(themeId);
  if (!dt) return null;

  const manifest = dt.manifest;
  const targetProjectId = resolveDefaultTargetProjectId(snapshot, preferredProjectId);
  const projectMatrix = buildProjectInstallMatrix(snapshot, 'dashboard-theme', themeId);
  const targetProject =
    projectMatrix.find((row) => row.projectId === targetProjectId) ?? null;

  const requiredPluginIds = (manifest.dependencies ?? [])
    .filter((dep) => dep.required)
    .map((dep) => dep.pluginId);

  const allPluginEntries = kernel.getPluginCatalog();
  const pluginEntryMap = new Map(allPluginEntries.map((e) => [e.id, e]));

  const internalDependencies: CatalogDependencyItem[] = (manifest.dependencies ?? []).map((dep) => {
    const pluginEntry = pluginEntryMap.get(dep.pluginId);
    const inCatalog = Boolean(pluginEntry);
    return {
      id: dep.pluginId,
      name: pluginEntry?.plugin.manifest.name ?? dep.pluginId,
      kind: 'plugin',
      role: dep.required ? 'required' : 'optional',
      version: pluginEntry?.plugin.manifest.version,
      note: dep.reason,
      inCatalog,
      statusInProject: inCatalog
        ? getPluginStatusInProject(snapshot, targetProjectId, dep.pluginId)
        : 'missing-from-catalog',
      href: inCatalog
        ? cmsRoutes.catalogPlugin(dep.pluginId, undefined, {
            from: 'catalog-plugins',
            projectId: targetProjectId ?? undefined,
          })
        : undefined,
    };
  });

  const supports: string[] = [];
  if (manifest.supports.lightMode) supports.push('Light Mode');
  if (manifest.supports.darkMode) supports.push('Dark Mode');
  if (manifest.supports.topNav) supports.push('Top Navigation');
  if (manifest.supports.compactRail) supports.push('Compact Rail');
  if (manifest.supports.widgetGrid) supports.push('Widget Grid');

  const dimensions: CatalogDimensionSpec[] = [
    { label: 'Theme ID', value: manifest.id, group: 'identity' },
    { label: 'Version', value: `v${manifest.version}`, group: 'identity' },
    { label: 'SDK API Version', value: `v${manifest.apiVersion}`, group: 'runtime' },
    { label: 'Navigation Style', value: manifest.navStyle, group: 'layout' },
    { label: 'Density', value: manifest.density, group: 'layout' },
    { label: 'Appearance', value: manifest.appearance, group: 'layout' },
    { label: 'Home Preset', value: manifest.homePreset, group: 'layout' },
    { label: 'Header Style', value: manifest.headerStyle, group: 'layout' },
    { label: 'Card Radius', value: dt.tokens.radii.card, group: 'layout' },
    { label: 'Control Radius', value: dt.tokens.radii.control, group: 'layout' },
    { label: 'Default Widgets', value: String(dt.defaultWidgets.length), group: 'footprint' },
    { label: 'Required Dependencies', value: String(requiredPluginIds.length), group: 'footprint' },
    ...buildResponsiveDimensions(manifest.responsive),
  ];

  const relatedItems: CatalogRelatedItem[] = kernel
    .getDashboardThemeCatalog()
    .filter((candidate) => candidate.id !== themeId)
    .map((candidate) => {
      const sameCategory = candidate.category === (entry?.category ?? manifest.category);
      const sameNav = candidate.theme.manifest.navStyle === manifest.navStyle;
      return { candidate, score: (sameCategory ? 2 : 0) + (sameNav ? 1 : 0) };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.candidate.theme.manifest.name.localeCompare(b.candidate.theme.manifest.name))
    .slice(0, 6)
    .map(({ candidate }) => ({
      id: candidate.id,
      name: candidate.theme.manifest.name,
      kind: 'dashboard-theme' as const,
      version: candidate.theme.manifest.version,
      category: candidate.category,
      description: candidate.theme.manifest.description,
      surfaceLabel: 'Dashboard Theme',
      href: cmsRoutes.catalogDashboardTheme(candidate.id, undefined, {
        from: 'catalog-dashboard-themes',
        projectId: targetProjectId ?? undefined,
      }),
    }));

  return {
    kind: 'dashboard-theme',
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    apiVersion: manifest.apiVersion,
    author: manifest.author,
    description: manifest.description,
    category: entry?.category ?? manifest.category,
    tags: [...(entry?.tags ?? manifest.tags)],
    surfaceLabel: 'Dashboard Theme',
    isCore: Boolean(manifest.isCoreFallback || entry?.isCoreFallback),
    isDashboardPlugin: false,
    isExternal: false,
    responsive: manifest.responsive,
    dimensions,
    internalDependencies,
    packageDependencies: [],
    conflicts: [],
    masterMemberships: [],
    dependents: [],
    presets: [],
    permissions: [],
    supports,
    targetSlots: [],
    compatibleDashboardTypes: [manifest.homePreset],
    typography: { ...dt.tokens.typography },
    colorTokens: { ...dt.tokens.colors },
    previewSwatches: dt.previewSwatches,
    defaultWidgetCount: dt.defaultWidgets.length,
    requiredPluginIds,
    projectMatrix,
    targetProject,
    relatedItems,
    backToCatalogHref: targetProjectId
      ? cmsRoutes.projectCatalog(targetProjectId, 'dashboard-themes')
      : cmsRoutes.catalog('dashboard-themes'),
    settingsHref: buildProjectSettingsLink('dashboard-theme', themeId, targetProject),
  };
}

export function buildMasterPluginPresentationModel(
  kernel: CatalogPresentationKernelReader | ValdevraKernel,
  snapshot: KernelSnapshot,
  masterId: string,
  preferredProjectId?: string | null
): CatalogPresentationModel | null {
  const suite = MASTER_PLUGIN_CATALOG.find((m) => m.id === masterId);
  if (!suite) return null;

  const targetProjectId = resolveDefaultTargetProjectId(snapshot, preferredProjectId);
  const projectMatrix = buildProjectInstallMatrix(snapshot, 'master-plugin', masterId);
  const targetProject =
    projectMatrix.find((row) => row.projectId === targetProjectId) ?? null;

  const allPluginEntries = kernel.getPluginCatalog();
  const pluginEntryMap = new Map(allPluginEntries.map((e) => [e.id, e]));

  const internalDependencies: CatalogDependencyItem[] = suite.members.map((member) => {
    const depEntry = pluginEntryMap.get(member.pluginId);
    const inCatalog = Boolean(depEntry);
    return {
      id: member.pluginId,
      name: depEntry?.plugin.manifest.name ?? member.pluginId,
      kind: 'plugin',
      role: member.defaultEnabled ? 'recommended' : 'optional',
      version: depEntry?.plugin.manifest.version,
      note: member.role,
      inCatalog,
      statusInProject: inCatalog
        ? getPluginStatusInProject(snapshot, targetProjectId, member.pluginId)
        : 'missing-from-catalog',
      href: inCatalog
        ? cmsRoutes.catalogPlugin(member.pluginId, undefined, {
            from: 'catalog-plugins',
            projectId: targetProjectId ?? undefined,
          })
        : undefined,
    };
  });

  const recommendedIds = suite.members
    .filter((m) => m.defaultEnabled && pluginEntryMap.has(m.pluginId))
    .map((m) => m.pluginId);

  const dimensions: CatalogDimensionSpec[] = [
    { label: 'Suite ID', value: suite.id, group: 'identity' },
    { label: 'Version', value: `v${suite.version}`, group: 'identity' },
    { label: 'Category', value: suite.category, group: 'identity' },
    { label: 'Included Plugins', value: String(suite.members.length), group: 'footprint' },
    { label: 'Recommended Core', value: String(recommendedIds.length), group: 'footprint' },
    {
      label: 'Optional Members',
      value: String(suite.members.length - recommendedIds.length),
      group: 'footprint',
    },
    { label: 'Suite Type', value: 'Master Plugin Bundle', group: 'runtime' },
  ];

  const relatedItems: CatalogRelatedItem[] = MASTER_PLUGIN_CATALOG.filter(
    (other) => other.id !== masterId
  )
    .slice(0, 6)
    .map((other) => ({
      id: other.id,
      name: other.name,
      kind: 'master-plugin' as const,
      version: other.version,
      category: other.category,
      description: other.summary,
      surfaceLabel: 'Master Suite',
      href: cmsRoutes.catalogMasterPlugin(other.id, {
        from: 'catalog-master-plugins',
        projectId: targetProjectId ?? undefined,
      }),
    }));

  return {
    kind: 'master-plugin',
    id: suite.id,
    name: suite.name,
    version: suite.version,
    apiVersion: '1.0.0',
    author: 'Valdevra Suite Team',
    description: suite.description,
    category: suite.category,
    tags: [...suite.tags],
    surfaceLabel: 'Master Plugin Suite',
    isCore: false,
    isDashboardPlugin: false,
    isExternal: false,
    dimensions,
    internalDependencies,
    packageDependencies: [],
    conflicts: [],
    masterMemberships: [],
    dependents: [],
    presets: [],
    permissions: [],
    supports: [
      `${suite.members.length} orchestrated plugin members`,
      `${recommendedIds.length} recommended default plugins`,
      'Independent per-project installation',
    ],
    targetSlots: [],
    compatibleDashboardTypes: [],
    requiredPluginIds: suite.members.map((m) => m.pluginId),
    projectMatrix,
    targetProject,
    relatedItems,
    backToCatalogHref: targetProjectId
      ? cmsRoutes.projectCatalog(targetProjectId, 'master-plugins')
      : cmsRoutes.catalog('master-plugins'),
  };
}

export function buildWidgetPresentationModel(
  snapshot: KernelSnapshot,
  surface: 'website' | 'dashboard',
  widgetId: string,
  preferredProjectId?: string | null
): CatalogPresentationModel | null {
  const targetProjectId = resolveDefaultTargetProjectId(snapshot, preferredProjectId);

  if (surface === 'dashboard') {
    const widget = DASHBOARD_WIDGET_CATALOG.find((w) => w.id === widgetId);
    if (!widget) return null;
    const projectMatrix = buildProjectInstallMatrix(snapshot, 'dashboard-widget', widget.id);
    const targetProject =
      projectMatrix.find((row) => row.projectId === targetProjectId) ?? null;

    const dimensions: CatalogDimensionSpec[] = [
      { label: 'Widget ID', value: widget.id, group: 'identity' },
      { label: 'Surface', value: 'Admin Dashboard', group: 'runtime' },
      { label: 'Default Size', value: widget.defaultSize.toUpperCase(), group: 'layout' },
      { label: 'Preview Kind', value: widget.previewKind, group: 'layout' },
      { label: 'Core Widget', value: widget.isCore ? 'Yes' : 'Adaptive', group: 'runtime' },
      {
        label: 'Theme Compatibility',
        value:
          widget.compatibleThemes === 'all'
            ? 'All Dashboard Themes'
            : `${widget.compatibleThemes.length} themes`,
        group: 'footprint',
      },
    ];

    const relatedItems: CatalogRelatedItem[] = DASHBOARD_WIDGET_CATALOG.filter(
      (other) => other.id !== widget.id && other.category === widget.category
    )
      .slice(0, 6)
      .map((other) => ({
        id: other.id,
        name: other.title,
        kind: 'dashboard-widget' as const,
        version: '1.0.0',
        category: other.category,
        description: other.description,
        surfaceLabel: 'Dashboard Widget',
        href: cmsRoutes.catalogWidget('dashboard', other.id, {
          from: 'catalog-dashboard-widgets',
          projectId: targetProjectId ?? undefined,
        }),
      }));

    return {
      kind: 'dashboard-widget',
      id: widget.id,
      name: widget.title,
      version: '1.0.0',
      apiVersion: '1.0.0',
      author: 'Valdevra Core UI',
      description: widget.description,
      category: widget.category,
      tags: [...widget.tags],
      surfaceLabel: 'Dashboard Widget',
      isCore: widget.isCore,
      isDashboardPlugin: false,
      isExternal: false,
      dimensions,
      internalDependencies: [],
      packageDependencies: [],
      conflicts: [],
      masterMemberships: [],
      dependents: [],
      presets: [],
      permissions: [],
      supports: [`Default grid span: ${widget.defaultSize}`, `Preview: ${widget.previewKind}`],
      targetSlots: ['admin.dashboard.widgets'],
      compatibleDashboardTypes:
        widget.compatibleThemes === 'all' ? ['all'] : [...widget.compatibleThemes],
      requiredPluginIds: [],
      projectMatrix,
      targetProject,
      relatedItems,
      backToCatalogHref: targetProjectId
        ? cmsRoutes.projectCatalog(targetProjectId, 'dashboard-widgets')
        : cmsRoutes.catalog('dashboard-widgets'),
    };
  }

  const widget = WEBSITE_WIDGET_CATALOG.find((w) => w.id === widgetId);
  if (!widget) return null;
  const projectMatrix = buildProjectInstallMatrix(snapshot, 'website-widget', widget.id);
  const targetProject =
    projectMatrix.find((row) => row.projectId === targetProjectId) ?? null;

  const dimensions: CatalogDimensionSpec[] = [
    { label: 'Widget ID', value: widget.id, group: 'identity' },
    { label: 'Surface', value: 'Website Frontend', group: 'runtime' },
    { label: 'Slot Target', value: widget.slotTarget, group: 'layout' },
    { label: 'Preview Kind', value: widget.previewKind, group: 'layout' },
    {
      label: 'Theme Compatibility',
      value:
        widget.compatibleThemes === 'all'
          ? 'All Website Themes'
          : `${widget.compatibleThemes.length} themes`,
      group: 'footprint',
    },
  ];

  const relatedItems: CatalogRelatedItem[] = WEBSITE_WIDGET_CATALOG.filter(
    (other) => other.id !== widget.id && other.category === widget.category
  )
    .slice(0, 6)
    .map((other) => ({
      id: other.id,
      name: other.title,
      kind: 'website-widget' as const,
      version: '1.0.0',
      category: other.category,
      description: other.description,
      surfaceLabel: 'Website Widget',
      href: cmsRoutes.catalogWidget('website', other.id, {
        from: 'catalog-website-widgets',
        projectId: targetProjectId ?? undefined,
      }),
    }));

  return {
    kind: 'website-widget',
    id: widget.id,
    name: widget.title,
    version: '1.0.0',
    apiVersion: '1.0.0',
    author: 'Valdevra Storefront UI',
    description: widget.description,
    category: widget.category,
    tags: [...widget.tags],
    surfaceLabel: 'Website Widget',
    isCore: false,
    isDashboardPlugin: false,
    isExternal: false,
    dimensions,
    internalDependencies: [],
    packageDependencies: [],
    conflicts: [],
    masterMemberships: [],
    dependents: [],
    presets: [],
    permissions: [],
    supports: [
      `Target slot: ${widget.slotTarget}`,
      ...widget.recommendedFor.map((r) => `Recommended for: ${r}`),
    ],
    targetSlots: [widget.slotTarget],
    compatibleDashboardTypes: [],
    requiredPluginIds: [],
    projectMatrix,
    targetProject,
    relatedItems,
    backToCatalogHref: targetProjectId
      ? cmsRoutes.projectCatalog(targetProjectId, 'website-widgets')
      : cmsRoutes.catalog('website-widgets'),
  };
}

export function buildFrameworkPackagePresentationModel(
  snapshot: KernelSnapshot,
  packageId: string,
  preferredProjectId?: string | null
): CatalogPresentationModel | null {
  const pkg = FRAMEWORK_PACKAGES_CATALOG.find(
    (p) => p.id === packageId || p.npmName === packageId || p.canonicalNpmName === packageId
  );
  if (!pkg) return null;

  const targetProjectId = resolveDefaultTargetProjectId(snapshot, preferredProjectId);
  const projectMatrix = buildProjectInstallMatrix(snapshot, 'framework-package', pkg.id);
  const targetProject =
    projectMatrix.find((row) => row.projectId === targetProjectId) ?? null;

  const packageDependencies: CatalogDependencyItem[] = [
    ...pkg.requiredDeps.map((dep) => ({
      id: dep,
      name: dep,
      kind: 'npm' as const,
      role: 'required' as const,
      inCatalog: false,
      statusInProject: 'external' as const,
    })),
    ...pkg.optionalDeps.map((dep) => ({
      id: dep,
      name: dep,
      kind: 'npm' as const,
      role: 'optional' as const,
      inCatalog: false,
      statusInProject: 'external' as const,
    })),
  ];

  const dimensions: CatalogDimensionSpec[] = [
    { label: 'Canonical NPM Name', value: pkg.canonicalNpmName, group: 'identity' },
    { label: 'Version', value: `v${pkg.version}`, group: 'identity' },
    { label: 'Scope', value: pkg.scope, group: 'identity' },
    { label: 'Organization', value: pkg.organization, group: 'identity' },
    { label: 'License', value: pkg.license, group: 'runtime' },
    { label: 'Framework Range', value: pkg.frameworkRange, group: 'runtime' },
    { label: 'SDK API Version', value: pkg.sdkApiVersion, group: 'runtime' },
    { label: 'Executable Runtime', value: pkg.hasExecutableRuntime ? 'Yes' : 'Inert / Types', group: 'runtime' },
    { label: 'Required Deps', value: String(pkg.requiredDeps.length), group: 'footprint' },
    { label: 'Optional Deps', value: String(pkg.optionalDeps.length), group: 'footprint' },
    { label: 'Origin', value: pkg.origin, group: 'identity' },
    { label: 'Status', value: pkg.devStatus, group: 'runtime' },
  ];

  const relatedItems: CatalogRelatedItem[] = FRAMEWORK_PACKAGES_CATALOG.filter(
    (other) => other.id !== pkg.id && other.category === pkg.category
  )
    .slice(0, 6)
    .map((other) => ({
      id: other.id,
      name: other.name,
      kind: 'framework-package' as const,
      version: other.version,
      category: other.categoryLabel,
      description: other.description,
      surfaceLabel: other.scope,
      href: cmsRoutes.catalogFrameworkPackage(other.id, {
        from: 'catalog-framework-packages',
        projectId: targetProjectId ?? undefined,
      }),
    }));

  return {
    kind: 'framework-package',
    id: pkg.id,
    name: pkg.name,
    version: pkg.version,
    apiVersion: pkg.sdkApiVersion,
    author: pkg.publisher,
    description: pkg.documentationSummary || pkg.description,
    category: pkg.categoryLabel,
    tags: [...pkg.tags],
    surfaceLabel: pkg.isFirstParty ? 'Framework Package' : 'External Package',
    isCore: pkg.origin === 'workspace-core',
    isDashboardPlugin: false,
    isExternal: !pkg.isFirstParty,
    dimensions,
    internalDependencies: [],
    packageDependencies,
    conflicts: [],
    masterMemberships: [],
    dependents: [],
    presets: [],
    permissions: [],
    supports: [
      `License: ${pkg.license}`,
      `Repository source: ${pkg.repoSource}`,
      `Checksum: ${pkg.checksum.slice(0, 16)}…`,
    ],
    targetSlots: [],
    compatibleDashboardTypes: [],
    requiredPluginIds: [],
    projectMatrix,
    targetProject,
    relatedItems,
    backToCatalogHref: targetProjectId
      ? cmsRoutes.projectCatalog(targetProjectId, 'framework-packages')
      : cmsRoutes.catalog('framework-packages'),
  };
}
