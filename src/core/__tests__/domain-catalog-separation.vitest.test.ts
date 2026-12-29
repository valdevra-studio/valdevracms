import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStudioAuthService } from '../../server/studioAuth.ts';
import { mountStudioProjectRoutes } from '../../server/projectRoutes.ts';
import { mountProjectSourceRoutes } from '../../server/projectSourceRoutes.ts';
import { mountCatalogDomainRoutes } from '../../server/catalogDomainRoutes.ts';

describe('Studio / Project Catalog / Isolated Project domain separation', () => {
  let tmpRoot = '';
  let baseUrl = '';
  let server: ReturnType<express.Express['listen']>;
  let adminToken = '';
  let memberToken = '';
  let projectAId = '';
  let projectBId = '';

  beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-domain-sep-'));
    const app = express();
    const authService = createStudioAuthService({
      persistencePath: path.join(tmpRoot, 'auth.json'),
    });
    authService.mountRoutes(app);

    const studioRoutes = mountStudioProjectRoutes(app, {
      authService,
      persistencePath: path.join(tmpRoot, 'studio-projects.json'),
    });

    const projectSourceRoutes = mountProjectSourceRoutes(app, {
      dataDir: path.join(tmpRoot, 'project-source'),
      authService,
      projectExists: (id) => studioRoutes.getProjects().some((p) => p.id === id),
      authorizeProjectPermission: studioRoutes.authorizeProjectPermission,
    });

    mountCatalogDomainRoutes(app, {
      authService,
      projectExists: (id) => studioRoutes.getProjects().some((p) => p.id === id),
      authorizeProjectPermission: studioRoutes.authorizeProjectPermission,
      storageBridge: projectSourceRoutes.storageBridge,
    });

    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'API route not found' });
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    // Claim superadmin account
    const setupRes = await fetch(`${baseUrl}/api/studio/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'StrongPassword!123' }),
    });
    const setupData = (await setupRes.json()) as { token?: string };
    expect(setupRes.ok && Boolean(setupData.token)).toBe(true);
    adminToken = setupData.token!;

    // Create two isolated projects
    const pARes = await fetch(`${baseUrl}/api/studio/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ name: 'Alpha Site', slug: 'alpha-site', blueprintId: 'corporate-site', themeId: 'default' }),
    });
    expect(pARes.status).toBe(201);
    projectAId = ((await pARes.json()) as { project: { id: string } }).project.id;

    const pBRes = await fetch(`${baseUrl}/api/studio/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ name: 'Beta Site', slug: 'beta-site', blueprintId: 'corporate-site', themeId: 'default' }),
    });
    expect(pBRes.status).toBe(201);
    projectBId = ((await pBRes.json()) as { project: { id: string } }).project.id;

    // Create secondary non-superadmin member account
    const accRes = await fetch(`${baseUrl}/api/studio/auth/accounts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        userId: 'user-domain-viewer',
        email: 'member@valdevra.test',
        displayName: 'Project Member',
        password: 'StrongPassword!456',
      }),
    });
    expect(accRes.ok).toBe(true);

    // Assign member to Project A as viewer only
    const addMemberRes = await fetch(`${baseUrl}/api/studio/projects/${projectAId}/members`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ userId: 'user-domain-viewer', roleId: 'viewer' }),
    });
    expect([200, 201]).toContain(addMemberRes.status);

    const loginRes = await fetch(`${baseUrl}/api/studio/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'member@valdevra.test', password: 'StrongPassword!456' }),
    });
    const loginData = (await loginRes.json()) as { token?: string };
    expect(loginRes.ok && Boolean(loginData.token)).toBe(true);
    memberToken = loginData.token!;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (tmpRoot && fs.existsSync(tmpRoot)) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('protects Studio Catalog strictly for superadmins and verifies Core-only purity', async () => {
    const unauth = await fetch(`${baseUrl}/api/studio/catalogs/studio/overview`);
    expect(unauth.status).toBe(401);

    const memberAttempt = await fetch(`${baseUrl}/api/studio/catalogs/studio/overview`, {
      headers: { Authorization: `Bearer ${memberToken}` },
    });
    expect(memberAttempt.status).toBe(403);

    const adminRes = await fetch(`${baseUrl}/api/studio/catalogs/studio/overview`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminRes.status).toBe(200);
    const body = (await adminRes.json()) as {
      domain: string;
      readOnly: boolean;
      projectInstallable: boolean;
      coreModuleCount: number;
      corePluginCount: number;
      purityValid: boolean;
    };
    expect(body.domain).toBe('studio-catalog');
    expect(body.readOnly).toBe(true);
    expect(body.projectInstallable).toBe(false);
    expect(body.coreModuleCount).toBe(3);
    expect(body.corePluginCount).toBeGreaterThanOrEqual(16);
    expect(body.purityValid).toBe(true);

    const valRes = await fetch(`${baseUrl}/api/studio/catalogs/studio/validation`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const valBody = (await valRes.json()) as {
      purityValid: boolean;
      projectCoreLeakCount: number;
      violations: string[];
    };
    expect(valBody.purityValid).toBe(true);
    expect(valBody.projectCoreLeakCount).toBe(0);
    expect(valBody.violations).toEqual([]);
  });

  it('exposes real Project Catalog resources with zero Studio Core leakage and blocks core source probes', async () => {
    const unauth = await fetch(`${baseUrl}/api/studio/catalogs/project/overview`);
    expect(unauth.status).toBe(401);

    const ovRes = await fetch(`${baseUrl}/api/studio/catalogs/project/overview`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(ovRes.status).toBe(200);
    const ov = (await ovRes.json()) as {
      domain: string;
      studioCoreCount: number;
      countsByKind: Record<string, number>;
    };
    expect(ov.domain).toBe('project-catalog');
    expect(ov.studioCoreCount).toBe(0);
    expect(ov.countsByKind.plugin).toBeGreaterThan(20);
    expect(ov.countsByKind.theme).toBeGreaterThan(5);
    expect(ov.countsByKind['dashboard-theme']).toBeGreaterThanOrEqual(1);
    expect(ov.countsByKind['dashboard-plugin']).toBeGreaterThanOrEqual(1);

    const blockedCore = await fetch(
      `${baseUrl}/api/studio/catalogs/project/resources/core/valdevra-core-cache-pro/source`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    expect(blockedCore.status).toBe(403);

    const traversal = await fetch(
      `${baseUrl}/api/studio/catalogs/project/resources/plugin/..%2F..%2Fcore/source`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    expect([400, 403, 404]).toContain(traversal.status);

    // Global reconstruction route remains removed (writes are strictly per-project)
    const globalRecon = await fetch(`${baseUrl}/api/studio/source/reconstruction/sessions`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(globalRecon.status).toBe(404);
  });

  it('installs Project Catalog resources as isolated copies per project and hard-blocks Studio Core or cross-project installs', async () => {
    const coreInstall = await fetch(`${baseUrl}/api/studio/catalogs/project/install`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        projectId: projectAId,
        kind: 'core',
        resourceId: 'valdevra-core-cache-pro',
      }),
    });
    expect(coreInstall.status).toBe(403);
    expect(((await coreInstall.json()) as { code: string }).code).toBe('STUDIO_CORE_PROTECTED');

    const crossInstall = await fetch(`${baseUrl}/api/studio/catalogs/project/install`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        projectId: projectAId,
        targetProjectId: projectBId,
        kind: 'plugin',
        resourceId: 'valdevra-loading-page',
      }),
    });
    expect(crossInstall.status).toBe(403);
    expect(((await crossInstall.json()) as { code: string }).code).toBe('CROSS_PROJECT_DENIED');

    const installRes = await fetch(`${baseUrl}/api/studio/catalogs/project/install`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        projectId: projectAId,
        targetProjectId: projectAId,
        kind: 'plugin',
        resourceId: 'valdevra-loading-page',
      }),
    });
    expect(installRes.status).toBe(201);
    const installed = (await installRes.json()) as {
      isolated: boolean;
      writtenFiles: number;
      installed: { installedPath: string };
    };
    expect(installed.isolated).toBe(true);
    expect(installed.writtenFiles).toBeGreaterThan(0);
    expect(installed.installed.installedPath).toBe('plugins/valdevra-loading-page');

    const listA = await fetch(
      `${baseUrl}/api/studio/projects/${projectAId}/source/installed-resources`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    const bodyA = (await listA.json()) as { total: number; resources: Array<{ id: string }> };
    expect(bodyA.total).toBe(1);
    expect(bodyA.resources[0].id).toBe('valdevra-loading-page');

    const listB = await fetch(
      `${baseUrl}/api/studio/projects/${projectBId}/source/installed-resources`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    const bodyB = (await listB.json()) as { total: number };
    expect(bodyB.total).toBe(0);

    const delRes = await fetch(
      `${baseUrl}/api/studio/projects/${projectAId}/source/installed-resources/plugin/valdevra-loading-page`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${adminToken}` } }
    );
    expect(delRes.status).toBe(200);
    expect(((await delRes.json()) as { removed: boolean; remaining: number }).remaining).toBe(0);
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/plugins/valdevra-loading-page'))).toBe(true);
  });
});
