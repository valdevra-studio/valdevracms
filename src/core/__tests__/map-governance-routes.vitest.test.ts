import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mountMapGovernanceRoutes } from '@/src/server/mapGovernanceRoutes';
import {
  parseCycloneDxSbomSummary,
  parseProvenanceSummary,
} from '@/src/server/mapSupplyChain';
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

    const anonSchema = await fetch(`${baseUrl}/api/studio/map/schemas/project-manifest`);
    expect(anonSchema.status).toBe(401);

    const anonSbom = await fetch(`${baseUrl}/api/studio/map/sbom`);
    expect(anonSbom.status).toBe(401);

    const anonSupplyChain = await fetch(`${baseUrl}/api/studio/map/supply-chain`);
    expect(anonSupplyChain.status).toBe(401);

    const anonDepGraph = await fetch(`${baseUrl}/api/studio/map/dependency-graph`);
    expect(anonDepGraph.status).toBe(401);

    const anonGovReport = await fetch(`${baseUrl}/api/studio/map/governance-report`);
    expect(anonGovReport.status).toBe(401);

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

    const editorSchema = await fetch(`${baseUrl}/api/studio/map/schemas/project-manifest`, {
      headers: { 'x-test-role': 'editor' },
    });
    expect(editorSchema.status).toBe(403);

    const editorSupplyChain = await fetch(`${baseUrl}/api/studio/map/supply-chain`, {
      headers: { 'x-test-role': 'editor' },
    });
    expect(editorSupplyChain.status).toBe(403);

    const editorDepGraph = await fetch(`${baseUrl}/api/studio/map/dependency-graph`, {
      headers: { 'x-test-role': 'editor' },
    });
    expect(editorDepGraph.status).toBe(403);

    const editorGovReport = await fetch(`${baseUrl}/api/studio/map/governance-report`, {
      headers: { 'x-test-role': 'editor' },
    });
    expect(editorGovReport.status).toBe(403);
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
      licenseCompatibility: { status: string; totalComponents: number };
    };
    expect(sbom.format).toBe('Valdevra-MAP-SBOM/1.0');
    expect(sbom.totalComponents).toBeGreaterThanOrEqual(150);
    expect(sbom.missingLicenseCount).toBe(0);
    expect(sbom.checksumCoveragePercent).toBe(100);
    expect(sbom.licenseCompatibility.totalComponents).toBe(sbom.totalComponents);

    const schemaRes = await fetch(`${baseUrl}/api/studio/map/schemas/project-manifest`, {
      headers: { 'x-test-role': 'superadmin' },
    });
    expect(schemaRes.status).toBe(200);
    const schemaJson = (await schemaRes.json()) as { $schema: string; $id: string };
    expect(schemaJson.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(schemaJson.$id).toBe('https://valdevra.dev/schemas/map-project-manifest-v2.json');

    const depGraphRes = await fetch(`${baseUrl}/api/studio/map/dependency-graph`, {
      headers: { 'x-test-role': 'superadmin' },
    });
    expect(depGraphRes.status).toBe(200);
    const depGraphJson = (await depGraphRes.json()) as {
      totalNodes: number;
      cycleCount: number;
      status: string;
    };
    expect(depGraphJson.totalNodes).toBeGreaterThanOrEqual(150);
    expect(depGraphJson.cycleCount).toBe(0);

    const govRes = await fetch(`${baseUrl}/api/studio/map/governance-report`, {
      headers: { 'x-test-role': 'superadmin' },
    });
    expect(govRes.status).toBe(200);
    const govJson = (await govRes.json()) as {
      specVersion: string;
      sbomSummary: { totalComponents: number };
      licenseCompatibility: { status: string };
      deprecations: { totalAliases: number; policies: unknown[] };
      dependencyGraph: { totalNodes: number; cycleCount: number };
      supplyChain: { sbom: { available: boolean } };
    };
    expect(govJson.specVersion).toBe('2.0.0');
    expect(govJson.sbomSummary.totalComponents).toBeGreaterThanOrEqual(150);
    expect(govJson.deprecations.policies.length).toBeGreaterThanOrEqual(3);
    expect(govJson.dependencyGraph.totalNodes).toBeGreaterThanOrEqual(150);
    expect(govJson.dependencyGraph.cycleCount).toBe(0);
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

    const pollutedRes = await fetch(`${baseUrl}/api/studio/map/validate-manifest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-test-role': 'superadmin' },
      body: '{"manifest":{"format":"Valdevra-MAP-Project/2.0","__proto__":{"polluted":true}}}',
    });
    expect(pollutedRes.status).toBe(400);
    const pollutedJson = (await pollutedRes.json()) as { code: string };
    expect(pollutedJson.code).toBe('UNSAFE_MANIFEST_KEY');
  });

  it('summarizes CycloneDX 1.5 SBOM and in-toto v1 provenance artifacts cleanly and handles absence', async () => {
    const validSha = 'a'.repeat(64);
    const sbomSummary = parseCycloneDxSbomSummary({
      bomFormat: 'CycloneDX',
      specVersion: '1.5',
      serialNumber: 'urn:uuid:00000000-0000-5000-a000-000000000001',
      metadata: { timestamp: '2027-01-01T00:00:00.000Z' },
      components: [
        {
          name: '@valdevra/core',
          hashes: [{ alg: 'SHA-256', content: validSha }],
          properties: [{ name: 'valdevra:workspace-group', value: 'framework' }],
        },
        {
          name: '@valdevra-cms/core',
          hashes: [],
          properties: [{ name: 'valdevra:workspace-group', value: 'cms' }],
        },
      ],
    });
    expect(sbomSummary.available).toBe(true);
    expect(sbomSummary.workspaceCount).toBe(2);
    expect(sbomSummary.workspaceHashedCount).toBe(1);
    expect(sbomSummary.digestByName['@valdevra/core']).toBe(validSha);
    expect(sbomSummary.digestByName['@valdevra-cms/core']).toBeUndefined();

    const provSummary = parseProvenanceSummary({
      _type: 'https://in-toto.io/Statement/v1',
      predicateType: 'https://valdevra.dev/provenance/v1',
      subject: [
        { name: '@valdevra/core@1.1.0', kind: 'workspace-package', digest: { sha256: validSha } },
        { name: 'dist/index.html', kind: 'app-entry', digest: { sha256: validSha } },
      ],
      predicate: {
        buildDefinition: {
          resolvedDependencies: [{ name: 'dist/sbom.cdx.json', digest: { sha256: validSha } }],
        },
        runDetails: {
          metadata: {
            generatedAt: '2027-01-01T00:00:00.000Z',
            sourceRevision: null,
            signingStatus: 'unsigned-local',
            sigstoreVerified: false,
          },
        },
      },
    });
    expect(provSummary.available).toBe(true);
    expect(provSummary.sbomLinked).toBe(true);
    expect(provSummary.workspaceHashedCount).toBe(1);
    expect(provSummary.distBundleCount).toBe(1);
    expect(provSummary.sigstoreVerified).toBe(false);

    expect(parseCycloneDxSbomSummary(null).available).toBe(false);
    expect(parseProvenanceSummary({ _type: 'invalid' }).available).toBe(false);

    // Test real Express route against an isolated temporary artifacts dir
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-map-supply-'));
    const tmpApp = express();
    mountMapGovernanceRoutes(tmpApp, {
      artifactsRootDir: tmpDir,
      authService: {
        resolveRequestActor: () => ({
          id: 'u-admin',
          email: 'admin@example.com',
          name: 'Admin',
          role: 'superadmin',
          isSuperAdmin: true,
        }),
      } as unknown as Parameters<typeof mountMapGovernanceRoutes>[1]['authService'],
    });
    const tmpServer = http.createServer(tmpApp);
    await new Promise<void>((resolve) => tmpServer.listen(0, '127.0.0.1', resolve));
    try {
      const addr = tmpServer.address() as AddressInfo;
      const absentRes = await fetch(`http://127.0.0.1:${addr.port}/api/studio/map/supply-chain`);
      expect(absentRes.status).toBe(200);
      const absentJson = (await absentRes.json()) as {
        sbom: { available: boolean };
        provenance: { available: boolean };
      };
      expect(absentJson.sbom.available).toBe(false);
      expect(absentJson.provenance.available).toBe(false);

      fs.mkdirSync(path.join(tmpDir, 'dist'), { recursive: true });
      fs.writeFileSync(
        path.join(tmpDir, 'dist', 'sbom.cdx.json'),
        JSON.stringify({
          bomFormat: 'CycloneDX',
          specVersion: '1.5',
          components: [
            {
              name: '@valdevra/types',
              hashes: [{ alg: 'SHA-256', content: validSha }],
              properties: [{ name: 'valdevra:workspace-group', value: 'framework' }],
            },
          ],
        })
      );
      const presentRes = await fetch(`http://127.0.0.1:${addr.port}/api/studio/map/supply-chain`);
      expect(presentRes.status).toBe(200);
      const presentJson = (await presentRes.json()) as {
        sbom: { available: boolean; workspaceHashedCount: number; digestByName: Record<string, string> };
      };
      expect(presentJson.sbom.available).toBe(true);
      expect(presentJson.sbom.workspaceHashedCount).toBe(1);
      expect(presentJson.sbom.digestByName['@valdevra/types']).toBe(validSha);

      // Symlinked artifact must be rejected by lstatSync guard
      const realSbomPath = path.join(tmpDir, 'dist', 'sbom.cdx.json');
      const targetSbomPath = path.join(tmpDir, 'outside-sbom.json');
      fs.renameSync(realSbomPath, targetSbomPath);
      fs.symlinkSync(targetSbomPath, realSbomPath);
      const symlinkRes = await fetch(`http://127.0.0.1:${addr.port}/api/studio/map/supply-chain`);
      expect(symlinkRes.status).toBe(200);
      const symlinkJson = (await symlinkRes.json()) as { sbom: { available: boolean } };
      expect(symlinkJson.sbom.available).toBe(false);
    } finally {
      await new Promise<void>((resolve, reject) => tmpServer.close((err) => (err ? reject(err) : resolve())));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
