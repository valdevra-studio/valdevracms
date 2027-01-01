import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mountMapGovernanceRoutes } from '@/src/server/mapGovernanceRoutes';
import { buildProjectMapManifest } from '@/src/core/valdevraMapSpec';
import type { KernelSnapshot } from '@/src/core/kernel';

type MockRole = 'none' | 'editor' | 'superadmin';

describe('Valdevra MAP v2.0.0 governance REST API routes', () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = express();
    mountMapGovernanceRoutes(app, {
      authService: {
        resolveRequestActor: (req: express.Request) => {
          const role = (req.headers['x-test-role'] ?? 'none') as MockRole;
          if (role === 'none') return null;
          if (role === 'editor') {
            return {
              id: 'u-editor',
              email: 'editor@example.com',
              name: 'Editor',
              role: 'editor',
              isSuperAdmin: false,
            };
          }
          return {
            id: 'u-admin',
            email: 'admin@example.com',
            name: 'Admin',
            role: 'superadmin',
            isSuperAdmin: true,
          };
        },
      } as unknown as Parameters<typeof mountMapGovernanceRoutes>[1]['authService'],
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  });

  it('requires studio authentication (401) and superadmin role (403) on all endpoints', async () => {
    const anonSpec = await fetch(`${baseUrl}/api/studio/map/spec`);
    expect(anonSpec.status).toBe(401);

    const anonSbom = await fetch(`${baseUrl}/api/studio/map/sbom`);
    expect(anonSbom.status).toBe(401);

    const anonValidate = await fetch(`${baseUrl}/api/studio/map/validate-manifest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ manifest: '{}' }),
    });
    expect(anonValidate.status).toBe(401);

    const editorSpec = await fetch(`${baseUrl}/api/studio/map/spec`, {
      headers: { 'x-test-role': 'editor' },
    });
    expect(editorSpec.status).toBe(403);
  });

  it('returns the canonical MAP v2.0.0 spec and live SBOM for superadmins', async () => {
    const specRes = await fetch(`${baseUrl}/api/studio/map/spec`, {
      headers: { 'x-test-role': 'superadmin' },
    });
    expect(specRes.status).toBe(200);
    const spec = (await specRes.json()) as {
      identity: { version: string; name: string };
      sections: unknown[];
      ownershipBoundaries: unknown[];
      studioSubsystems: unknown[];
      coreSubsystems: unknown[];
      adrs: unknown[];
      principles: unknown[];
    };
    expect(spec.identity.version).toBe('2.0.0');
    expect(spec.identity.name).toBe('Valdevra MAP Studio');
    expect(spec.sections).toHaveLength(34);
    expect(spec.ownershipBoundaries).toHaveLength(9);
    expect(spec.studioSubsystems).toHaveLength(12);
    expect(spec.coreSubsystems).toHaveLength(12);
    expect(spec.adrs).toHaveLength(8);
    expect(spec.principles).toHaveLength(18);

    const sbomRes = await fetch(`${baseUrl}/api/studio/map/sbom`, {
      headers: { 'x-test-role': 'superadmin' },
    });
    expect(sbomRes.status).toBe(200);
    const sbom = (await sbomRes.json()) as {
      format: string;
      totalComponents: number;
      missingLicenseCount: number;
      checksumCoveragePercent: number;
    };
    expect(sbom.format).toBe('Valdevra-MAP-SBOM/1.0');
    expect(sbom.totalComponents).toBeGreaterThanOrEqual(150);
    expect(sbom.missingLicenseCount).toBe(0);
    expect(sbom.checksumCoveragePercent).toBe(100);
  });

  it('validates manifests server-side and rejects missing or tampered payloads', async () => {
    const missingRes = await fetch(`${baseUrl}/api/studio/map/validate-manifest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-test-role': 'superadmin' },
      body: JSON.stringify({}),
    });
    expect(missingRes.status).toBe(400);

    const snap = {
      booted: true,
      safeMode: false,
      rootProjectId: 'p1',
      primaryRootDomain: 'example.com',
      corePluginCatalogIds: ['core-pro'],
      pluginCatalogIds: ['seo-pro'],
      themeCatalogIds: ['valdevra-core-theme'],
      dashboardThemeCatalogIds: ['dashboard-classic-cms'],
      quarantinedPluginIds: [],
      projectAuditLog: [],
      projects: [
        {
          id: 'p1',
          name: 'Alpha App',
          slug: 'alpha-app',
          isRootProject: true,
          status: 'active',
          domains: [{ id: 'd1', hostname: 'example.com', isPrimary: true, verified: true, sslStatus: 'active' }],
        },
      ],
      projectData: {
        p1: {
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
      },
    } as unknown as KernelSnapshot;

    const validManifest = buildProjectMapManifest(snap, 'p1')!;
    const okRes = await fetch(`${baseUrl}/api/studio/map/validate-manifest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-test-role': 'superadmin' },
      body: JSON.stringify({ manifest: validManifest, knownCorePluginIds: ['core-pro'] }),
    });
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { valid: boolean; digestStatus: string };
    expect(okJson.valid).toBe(true);
    expect(okJson.digestStatus).toBe('verified');

    const tamperedManifest = {
      ...validManifest,
      extensions: {
        ...validManifest.extensions,
        lockfile: [
          ...validManifest.extensions.lockfile,
          { id: 'core-pro', scope: 'project', enabled: true, configured: false, hasStorage: false },
        ],
      },
    };
    const badRes = await fetch(`${baseUrl}/api/studio/map/validate-manifest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-test-role': 'superadmin' },
      body: JSON.stringify({ manifest: tamperedManifest, knownCorePluginIds: ['core-pro'] }),
    });
    expect(badRes.status).toBe(200);
    const badJson = (await badRes.json()) as {
      valid: boolean;
      digestStatus: string;
      issues: { code: string }[];
    };
    expect(badJson.valid).toBe(false);
    expect(badJson.digestStatus).toBe('mismatch');
    expect(badJson.issues.some((i) => i.code === 'LOCKFILE_DIGEST_MISMATCH')).toBe(true);
    expect(badJson.issues.some((i) => i.code === 'CORE_LEAK_VIOLATION')).toBe(true);
  });
});
