import { describe, expect, it } from 'vitest';
import { getMasterPluginById } from '../../catalog/masterPluginsCatalog';
import { PLUGIN_CATALOG_DATABASE } from '../../catalog/pluginsCatalog';
import { THEME_CATALOG_DATABASE } from '../../catalog/themesCatalog';
import {
  expandMasterPluginIds,
  filterPluginsForThemeByTags,
  getRequiredMasterPluginIdsForTheme,
  getRequiredPluginIdsForTheme,
  getThemeDeclaredPluginIds,
  resolveThemeDependencyStatus,
} from '../../catalog/themeRecipes';
import { ValdevraKernel } from '../kernel';
import { createSeedState, MemoryDataAdapter } from '../storage/adapter';
import { activateThemeWithDependencies } from '../themeActivation';

function createBootedKernel() {
  const seed = createSeedState();
  seed.enabledPlugins = [];
  seed.themeLinkedPlugins = {};
  seed.activeThemeId = 'valdevra-minimal';
  const kernel = new ValdevraKernel({
    adapter: new MemoryDataAdapter(seed),
    disableBroadcast: true,
  });
  for (const entry of THEME_CATALOG_DATABASE) {
    kernel.registerCatalogTheme(entry);
    kernel.registerTheme(entry.theme);
  }
  for (const entry of PLUGIN_CATALOG_DATABASE) {
    kernel.registerCatalogPlugin(entry);
    kernel.registerPlugin(entry.plugin);
  }
  return kernel;
}

