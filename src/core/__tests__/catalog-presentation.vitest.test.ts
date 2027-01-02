import { describe, expect, it } from 'vitest';
import {
  buildDashboardThemePresentationModel,
  buildFrameworkPackagePresentationModel,
  buildMasterPluginPresentationModel,
  buildPluginPresentationModel,
  buildProjectInstallMatrix,
  buildThemePresentationModel,
  buildWidgetPresentationModel,
  resolveDefaultTargetProjectId,
  type CatalogPresentationKernelReader,
} from '@/src/catalog/catalogPresentation';
import { MASTER_PLUGIN_CATALOG } from '@/src/catalog/masterPluginsCatalog';
import { DASHBOARD_WIDGET_CATALOG, WEBSITE_WIDGET_CATALOG } from '@/src/catalog/widgetsCatalog';
import { FRAMEWORK_PACKAGES_CATALOG } from '@/src/catalog/frameworkPackagesCatalog';
import type { KernelSnapshot } from '@/src/core/kernel';
import { cmsRoutes, parseAdminRoute } from '@/src/core/routes';
import { DEFAULT_DASHBOARD_THEME_ID } from '@/src/catalog/dashboardThemesCatalog';

function makeMinimalSnapshot(overrides?: Partial<KernelSnapshot>): KernelSnapshot {
  return {
    rootProjectId: 'proj-alpha',
    activeProjectContextId: 'proj-alpha',
    projects: [
      {
        id: 'proj-alpha',
        name: 'Alpha Site',
        slug: 'alpha-site',
      } as KernelSnapshot['projects'][number],
      {
        id: 'proj-beta',
        name: 'Beta Store',
        slug: 'beta-store',
      } as KernelSnapshot['projects'][number],
    ],
    projectData: {
      'proj-alpha': {
        activeThemeId: 'theme-alpha',
        installedThemes: ['theme-alpha'],
        activeDashboardThemeId: DEFAULT_DASHBOARD_THEME_ID,
        installedDashboardThemes: [DEFAULT_DASHBOARD_THEME_ID],
        installedPlugins: ['plugin-base', 'plugin-seo'],
        enabledPlugins: ['plugin-base'],
        themeLinkedPlugins: { 'theme-alpha': ['plugin-base'] },
        dashboardThemeLinkedPlugins: {},
      } as unknown as KernelSnapshot['projectData'][string],
      'proj-beta': {
        activeThemeId: 'theme-beta',
        installedThemes: ['theme-beta'],
        activeDashboardThemeId: 'dash-ops',
        installedDashboardThemes: [DEFAULT_DASHBOARD_THEME_ID, 'dash-ops'],
        installedPlugins: [],
        enabledPlugins: [],
        themeLinkedPlugins: {},
        dashboardThemeLinkedPlugins: {},
      } as unknown as KernelSnapshot['projectData'][string],
    },
    ...overrides,
  } as KernelSnapshot;
}

