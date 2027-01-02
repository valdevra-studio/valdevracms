import { describe, expect, it } from 'vitest';
import {
  VALDEVRA_MAP_ADRS,
  VALDEVRA_MAP_CORE_SUBSYSTEMS,
  VALDEVRA_MAP_IDENTITY,
  VALDEVRA_MAP_OWNERSHIP_BOUNDARIES,
  VALDEVRA_MAP_PRINCIPLES,
  VALDEVRA_MAP_SECTIONS,
  VALDEVRA_MAP_STUDIO_SUBSYSTEMS,
  analyzePackageDependencyGraph,
  buildDeprecationMigrationReport,
  buildMapCompatibilityReport,
  buildMapSbomReport,
  buildProjectMapManifest,
  buildProjectMapManifestJsonSchema,
  diffProjectMapManifests,
  evaluateLicenseCompatibility,
  evaluateMapFitnessChecks,
  hasUnsafePrototypeKey,
  validateAllProjectManifests,
  validateProjectMapManifest,
} from '../valdevraMapSpec';
import { cmsRoutes, parseAdminRoute } from '../routes';
import { isProtectedCoreAdminRoute } from '../pluginGuard';
import type { KernelSnapshot } from '../kernel';

function createMinimalSnapshot(overrides?: Partial<KernelSnapshot>): KernelSnapshot {
  return {
    booted: true,
    safeMode: false,
    rootProjectId: 'project-root',
    primaryRootDomain: 'example.com',
    corePluginCatalogIds: ['core-pro'],
    pluginCatalogIds: ['seo-pro', 'media-pro'],
    themeCatalogIds: ['valdevra-core-theme'],
    dashboardThemeCatalogIds: ['dashboard-classic-cms'],
    quarantinedPluginIds: [],
    projectAuditLog: [],
    projects: [
      {
        id: 'project-root',
        name: 'Root Site',
        slug: 'root-site',
        isRootProject: true,
        status: 'active',
        domains: [{ id: 'd1', hostname: 'example.com', isPrimary: true, verified: true, sslStatus: 'active' }],
      },
    ],
    projectData: {
      'project-root': {
        enabledPlugins: ['seo-pro'],
      },
    },
    ...overrides,
  } as unknown as KernelSnapshot;
}