describe('activateThemeWithDependencies', () => {
  it('switches theme and automatically installs, activates, and links all required dependency plugins', async () => {
    const kernel = createBootedKernel();
    await kernel.boot();

    const requiredIds = getRequiredPluginIdsForTheme('valdevra-store-pro');
    expect(requiredIds.length).toBeGreaterThan(0);

    const res = await activateThemeWithDependencies(kernel, 'valdevra-store-pro');
    expect(res.switched).toBe(true);
    expect(res.failed).toEqual([]);

    const snap = kernel.getSnapshot();
    expect(snap.activeThemeId).toBe('valdevra-store-pro');

    const status = resolveThemeDependencyStatus(
      'valdevra-store-pro',
      snap.enabledPlugins,
      snap.themeLinkedPlugins?.['valdevra-store-pro'] ?? []
    );
    expect(status.missingRequiredIds).toEqual([]);
    expect(status.allRequiredSatisfied).toBe(true);
    for (const pid of requiredIds) {
      expect(snap.enabledPlugins).toContain(pid);
      expect(snap.themeLinkedPlugins?.['valdevra-store-pro'] ?? []).toContain(pid);
    }
  });

  it('auto-activates single required Master Plugin for valdevra-social-network', async () => {
    const kernel = createBootedKernel();
    await kernel.boot();

    expect(getRequiredMasterPluginIdsForTheme('valdevra-social-network')).toEqual([
      'valdevra-social-master',
    ]);

    const res = await activateThemeWithDependencies(kernel, 'valdevra-social-network');
    expect(res.switched).toBe(true);
    expect(res.failed).toEqual([]);
    expect(res.autoActivatedMasters).toContain('valdevra-social-master');

    const snap = kernel.getSnapshot();
    expect(snap.enabledPlugins).toContain('valdevra-social-master');
    expect(snap.themeLinkedPlugins?.['valdevra-social-network'] ?? []).toContain(
      'valdevra-social-master'
    );
  });

  it('auto-activates multiple required Master Plugins for valdevra-ai-software-engineering-theme', async () => {
    const kernel = createBootedKernel();
    await kernel.boot();

    const masters = getRequiredMasterPluginIdsForTheme('valdevra-ai-software-engineering-theme');
    expect(masters).toEqual([
      'valdevra-ai-software-engineering',
      'valdevra-ai-agent-development-platform',
    ]);

    const res = await activateThemeWithDependencies(
      kernel,
      'valdevra-ai-software-engineering-theme'
    );
    expect(res.switched).toBe(true);
    expect(res.failed).toEqual([]);
    expect(res.autoActivatedMasters).toEqual(
      expect.arrayContaining([
        'valdevra-ai-software-engineering',
        'valdevra-ai-agent-development-platform',
      ])
    );

    const snap = kernel.getSnapshot();
    const status = resolveThemeDependencyStatus(
      'valdevra-ai-software-engineering-theme',
      snap.enabledPlugins,
      snap.themeLinkedPlugins?.['valdevra-ai-software-engineering-theme'] ?? []
    );
    expect(status.missingMasterIds).toEqual([]);
    expect(status.missingRequiredIds).toEqual([]);
    expect(status.allRequiredSatisfied).toBe(true);
  });

  it('expands one or more MASTER_PLUGIN_CATALOG suites and standalone master IDs without duplicates', () => {
    const editorialSuite = getMasterPluginById('master-editorial-publishing');
    const seoSuite = getMasterPluginById('master-seo-growth');
    expect(editorialSuite).toBeDefined();
    expect(seoSuite).toBeDefined();

    const expanded = expandMasterPluginIds([
      'master-editorial-publishing',
      'master-seo-growth',
      'valdevra-social-master',
      'master-editorial-publishing',
    ]);
    expect(expanded.suiteIds).toEqual(['master-editorial-publishing', 'master-seo-growth']);
    expect(expanded.standaloneMasterIds).toEqual(['valdevra-social-master']);
    expect(new Set(expanded.pluginIds).size).toBe(expanded.pluginIds.length);
    expect(expanded.pluginIds).toContain('valdevra-reading-time');
    expect(expanded.pluginIds).toContain('valdevra-seo-pro');
    expect(expanded.pluginIds).toContain('valdevra-social-master');
  });

  it('activates every catalog theme cleanly with zero failed or unsatisfied required dependencies', async () => {
    for (const entry of THEME_CATALOG_DATABASE) {
      const kernel = createBootedKernel();
      await kernel.boot();

      const res = await activateThemeWithDependencies(kernel, entry.id);
      expect(res.switched).toBe(true);
      expect(res.failed).toEqual([]);

      const snap = kernel.getSnapshot();
      const status = resolveThemeDependencyStatus(
        entry.id,
        snap.enabledPlugins,
        snap.themeLinkedPlugins?.[entry.id] ?? []
      );
      expect(status.missingMasterIds).toEqual([]);
      expect(status.missingRequiredIds).toEqual([]);
      expect(status.allRequiredSatisfied).toBe(true);
    }
  });

  it('auto-activates required plugins and master plugins inside an isolated sub-project', async () => {
    const kernel = createBootedKernel();
    await kernel.boot();

    const created = await kernel.createProject({
      name: 'AI Studio Sandbox',
      slug: 'ai-studio-sandbox',
      blueprintId: 'saas-application',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const projectId = created.project.id;

    const res = await activateThemeWithDependencies(
      kernel,
      'valdevra-ai-software-engineering-theme',
      { projectId }
    );
    expect(res.switched).toBe(true);
    expect(res.failed).toEqual([]);
    expect(res.autoActivatedMasters).toEqual(
      expect.arrayContaining([
        'valdevra-ai-software-engineering',
        'valdevra-ai-agent-development-platform',
      ])
    );

    const snap = kernel.getSnapshot();
    const bucket = snap.projectData?.[projectId];
    expect(bucket?.activeThemeId).toBe('valdevra-ai-software-engineering-theme');
    expect(bucket?.enabledPlugins).toContain('valdevra-ai-software-engineering');
    expect(bucket?.enabledPlugins).toContain('valdevra-ai-agent-development-platform');
  });

  it('returns switched: false safely for an unknown theme id', async () => {
    const kernel = createBootedKernel();
    await kernel.boot();

    const res = await activateThemeWithDependencies(kernel, 'does-not-exist-theme');
    expect(res).toEqual({
      switched: false,
      autoActivated: [],
      autoActivatedMasters: [],
      alreadyActiveLinked: [],
      failed: [],
    });
  });

  it('keeps raw kernel.switchTheme pure without auto-activating dependency plugins', async () => {
    const kernel = createBootedKernel();
    await kernel.boot();

    const ok = await kernel.switchTheme('valdevra-store-pro');
    expect(ok).toBe(true);

    const snap = kernel.getSnapshot();
    const status = resolveThemeDependencyStatus(
      'valdevra-store-pro',
      snap.enabledPlugins,
      snap.themeLinkedPlugins?.['valdevra-store-pro'] ?? []
    );
    expect(status.missingRequiredIds.length).toBeGreaterThan(0);
  });
});

describe('theme-scoped declared plugins and tag filtering', () => {
  it('createSeedState only enables valdevra-core-pro and the default theme declared plugins', () => {
    const seed = createSeedState();
    const defaultThemeId = seed.activeThemeId;
    const declared = getThemeDeclaredPluginIds(defaultThemeId);
    const expectedEnabled = ['valdevra-core-pro', ...declared.requiredIds];

    expect(seed.enabledPlugins.sort()).toEqual(expectedEnabled.sort());
    expect(seed.installedPlugins.sort()).toEqual(expectedEnabled.sort());
    expect(seed.themeLinkedPlugins?.[defaultThemeId]?.sort()).toEqual(
      [...declared.requiredIds].sort()
    );
    expect(seed.enabledPlugins).not.toContain('valdevra-seo-pro');
    expect(seed.enabledPlugins).not.toContain('valdevra-analytics-widget');
    expect(seed.enabledPlugins).not.toContain('valdevra-social-master');
    expect(seed.enabledPlugins).not.toContain('valdevra-loading-page');
  });

  it('keeps projects strictly independent with only theme-declared and explicit plugins enabled', async () => {
    const kernel = createBootedKernel();
    await kernel.boot();

    const storeProject = await kernel.createProject({
      name: 'Store Only',
      slug: 'store-only',
      blueprintId: 'saas-application',
      themeId: 'valdevra-store-pro',
    });
    const cineProject = await kernel.createProject({
      name: 'Cine Plus Reading',
      slug: 'cine-plus-reading',
      blueprintId: 'saas-application',
      themeId: 'valdevra-cine-review',
      pluginIds: ['valdevra-reading-time'],
    });
    expect(storeProject.ok).toBe(true);
    expect(cineProject.ok).toBe(true);
    if (!storeProject.ok || !cineProject.ok) return;

    const snap = kernel.getSnapshot();
    const storeBucket = snap.projectData?.[storeProject.project.id];
    const cineBucket = snap.projectData?.[cineProject.project.id];

    const storeRequired = getThemeDeclaredPluginIds('valdevra-store-pro').requiredIds;
    const cineRequired = getThemeDeclaredPluginIds('valdevra-cine-review').requiredIds;

    expect(storeBucket?.enabledPlugins.sort()).toEqual(
      ['valdevra-core-pro', ...storeRequired].sort()
    );
    expect(storeBucket?.themeLinkedPlugins?.['valdevra-store-pro']?.sort()).toEqual(
      [...storeRequired].sort()
    );
    expect(storeBucket?.enabledPlugins).not.toContain('valdevra-reading-time');
    expect(storeBucket?.enabledPlugins).not.toContain('valdevra-social-master');

    expect(cineBucket?.enabledPlugins.sort()).toEqual(
      ['valdevra-core-pro', ...cineRequired, 'valdevra-reading-time'].sort()
    );
    expect(cineBucket?.themeLinkedPlugins?.['valdevra-cine-review']?.sort()).toEqual(
      [...cineRequired, 'valdevra-reading-time'].sort()
    );
    expect(cineBucket?.enabledPlugins).not.toContain('valdevra-seo-pro');
  });

  it('filters catalog plugins by theme tags, selected tag, scope, and search query', () => {
    const catalog = PLUGIN_CATALOG_DATABASE.map((entry) => ({
      id: entry.id,
      name: entry.plugin.manifest.name,
      description: entry.plugin.manifest.description,
      tags: entry.tags,
      category: entry.category,
      isCore: entry.isCore,
    }));

    const declared = getThemeDeclaredPluginIds('valdevra-cine-review');
    const themeTagged = filterPluginsForThemeByTags(catalog, {
      themeId: 'valdevra-cine-review',
      linkedIds: [...declared.requiredIds, 'valdevra-reading-time'],
      enabledIds: ['valdevra-core-pro', ...declared.requiredIds, 'valdevra-reading-time'],
      scope: 'theme-tags',
    });

    expect(themeTagged.themeTags.length).toBeGreaterThan(0);
    expect(themeTagged.items.length).toBeGreaterThan(0);
    expect(themeTagged.items[0]?.role).toBe('required');
    expect(themeTagged.items.every((m) => !m.entry.isCore)).toBe(true);

    const seoScoped = filterPluginsForThemeByTags(catalog, {
      themeId: 'valdevra-cine-review',
      linkedIds: [...declared.requiredIds],
      enabledIds: ['valdevra-core-pro', ...declared.requiredIds],
      scope: 'all',
      selectedTag: 'seo',
    });
    expect(seoScoped.items.some((m) => m.entry.id === 'valdevra-seo-pro')).toBe(true);

    const declaredOnly = filterPluginsForThemeByTags(catalog, {
      themeId: 'valdevra-cine-review',
      linkedIds: [...declared.requiredIds, 'valdevra-reading-time'],
      enabledIds: ['valdevra-core-pro', ...declared.requiredIds, 'valdevra-reading-time'],
      scope: 'declared',
    });
    expect(declaredOnly.items.every((m) => m.isDeclared)).toBe(true);

    const linkedOnly = filterPluginsForThemeByTags(catalog, {
      themeId: 'valdevra-cine-review',
      linkedIds: [...declared.requiredIds, 'valdevra-newsletter-cta'],
      enabledIds: ['valdevra-core-pro', ...declared.requiredIds, 'valdevra-newsletter-cta'],
      scope: 'linked',
    });
    expect(
      linkedOnly.items.some(
        (m) => m.entry.id === 'valdevra-newsletter-cta' && m.role === 'manual' && m.isLinked
      )
    ).toBe(true);
  });

  it('links manually activated plugins to the active theme and cleans up background project links on deactivate', async () => {
    const kernel = createBootedKernel();
    await kernel.boot();

    const activated = await kernel.activatePlugin('valdevra-reading-time', {
      linkToActiveTheme: true,
    });
    expect(activated).toBe(true);
    expect(kernel.getSnapshot().themeLinkedPlugins?.['valdevra-minimal'] ?? []).toContain(
      'valdevra-reading-time'
    );

    const created = await kernel.createProject({
      name: 'Background Project',
      slug: 'bg-project',
      blueprintId: 'saas-application',
      themeId: 'valdevra-cine-review',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const projectId = created.project.id;

    // Activate in background project with explicit linkToActiveTheme
    const bgAct = await kernel.activatePluginInProject(projectId, 'valdevra-seo-pro', {
      linkToActiveTheme: true,
    });
    expect(bgAct).toBe(true);
    expect(
      kernel.getSnapshot().projectData?.[projectId]?.themeLinkedPlugins?.['valdevra-cine-review'] ?? []
    ).toContain('valdevra-seo-pro');
    // Global state must remain unaffected
    expect(kernel.getSnapshot().enabledPlugins).not.toContain('valdevra-seo-pro');

    // Deactivate in background project must remove theme link as well
    const bgDeact = await kernel.deactivatePluginInProject(projectId, 'valdevra-seo-pro');
    expect(bgDeact).toBe(true);
    expect(
      kernel.getSnapshot().projectData?.[projectId]?.themeLinkedPlugins?.['valdevra-cine-review'] ?? []
    ).not.toContain('valdevra-seo-pro');
  });

  it('pauses unused plugins on theme switch while restoring saved manual plugins and settings when switching back', async () => {
    const kernel = createBootedKernel();
    await kernel.boot();

    // Activate CineReview Pro + manually link & configure an undeclared plugin + enable a dashboard plugin
    await activateThemeWithDependencies(kernel, 'valdevra-cine-review');
    expect(
      await kernel.activatePlugin('valdevra-redirect-manager', { linkToActiveTheme: true })
    ).toBe(true);
    await kernel.updatePluginSettings('valdevra-redirect-manager', { enableRedirects: false });
    expect(await kernel.activatePlugin('valdevra-dash-snapshot-studio')).toBe(true);

    // Switch to Store Pro: unused CineReview-only manual plugin pauses, dashboard plugin stays active
    await activateThemeWithDependencies(kernel, 'valdevra-store-pro');
    let snap = kernel.getSnapshot();
    expect(snap.activeThemeId).toBe('valdevra-store-pro');
    expect(snap.enabledPlugins).toContain('valdevra-commerce-pro');
    expect(snap.enabledPlugins).not.toContain('valdevra-redirect-manager');
    expect(snap.enabledPlugins).toContain('valdevra-dash-snapshot-studio');
    // Previous theme's saved link & settings remain preserved
    expect(snap.themeLinkedPlugins?.['valdevra-cine-review'] ?? []).toContain(
      'valdevra-redirect-manager'
    );

    // Switch back to CineReview Pro: Store-only plugin pauses, saved manual plugin + settings restore!
    await activateThemeWithDependencies(kernel, 'valdevra-cine-review');
    snap = kernel.getSnapshot();
    expect(snap.activeThemeId).toBe('valdevra-cine-review');
    expect(snap.enabledPlugins).not.toContain('valdevra-commerce-pro');
    expect(snap.enabledPlugins).toContain('valdevra-redirect-manager');
    expect(snap.enabledPlugins).toContain('valdevra-dash-snapshot-studio');
    expect(kernel.getPluginSettingsValues('valdevra-redirect-manager').enableRedirects).toBe(false);
  });
});