function makeFakeKernel(): CatalogPresentationKernelReader {
  const pluginBase = {
    id: 'plugin-base',
    category: 'SEO',
    tags: ['seo', 'core'],
    origin: 'builtin' as const,
    isCore: false,
    plugin: {
      manifest: {
        id: 'plugin-base',
        name: 'Base Engine',
        version: '1.2.0',
        apiVersion: '2.0',
        author: 'Valdevra',
        description: 'Foundational SEO engine plugin.',
        permissions: ['content:read'],
        npmDependencies: { zod: '^4.0.0' },
        responsive: {
          supportedViewports: ['mobile', 'tablet', 'desktop'],
          fluidLayout: true,
          minViewportPx: 320,
          touchFriendly: true,
        },
      },
    },
  };

  const pluginSeo = {
    id: 'plugin-seo',
    category: 'SEO',
    tags: ['seo', 'meta'],
    origin: 'builtin' as const,
    isCore: false,
    plugin: {
      manifest: {
        id: 'plugin-seo',
        name: 'SEO Studio',
        version: '2.1.0',
        apiVersion: '2.0',
        author: 'Valdevra',
        description: 'Full metadata, sitemap, and schema editor.',
        permissions: ['content:read', 'settings:write'],
        dependencies: { 'plugin-base': '^1.0.0' },
        conflicts: { 'plugin-legacy-seo': 'Replaces legacy SEO engine' },
      },
    },
  };

  const themeAlpha = {
    id: 'theme-alpha',
    category: 'Business',
    tags: ['corporate'],
    origin: 'builtin' as const,
    isCore: false,
    theme: {
      manifest: {
        id: 'theme-alpha',
        name: 'Alpha Corporate',
        version: '3.0.0',
        apiVersion: '2.0',
        author: 'Valdevra',
        description: 'Modern corporate storefront theme.',
        supports: {
          darkMode: true,
          menus: ['primary', 'footer'],
          widgetAreas: ['sidebar'],
        },
        responsive: {
          supportedViewports: ['mobile', 'tablet', 'desktop'],
          fluidLayout: true,
          minViewportPx: 360,
          containerQueries: true,
        },
      },
      tokens: {
        colors: {
          background: '#ffffff',
          surface: '#f8fafc',
          surfaceMuted: '#f1f5f9',
          text: '#0f172a',
          textMuted: '#64748b',
          border: '#e2e8f0',
          accent: '#0284c7',
          accentText: '#ffffff',
        },
        typography: {
          displayFont: 'Inter',
          bodyFont: 'Inter',
          monoFont: 'JetBrains Mono',
        },
        spacing: {
          containerMax: '1280px',
          sectionGap: '4rem',
        },
        radii: {
          card: '0.75rem',
          button: '0.5rem',
        },
      },
    },
  };

  const dashOps = {
    id: 'dash-ops',
    category: 'Operations',
    tags: ['ops', 'admin'],
    theme: {
      manifest: {
        id: 'dash-ops',
        name: 'Ops Control',
        version: '1.5.0',
        apiVersion: '2.0',
        author: 'Valdevra',
        description: 'High-density operations dashboard theme.',
        category: 'Operations',
        tags: ['ops'],
        navStyle: 'sidebar' as const,
        density: 'compact' as const,
        appearance: 'dark' as const,
        homePreset: 'developer' as const,
        headerStyle: 'minimal' as const,
        supports: {
          lightMode: true,
          darkMode: true,
          topNav: false,
          compactRail: true,
          widgetGrid: true,
        },
        responsive: {
          supportedViewports: ['mobile', 'tablet', 'desktop'],
          fluidLayout: true,
          minViewportPx: 320,
        },
        dependencies: [
          { pluginId: 'plugin-base', required: true, reason: 'Provides telemetry data' },
          { pluginId: 'plugin-seo', required: false, reason: 'Optional SEO panel' },
        ],
      },
      tokens: {
        colors: {
          background: '#0f172a',
          surface: '#1e293b',
          surfaceMuted: '#334155',
          text: '#f8fafc',
          textMuted: '#94a3b8',
          border: '#334155',
          accent: '#38bdf8',
          accentText: '#0f172a',
        },
        typography: {
          displayFont: 'Inter',
          bodyFont: 'Inter',
          monoFont: 'JetBrains Mono',
        },
        radii: {
          card: '0.5rem',
          control: '0.375rem',
        },
      },
      configDefaults: {},
      defaultWidgets: [{ id: 'w1' }, { id: 'w2' }, { id: 'w3' }],
      previewSwatches: ['#0f172a', '#38bdf8', '#f8fafc'] as const,
    },
  };

  const plugins = [pluginBase, pluginSeo];
  const themes = [themeAlpha];
  const dashThemes = [dashOps];

  return {
    getPluginCatalog: () => plugins as unknown as ReturnType<CatalogPresentationKernelReader['getPluginCatalog']>,
    getThemeCatalog: () => themes as unknown as ReturnType<CatalogPresentationKernelReader['getThemeCatalog']>,
    getDashboardThemeCatalog: () => dashThemes as unknown as ReturnType<CatalogPresentationKernelReader['getDashboardThemeCatalog']>,
    getCatalogPluginEntry: (id) =>
      plugins.find((p) => p.id === id) as unknown as ReturnType<CatalogPresentationKernelReader['getCatalogPluginEntry']>,
    getCatalogThemeEntry: (id) =>
      themes.find((t) => t.id === id) as unknown as ReturnType<CatalogPresentationKernelReader['getCatalogThemeEntry']>,
    getCatalogDashboardThemeEntry: (id) =>
      dashThemes.find((d) => d.id === id) as unknown as ReturnType<CatalogPresentationKernelReader['getCatalogDashboardThemeEntry']>,
    getDashboardThemeById: (id) =>
      dashThemes.find((d) => d.id === id)?.theme as unknown as ReturnType<CatalogPresentationKernelReader['getDashboardThemeById']>,
    getThemeById: (id) =>
      themes.find((t) => t.id === id)?.theme as unknown as ReturnType<CatalogPresentationKernelReader['getThemeById']>,
  };
}