describe('Valdevra MAP v2.0.0 architecture spec & governance', () => {
  it('defines the complete v2.0.0 identity, 34 sections, 9 boundaries, 12+12 subsystems, 8 ADRs, and 18 principles', () => {
    expect(VALDEVRA_MAP_IDENTITY.name).toBe('Valdevra MAP Studio');
    expect(VALDEVRA_MAP_IDENTITY.version).toBe('2.0.0');
    expect(VALDEVRA_MAP_SECTIONS).toHaveLength(34);
    expect(VALDEVRA_MAP_SECTIONS.map((s) => s.number)).toEqual(
      Array.from({ length: 34 }, (_, i) => i + 1)
    );
    expect(VALDEVRA_MAP_OWNERSHIP_BOUNDARIES).toHaveLength(9);
    expect(VALDEVRA_MAP_STUDIO_SUBSYSTEMS).toHaveLength(12);
    expect(VALDEVRA_MAP_CORE_SUBSYSTEMS).toHaveLength(12);
    expect(VALDEVRA_MAP_ADRS).toHaveLength(8);
    expect(VALDEVRA_MAP_PRINCIPLES).toHaveLength(18);
  });

  it('builds a real SBOM and license report from the framework package catalog', () => {
    const sbom = buildMapSbomReport();
    expect(sbom.format).toBe('Valdevra-MAP-SBOM/1.0');
    expect(sbom.totalComponents).toBeGreaterThanOrEqual(150);
    expect(sbom.licensedComponents).toBe(sbom.totalComponents);
    expect(sbom.missingLicenseCount).toBe(0);
    expect(sbom.checksumCoveragePercent).toBe(100);
    expect(sbom.licenseBreakdown.length).toBeGreaterThan(0);
  });

  it('builds a live compatibility and certification matrix across all 6 layers', () => {
    const compat = buildMapCompatibilityReport(createMinimalSnapshot());
    expect(compat.layers).toHaveLength(6);
    expect(compat.totalQuarantined).toBe(0);
    expect(compat.totalCertified).toBe(compat.totalArtifacts);
    expect(compat.sdkMatrix.length).toBeGreaterThan(0);
  });

  it('registers and protects the /admin/architecture route', () => {
    expect(cmsRoutes.architecture()).toBe('/admin/architecture');
    expect(parseAdminRoute('/admin/architecture')).toEqual({ kind: 'architecture' });
    expect(isProtectedCoreAdminRoute('/admin/architecture')).toBe(true);
  });

  it('passes all 12 live fitness checks for a clean isolated snapshot', () => {
    const report = evaluateMapFitnessChecks(createMinimalSnapshot());
    expect(report.specVersion).toBe('2.0.0');
    expect(report.totalChecks).toBe(12);
    expect(report.failed).toBe(0);
    expect(report.warnings).toBe(0);
    expect(report.scorePercent).toBe(100);
  });

  it('detects core leakage into project buckets and catalog collisions', () => {
    const report = evaluateMapFitnessChecks(
      createMinimalSnapshot({
        corePluginCatalogIds: ['core-pro'],
        pluginCatalogIds: ['core-pro', 'seo-pro'],
        projectData: {
          'project-root': {
            enabledPlugins: ['core-pro', 'seo-pro'],
          },
        } as unknown as KernelSnapshot['projectData'],
      })
    );
    expect(report.failed).toBe(2);
    expect(report.checks.find((c) => c.id === 'core-catalog-separation')?.status).toBe('fail');
    expect(report.checks.find((c) => c.id === 'project-core-isolation')?.status).toBe('fail');
  });

  it('generates a deterministic isolated project manifest and detects core leaks', () => {
    const cleanSnap = createMinimalSnapshot({
      projectData: {
        'project-root': {
          activeThemeId: 'valdevra-core-theme',
          installedThemes: ['valdevra-core-theme'],
          activeDashboardThemeId: 'dashboard-classic-cms',
          installedPlugins: ['seo-pro', 'media-pro'],
          enabledPlugins: ['seo-pro'],
          pluginSettings: { 'seo-pro': {} },
          pluginStorage: {},
          entries: [{ id: 'e1' }],
          media: [],
          menus: [],
        },
      } as unknown as KernelSnapshot['projectData'],
    });

    const m1 = buildProjectMapManifest(cleanSnap, 'project-root');
    const m2 = buildProjectMapManifest(cleanSnap, 'project-root');
    expect(m1).not.toBeNull();
    expect(m1?.format).toBe('Valdevra-MAP-Project/2.0');
    expect(m1?.extensions.lockfileDigest).toBe(m2?.extensions.lockfileDigest);
    expect(m1?.isolation.boundaryStatus).toBe('isolated');
    expect(m1?.counts.entries).toBe(1);
    expect(m1?.extensions.installedCount).toBe(2);
    expect(m1?.extensions.enabledCount).toBe(1);

    const leakedSnap = createMinimalSnapshot({
      corePluginCatalogIds: ['core-pro'],
      projectData: {
        'project-root': {
          installedPlugins: ['core-pro'],
          enabledPlugins: ['core-pro'],
        },
      } as unknown as KernelSnapshot['projectData'],
    });
    const leaked = buildProjectMapManifest(leakedSnap, 'project-root');
    expect(leaked?.isolation.boundaryStatus).toBe('violation');
    expect(leaked?.isolation.leakedCorePluginIds).toEqual(['core-pro']);
  });

  it('validates clean project manifests and catches contract/isolation errors', () => {
    const validSnap = createMinimalSnapshot({
      projectData: {
        'project-root': {
          activeThemeId: 'valdevra-core-theme',
          installedThemes: ['valdevra-core-theme'],
          activeDashboardThemeId: 'dashboard-classic-cms',
          installedPlugins: ['seo-pro'],
          enabledPlugins: ['seo-pro'],
          pluginSettings: {},
          pluginStorage: {},
          entries: [],
          media: [],
          menus: [],
        },
      } as unknown as KernelSnapshot['projectData'],
    });
    const generated = buildProjectMapManifest(validSnap, 'project-root')!;
    const okResult = validateProjectMapManifest(JSON.stringify(generated), ['core-pro']);
    expect(okResult.valid).toBe(true);
    expect(okResult.errorCount).toBe(0);
    expect(okResult.warningCount).toBe(0);
    expect(okResult.digestStatus).toBe('verified');
    expect(okResult.expectedDigest).toBe(generated.extensions.lockfileDigest);

    const badJson = validateProjectMapManifest('{not-json');
    expect(badJson.valid).toBe(false);
    expect(badJson.issues[0]?.code).toBe('JSON_PARSE_ERROR');

    const badContract = validateProjectMapManifest(
      {
        format: 'Legacy/1.0',
        specVersion: '1.0.0',
        project: { id: '', slug: 'BAD SLUG', name: '' },
        composition: { activeThemeId: null },
        extensions: {
          lockfileDigest: 'invalid',
          lockfile: [
            { id: 'core-pro', scope: 'global' },
            { id: 'core-pro', scope: 'project' },
          ],
        },
        isolation: { boundaryStatus: 'violation', coreLeakCount: 1 },
      },
      ['core-pro']
    );
    expect(badContract.valid).toBe(false);
    expect(badContract.issues.some((i) => i.code === 'CORE_LEAK_VIOLATION')).toBe(true);
    expect(badContract.issues.some((i) => i.code === 'DUPLICATE_LOCKFILE_ENTRY')).toBe(true);
    expect(badContract.issues.some((i) => i.code === 'INVALID_EXTENSION_SCOPE')).toBe(true);
    expect(badContract.issues.some((i) => i.code === 'ISOLATION_VIOLATION')).toBe(true);
  });

  it('detects tampered lockfile digests, count drift, and duplicate domains', () => {
    const snap = createMinimalSnapshot({
      projectData: {
        'project-root': {
          activeThemeId: 'valdevra-core-theme',
          installedThemes: ['valdevra-core-theme'],
          activeDashboardThemeId: 'dashboard-classic-cms',
          installedPlugins: ['seo-pro'],
          enabledPlugins: ['seo-pro'],
          pluginSettings: {},
          pluginStorage: {},
          entries: [],
          media: [],
          menus: [],
        },
      } as unknown as KernelSnapshot['projectData'],
    });
    const manifest = buildProjectMapManifest(snap, 'project-root')!;
    const tampered = {
      ...manifest,
      project: {
        ...manifest.project,
        domains: [
          { hostname: 'example.com', isPrimary: true, verified: true },
          { hostname: 'EXAMPLE.COM', isPrimary: false, verified: false },
        ],
      },
      extensions: {
        ...manifest.extensions,
        installedCount: 99,
        enabledCount: 0,
        lockfile: [
          ...manifest.extensions.lockfile,
          { id: 'media-pro', scope: 'project' as const, enabled: false, configured: false, hasStorage: false },
        ],
      },
    };
    const res = validateProjectMapManifest(tampered as unknown as Record<string, unknown>, ['core-pro']);
    expect(res.valid).toBe(false);
    expect(res.digestStatus).toBe('mismatch');
    expect(res.issues.some((i) => i.code === 'LOCKFILE_DIGEST_MISMATCH')).toBe(true);
    expect(res.issues.some((i) => i.code === 'INSTALLED_COUNT_MISMATCH')).toBe(true);
    expect(res.issues.some((i) => i.code === 'ENABLED_COUNT_MISMATCH')).toBe(true);
    expect(res.issues.some((i) => i.code === 'DUPLICATE_DOMAIN_BINDING')).toBe(true);
  });

  it('audits the entire project fleet in one pass via validateAllProjectManifests', () => {
    const snap = createMinimalSnapshot({
      projects: [
        {
          id: 'project-root',
          name: 'Root Site',
          slug: 'root-site',
          isRootProject: true,
          status: 'active',
          domains: [{ id: 'd1', hostname: 'example.com', isPrimary: true, verified: true, sslStatus: 'active' }],
        },
        {
          id: 'project-shop',
          name: 'Shop App',
          slug: 'shop-app',
          isRootProject: false,
          status: 'active',
          domains: [{ id: 'd2', hostname: 'shop.example.com', isPrimary: true, verified: true, sslStatus: 'active' }],
        },
      ] as unknown as KernelSnapshot['projects'],
      projectData: {
        'project-root': {
          activeThemeId: 'valdevra-core-theme',
          installedThemes: ['valdevra-core-theme'],
          activeDashboardThemeId: 'dashboard-classic-cms',
          installedPlugins: ['seo-pro'],
          enabledPlugins: ['seo-pro'],
          pluginSettings: {},
          pluginStorage: {},
          entries: [],
          media: [],
          menus: [],
        },
        'project-shop': {
          activeThemeId: 'valdevra-core-theme',
          installedThemes: ['valdevra-core-theme'],
          activeDashboardThemeId: 'dashboard-classic-cms',
          installedPlugins: ['core-pro'],
          enabledPlugins: ['core-pro'],
          pluginSettings: {},
          pluginStorage: {},
          entries: [],
          media: [],
          menus: [],
        },
      } as unknown as KernelSnapshot['projectData'],
    });
    const audit = validateAllProjectManifests(snap);
    expect(audit.totalProjects).toBe(2);
    expect(audit.validProjects).toBe(1);
    expect(audit.invalidProjects).toBe(1);
    expect(audit.isolatedProjects).toBe(1);
    expect(audit.verifiedDigests).toBe(2);
  });

  it('produces a Draft 2020-12 JSON Schema contract matching ProjectMapManifest', () => {
    const schema = buildProjectMapManifestJsonSchema();
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(schema.$id).toBe('https://valdevra.dev/schemas/map-project-manifest-v2.json');
    expect(schema.type).toBe('object');
    expect(schema.required).toEqual([
      'format',
      'specVersion',
      'project',
      'composition',
      'extensions',
      'isolation',
    ]);
    const props = schema.properties as Record<string, Record<string, unknown>>;
    expect(props.format.const).toBe('Valdevra-MAP-Project/2.0');
  });

  it('classifies licenses and flags strong-copyleft, weak-copyleft, and unspecified conflicts', () => {
    const realSbom = buildMapSbomReport();
    const realCompat = evaluateLicenseCompatibility(realSbom);
    expect(realCompat.totalComponents).toBe(realSbom.totalComponents);
    expect(['compatible', 'review-required', 'conflict']).toContain(realCompat.status);
    expect(realCompat.classificationCounts.permissive).toBeGreaterThan(0);

    const syntheticConflict = evaluateLicenseCompatibility({
      ...realSbom,
      totalComponents: 3,
      components: [
        { ...realSbom.components[0], name: 'pkg-a', canonicalName: 'pkg-a', license: 'MIT' },
        { ...realSbom.components[0], name: 'pkg-b', canonicalName: 'pkg-b', license: 'GPL-3.0-only' },
        { ...realSbom.components[0], name: 'pkg-c', canonicalName: 'pkg-c', license: 'UNSPECIFIED' },
      ],
    });
    expect(syntheticConflict.status).toBe('conflict');
    expect(syntheticConflict.classificationCounts.permissive).toBe(1);
    expect(syntheticConflict.classificationCounts['strong-copyleft']).toBe(1);
    expect(syntheticConflict.classificationCounts.unspecified).toBe(1);
    expect(syntheticConflict.findings.filter((f) => f.severity === 'conflict')).toHaveLength(2);

    const syntheticReview = evaluateLicenseCompatibility({
      ...realSbom,
      totalComponents: 2,
      components: [
        { ...realSbom.components[0], name: 'pkg-a', canonicalName: 'pkg-a', license: 'Apache-2.0' },
        { ...realSbom.components[0], name: 'pkg-b', canonicalName: 'pkg-b', license: 'MPL-2.0' },
      ],
    });
    expect(syntheticReview.status).toBe('review-required');
    expect(syntheticReview.classificationCounts['weak-copyleft']).toBe(1);
  });

  it('surfaces formal deprecation rules and real compatibility-alias entries', () => {
    const report = buildDeprecationMigrationReport();
    expect(report.specVersion).toBe('2.0.0');
    expect(report.policies.length).toBeGreaterThanOrEqual(3);
    expect(report.totalAliases).toBe(report.entries.length);
    for (const entry of report.entries) {
      expect(entry.status).toBe('compatibility-alias');
      expect(entry.canonicalName.length).toBeGreaterThan(0);
    }
  });

  it('rejects prototype-pollution keys in both JSON string and object manifests', () => {
    expect(hasUnsafePrototypeKey(JSON.parse('{"project":{"__proto__":{"polluted":true}}}'))).toBe(true);
    expect(hasUnsafePrototypeKey({ constructor: {} })).toBe(true);
    expect(hasUnsafePrototypeKey({ format: 'Valdevra-MAP-Project/2.0' })).toBe(false);

    const jsonRes = validateProjectMapManifest('{"format":"Valdevra-MAP-Project/2.0","__proto__":{"admin":true}}');
    expect(jsonRes.valid).toBe(false);
    expect(jsonRes.issues[0]?.code).toBe('UNSAFE_KEY');

    const objRes = validateProjectMapManifest({
      format: 'Valdevra-MAP-Project/2.0',
      extensions: { prototype: {} },
    });
    expect(objRes.valid).toBe(false);
    expect(objRes.issues[0]?.code).toBe('UNSAFE_KEY');
  });

  it('analyzes the package dependency graph and detects cycles and unresolved refs', () => {
    const realGraph = analyzePackageDependencyGraph();
    expect(realGraph.totalNodes).toBeGreaterThanOrEqual(150);
    expect(realGraph.totalEdges).toBeGreaterThan(0);
    expect(realGraph.cycleCount).toBe(0);
    expect(realGraph.topHotspots.length).toBeGreaterThan(0);

    const cyclicGraph = analyzePackageDependencyGraph([
      { npmName: '@test/a', requiredDeps: ['@test/b'] },
      { npmName: '@test/b', requiredDeps: ['@test/a'] },
    ]);
    expect(cyclicGraph.status).toBe('cycle-detected');
    expect(cyclicGraph.cycleCount).toBeGreaterThanOrEqual(1);

    const missingGraph = analyzePackageDependencyGraph([
      { npmName: '@test/a', requiredDeps: ['@test/nonexistent'] },
    ]);
    expect(missingGraph.status).toBe('warning');
    expect(missingGraph.unresolvedCount).toBe(1);
    expect(missingGraph.unresolvedRefs[0]?.missingDep).toBe('@test/nonexistent');
  });

  it('computes structured drift between baseline and candidate project manifests', () => {
    const snap = createMinimalSnapshot({
      projectData: {
        'project-root': {
          activeThemeId: 'valdevra-core-theme',
          installedThemes: ['valdevra-core-theme'],
          activeDashboardThemeId: 'dashboard-classic-cms',
          installedPlugins: ['seo-pro', 'media-pro'],
          enabledPlugins: ['seo-pro'],
          pluginSettings: {},
          pluginStorage: {},
          entries: [],
          media: [],
          menus: [],
        },
      } as unknown as KernelSnapshot['projectData'],
    });
    const base = buildProjectMapManifest(snap, 'project-root')!;
    const cleanDiff = diffProjectMapManifests(base, base);
    expect(cleanDiff.hasDrift).toBe(false);
    expect(cleanDiff.entries).toHaveLength(0);

    const drifted = {
      ...base,
      composition: { ...base.composition, activeThemeId: 'alt-theme' },
      extensions: {
        ...base.extensions,
        lockfileDigest: 'fnv1a-deadbeef',
        lockfile: [
          { id: 'seo-pro', scope: 'project' as const, enabled: false, configured: false, hasStorage: false },
          { id: 'forms-pro', scope: 'project' as const, enabled: true, configured: false, hasStorage: false },
        ],
      },
      isolation: { ...base.isolation, boundaryStatus: 'violation' as const },
    };
    const diff = diffProjectMapManifests(base, drifted);
    expect(diff.hasDrift).toBe(true);
    expect(diff.digestChanged).toBe(true);
    expect(diff.addedExtensions).toEqual(['forms-pro']);
    expect(diff.removedExtensions).toEqual(['media-pro']);
    expect(diff.changedExtensions).toEqual(['seo-pro']);
    expect(diff.entries.some((e) => e.field === 'composition.activeThemeId')).toBe(true);
    expect(diff.entries.some((e) => e.field === 'isolation.boundaryStatus')).toBe(true);
  });
});