describe('catalogPresentation', () => {
  it('appends optional projectId on catalog presentation route builders', () => {
    expect(
      cmsRoutes.catalogPlugin('plugin-seo', undefined, {
        from: 'catalog-plugins',
        projectId: 'proj-alpha',
      })
    ).toBe('/admin/catalog/plugins/plugin-seo?from=catalog-plugins&projectId=proj-alpha');
    expect(
      cmsRoutes.catalogTheme('theme-alpha', undefined, {
        from: 'catalog-themes',
        projectId: 'proj-beta',
      })
    ).toBe('/admin/catalog/themes/theme-alpha?from=catalog-themes&projectId=proj-beta');
    expect(
      cmsRoutes.catalogDashboardTheme('dash-ops', undefined, {
        from: 'catalog-dashboard-themes',
        projectId: 'proj-alpha',
      })
    ).toBe('/admin/catalog/dashboard-themes/dash-ops?from=catalog-dashboard-themes&projectId=proj-alpha');
  });

  it('tracks independent install status across projects', () => {
    const snapshot = makeMinimalSnapshot();
    const matrix = buildProjectInstallMatrix(snapshot, 'plugin', 'plugin-seo');
    expect(matrix).toHaveLength(2);
    expect(matrix[0]).toMatchObject({
      projectId: 'proj-alpha',
      installed: true,
      active: false,
      status: 'installed-disabled',
    });
    expect(matrix[1]).toMatchObject({
      projectId: 'proj-beta',
      installed: false,
      active: false,
      status: 'not-installed',
    });

    const themeMatrix = buildProjectInstallMatrix(snapshot, 'theme', 'theme-alpha');
    expect(themeMatrix[0]?.status).toBe('active');
    expect(themeMatrix[1]?.status).toBe('not-installed');
  });

  it('builds plugin presentation model with internal deps, npm deps, conflicts, dependents, and related plugins', () => {
    const kernel = makeFakeKernel();
    const snapshot = makeMinimalSnapshot();

    const seoModel = buildPluginPresentationModel(kernel, snapshot, 'plugin-seo', 'proj-alpha');
    expect(seoModel).not.toBeNull();
    expect(seoModel!.internalDependencies).toHaveLength(1);
    expect(seoModel!.internalDependencies[0]).toMatchObject({
      id: 'plugin-base',
      role: 'internal',
      statusInProject: 'active',
    });
    expect(seoModel!.conflicts).toEqual([
      { id: 'plugin-legacy-seo', name: 'plugin-legacy-seo', reason: 'Replaces legacy SEO engine' },
    ]);
    expect(seoModel!.relatedItems.map((r) => r.id)).toContain('plugin-base');
    expect(seoModel!.settingsHref).toBe('/admin/projects/proj-alpha/plugins/plugin-seo');

    const baseModel = buildPluginPresentationModel(kernel, snapshot, 'plugin-base', 'proj-beta');
    expect(baseModel).not.toBeNull();
    expect(baseModel!.packageDependencies[0]).toMatchObject({ id: 'zod', version: '^4.0.0' });
    expect(baseModel!.dependents.some((d) => d.id === 'plugin-seo' && d.relation === 'dependency-of')).toBe(true);
    expect(baseModel!.dependents.some((d) => d.id === 'dash-ops' && d.relation === 'required-by')).toBe(true);
    expect(baseModel!.settingsHref).toBeUndefined();
    expect(baseModel!.dimensions.some((d) => d.label === 'Min Viewport Width' && d.value === '320px+')).toBe(true);
  });

  it('builds website theme presentation model with layout dimensions, tokens, and responsive contract', () => {
    const kernel = makeFakeKernel();
    const snapshot = makeMinimalSnapshot();
    const model = buildThemePresentationModel(kernel, snapshot, 'theme-alpha', 'proj-alpha');

    expect(model).not.toBeNull();
    expect(model!.dimensions.some((d) => d.label === 'Container Max Width' && d.value === '1280px')).toBe(true);
    expect(model!.dimensions.some((d) => d.label === 'Container Queries' && d.value === 'Enabled')).toBe(true);
    expect(model!.colorTokens?.accent).toBe('#0284c7');
    expect(model!.targetProject?.status).toBe('active');
    expect(model!.previewHref).toContain('previewTheme=theme-alpha');
  });

  it('builds dashboard theme presentation model with real dependencies checked against target project', () => {
    const kernel = makeFakeKernel();
    const snapshot = makeMinimalSnapshot();
    const model = buildDashboardThemePresentationModel(kernel, snapshot, 'dash-ops', 'proj-beta');

    expect(model).not.toBeNull();
    expect(model!.targetProject?.status).toBe('active');
    expect(model!.internalDependencies).toHaveLength(2);
    expect(model!.internalDependencies[0]).toMatchObject({
      id: 'plugin-base',
      role: 'required',
      statusInProject: 'not-installed',
    });
    expect(model!.internalDependencies[1]).toMatchObject({
      id: 'plugin-seo',
      role: 'optional',
      statusInProject: 'not-installed',
    });
    expect(model!.defaultWidgetCount).toBe(3);
  });

  it('resolves default target project safely when preferred project is absent or missing', () => {
    const snapshot = makeMinimalSnapshot();
    expect(resolveDefaultTargetProjectId(snapshot, 'proj-beta')).toBe('proj-beta');
    expect(resolveDefaultTargetProjectId(snapshot, 'non-existent')).toBe('proj-alpha');
    expect(
      resolveDefaultTargetProjectId({ projects: [], rootProjectId: '', activeProjectContextId: null })
    ).toBeNull();
  });

  it('builds and parses presentation routes for master plugins, widgets, and framework packages', () => {
    const masterPath = cmsRoutes.catalogMasterPlugin('seo-suite', {
      from: 'catalog-master-plugins',
      projectId: 'proj-alpha',
    });
    expect(masterPath).toBe('/admin/catalog/master-plugins/seo-suite?from=catalog-master-plugins&projectId=proj-alpha');
    expect(parseAdminRoute('/admin/catalog/master-plugins/seo-suite')).toEqual({
      kind: 'catalog-master-plugin',
      masterId: 'seo-suite',
    });

    const dashWidgetPath = cmsRoutes.catalogWidget('dashboard', 'kpi-overview', {
      from: 'catalog-dashboard-widgets',
      projectId: 'proj-alpha',
    });
    expect(dashWidgetPath).toBe('/admin/catalog/dashboard-widgets/kpi-overview?from=catalog-dashboard-widgets&projectId=proj-alpha');
    expect(parseAdminRoute('/admin/catalog/dashboard-widgets/kpi-overview')).toEqual({
      kind: 'catalog-widget',
      surface: 'dashboard',
      widgetId: 'kpi-overview',
    });

    const siteWidgetPath = cmsRoutes.catalogWidget('website', 'hero-banner', {
      from: 'catalog-website-widgets',
    });
    expect(siteWidgetPath).toBe('/admin/catalog/website-widgets/hero-banner?from=catalog-website-widgets');
    expect(parseAdminRoute('/admin/catalog/website-widgets/hero-banner')).toEqual({
      kind: 'catalog-widget',
      surface: 'website',
      widgetId: 'hero-banner',
    });

    const pkgPath = cmsRoutes.catalogFrameworkPackage('valdevra-sdk', {
      from: 'catalog-framework-packages',
      projectId: 'proj-beta',
    });
    expect(pkgPath).toBe('/admin/catalog/framework-packages/valdevra-sdk?from=catalog-framework-packages&projectId=proj-beta');
    expect(parseAdminRoute('/admin/catalog/framework-packages/valdevra-sdk')).toEqual({
      kind: 'catalog-framework-package',
      packageId: 'valdevra-sdk',
    });
  });

  it('builds presentation models for master plugin suites, widgets, and framework packages', () => {
    const kernel = makeFakeKernel();
    const snapshot = makeMinimalSnapshot();

    const master = MASTER_PLUGIN_CATALOG[0]!;
    const masterModel = buildMasterPluginPresentationModel(kernel, snapshot, master.id, 'proj-alpha');
    expect(masterModel).not.toBeNull();
    expect(masterModel!.kind).toBe('master-plugin');
    expect(masterModel!.internalDependencies.length).toBeGreaterThan(0);

    const dashWidget = DASHBOARD_WIDGET_CATALOG[0]!;
    const dashWidgetModel = buildWidgetPresentationModel(snapshot, 'dashboard', dashWidget.id, 'proj-alpha');
    expect(dashWidgetModel).not.toBeNull();
    expect(dashWidgetModel!.kind).toBe('dashboard-widget');
    expect(dashWidgetModel!.dimensions.length).toBeGreaterThan(0);

    const siteWidget = WEBSITE_WIDGET_CATALOG[0]!;
    const siteWidgetModel = buildWidgetPresentationModel(snapshot, 'website', siteWidget.id, 'proj-alpha');
    expect(siteWidgetModel).not.toBeNull();
    expect(siteWidgetModel!.kind).toBe('website-widget');
    expect(siteWidgetModel!.targetSlots.length).toBeGreaterThan(0);

    const pkg = FRAMEWORK_PACKAGES_CATALOG[0]!;
    const pkgModel = buildFrameworkPackagePresentationModel(snapshot, pkg.id, 'proj-alpha');
    expect(pkgModel).not.toBeNull();
    expect(pkgModel!.kind).toBe('framework-package');
    expect(pkgModel!.dimensions.length).toBeGreaterThan(0);
  });
});
