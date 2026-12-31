import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStudioAuthService } from '../../server/studioAuth.ts';
import { mountStudioProjectRoutes } from '../../server/projectRoutes.ts';
import { mountProjectSourceRoutes } from '../../server/projectSourceRoutes.ts';
import { mountEsdpControlPlaneRoutes } from '../../server/esdpControlPlaneRoutes.ts';

describe('ESDP Control Plane (/api/studio/v1/*) isolation, governance, duplication & lifecycle', () => {
  let tmpRoot = '';
  let baseUrl = '';
  let server: ReturnType<express.Express['listen']>;
  let adminToken = '';
  let memberToken = '';
  let projectAId = '';
  let projectBId = '';
  let purgeHook!: (projectId: string) => boolean;
  let shutdownCore!: () => Promise<void>;
  let storageBridge!: {
    resolveProjectDirs: (projectId: string) => { root: string; workspace: string; metaDir: string; installedResourcesFile: string } | null;
  };

  beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-esdp-cp-'));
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

    const esdpRoutes = mountEsdpControlPlaneRoutes(app, {
      dataDir: path.join(tmpRoot, 'esdp'),
      authService,
      getProjects: studioRoutes.getProjects,
      createProject: studioRoutes.createProject,
      authorizeProjectPermission: studioRoutes.authorizeProjectPermission,
      storageBridge: projectSourceRoutes.storageBridge,
    });
    purgeHook = esdpRoutes.purgeProjectData;
    shutdownCore = () => esdpRoutes.studioCore.shutdown();
    storageBridge = projectSourceRoutes.storageBridge;

    studioRoutes.onProjectDeleted((deletedId) => {
      projectSourceRoutes.purgeProjectData(deletedId);
      esdpRoutes.purgeProjectData(deletedId);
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

    const setupRes = await fetch(`${baseUrl}/api/studio/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'StrongPassword!123' }),
    });
    adminToken = ((await setupRes.json()) as { token: string }).token;

    const createProj = async (name: string, slug: string) => {
      const res = await fetch(`${baseUrl}/api/studio/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name, slug, blueprintId: 'corporate-site', themeId: 'default' }),
      });
      expect(res.status).toBe(201);
      return ((await res.json()) as { project: { id: string } }).project.id;
    };

    projectAId = await createProj('Alpha ESDP', 'alpha-esdp');
    projectBId = await createProj('Beta ESDP', 'beta-esdp');

    // Seed workspace file & package.json inside Project A
    const wsRes = await fetch(`${baseUrl}/api/studio/projects/${projectAId}/source/file`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        path: 'package.json',
        content: JSON.stringify({
          name: 'alpha-esdp',
          dependencies: { react: '^18.0.0' },
        }),
      }),
    });
    expect(wsRes.ok).toBe(true);

    // Seed secret inside Project A (must NOT be copied on duplicate)
    await fetch(`${baseUrl}/api/studio/projects/${projectAId}/secrets/production/API_SECRET`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ value: 'do-not-copy-this-secret' }),
    });

    // Non-superadmin user with access ONLY to Project A as viewer
    const accRes = await fetch(`${baseUrl}/api/studio/auth/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        userId: 'esdp-viewer-a',
        email: 'viewer-a@valdevra.test',
        displayName: 'Viewer A',
        password: 'StrongPassword!789',
      }),
    });
    expect(accRes.ok).toBe(true);

    await fetch(`${baseUrl}/api/studio/projects/${projectAId}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ userId: 'esdp-viewer-a', roleId: 'viewer' }),
    });

    const loginRes = await fetch(`${baseUrl}/api/studio/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'viewer-a@valdevra.test', password: 'StrongPassword!789' }),
    });
    memberToken = ((await loginRes.json()) as { token: string }).token;
  });

  afterAll(async () => {
    await shutdownCore?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (tmpRoot && fs.existsSync(tmpRoot)) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('enforces strict 401-before-404 on control plane routes', async () => {
    const r1 = await fetch(`${baseUrl}/api/studio/v1/platform`);
    expect(r1.status).toBe(401);

    const r2 = await fetch(`${baseUrl}/api/studio/v1/projects/nonexistent-id/registry`);
    expect(r2.status).toBe(401);

    const r3 = await fetch(`${baseUrl}/api/studio/v1/monitoring`);
    expect(r3.status).toBe(401);
  });

  it('blocks cross-project access for non-superadmin members', async () => {
    const listRes = await fetch(`${baseUrl}/api/studio/v1/projects`, {
      headers: { Authorization: `Bearer ${memberToken}` },
    });
    expect(listRes.status).toBe(200);
    const listData = (await listRes.json()) as { projects: Array<{ project: { id: string } }> };
    expect(listData.projects.map((p) => p.project.id)).toEqual([projectAId]);

    const crossReg = await fetch(`${baseUrl}/api/studio/v1/projects/${projectBId}/registry`, {
      headers: { Authorization: `Bearer ${memberToken}` },
    });
    expect(crossReg.status).toBe(403);

    const crossAudit = await fetch(`${baseUrl}/api/studio/v1/audit?projectId=${projectBId}`, {
      headers: { Authorization: `Bearer ${memberToken}` },
    });
    expect(crossAudit.status).toBe(403);

    const crossWf = await fetch(`${baseUrl}/api/studio/v1/workflows?projectId=${projectBId}`, {
      headers: { Authorization: `Bearer ${memberToken}` },
    });
    expect(crossWf.status).toBe(403);
  });

  it('reports running Studio Core modules and honest isolation notices', async () => {
    const res = await fetch(`${baseUrl}/api/studio/v1/modules`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { total: number; runningCount: number };
    expect(data.total).toBeGreaterThanOrEqual(8);
    expect(data.runningCount).toBe(data.total);

    const mon = await fetch(`${baseUrl}/api/studio/v1/monitoring`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const monData = (await mon.json()) as { snapshot: { platform: { osSandboxActive: boolean } } };
    expect(monData.snapshot.platform.osSandboxActive).toBe(false);
  });

  it('validates 12-state lifecycle transitions and enforces release approval policy', async () => {
    // Enable enforced release approval policy
    const polRes = await fetch(`${baseUrl}/api/studio/v1/governance/policies/pol-release-approval`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ enforcement: 'enforce', enabled: true }),
    });
    expect(polRes.status).toBe(200);

    // Move Alpha to building -> ready_for_release
    const toBuild = await fetch(`${baseUrl}/api/studio/v1/projects/${projectAId}/lifecycle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ nextState: 'building' }),
    });
    expect(toBuild.status).toBe(200);

    const toReady = await fetch(`${baseUrl}/api/studio/v1/projects/${projectAId}/lifecycle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ nextState: 'ready_for_release' }),
    });
    expect(toReady.status).toBe(200);

    // Unapproved promotion to released must be blocked
    const blocked = await fetch(`${baseUrl}/api/studio/v1/projects/${projectAId}/lifecycle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ nextState: 'released', approved: false }),
    });
    expect(blocked.status).toBe(409);

    // Approved promotion succeeds
    const allowed = await fetch(`${baseUrl}/api/studio/v1/projects/${projectAId}/lifecycle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ nextState: 'released', approved: true }),
    });
    expect(allowed.status).toBe(200);
  });

  it('duplicates project independently with copied files and zero copied secrets', async () => {
    const dupRes = await fetch(`${baseUrl}/api/studio/v1/projects/${projectAId}/duplicate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Alpha Clone', slug: 'alpha-clone' }),
    });
    expect(dupRes.status).toBe(201);
    const dupData = (await dupRes.json()) as {
      project: { id: string };
      secretsCopied: boolean;
      copiedFiles: number;
    };
    expect(dupData.project.id).not.toBe(projectAId);
    expect(dupData.secretsCopied).toBe(false);
    expect(dupData.copiedFiles).toBeGreaterThanOrEqual(1);

    // Verify workspace file copied
    const fileRes = await fetch(
      `${baseUrl}/api/studio/projects/${dupData.project.id}/source/file?path=package.json`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    expect(fileRes.ok).toBe(true);

    // Verify no secret leaked into duplicated project
    const secretRes = await fetch(
      `${baseUrl}/api/studio/projects/${dupData.project.id}/secrets/production`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    const secretData = (await secretRes.json()) as { secrets?: Array<{ key: string }> };
    expect((secretData.secrets ?? []).length).toBe(0);
  });

  it('rejects secret payloads in integrations and traversal in AI operations', async () => {
    const badInt = await fetch(`${baseUrl}/api/studio/v1/integrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Bad Git',
        kind: 'git',
        provider: 'github',
        scope: 'project',
        projectId: projectAId,
        apiKey: 'ghp_should_be_rejected',
      }),
    });
    expect(badInt.status).toBe(400);

    const goodInt = await fetch(`${baseUrl}/api/studio/v1/integrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'GitHub Meta',
        kind: 'git',
        provider: 'github',
        scope: 'project',
        projectId: projectAId,
        endpointHost: 'api.github.com',
        secretEnvVarRef: 'GITHUB_TOKEN',
      }),
    });
    expect(goodInt.status).toBe(201);

    const badAi = await fetch(`${baseUrl}/api/studio/v1/ai-operations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        projectId: projectAId,
        taskTitle: 'Escape',
        taskType: 'source_analysis',
        readScope: ['../beta-esdp/package.json'],
        writeScope: [],
      }),
    });
    expect(badAi.status).toBe(400);

    const goodAi = await fetch(`${baseUrl}/api/studio/v1/ai-operations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        projectId: projectAId,
        taskTitle: 'Inspect src',
        taskType: 'source_analysis',
        readScope: ['src/'],
        writeScope: [],
      }),
    });
    expect(goodAi.status).toBe(201);
  });

  it('separates Studio, Project, and Catalog dependencies and flags mismatches', async () => {
    const depRes = await fetch(`${baseUrl}/api/studio/v1/projects/${projectAId}/dependencies`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(depRes.status).toBe(200);
    const data = (await depRes.json()) as {
      inventory: {
        studio: { owner: string; totalCount: number };
        project: { owner: string; hasManifest: boolean; entries: Array<{ name: string }> };
        catalog: { owner: string };
        conflicts: Array<{ name: string }>;
      };
    };
    expect(data.inventory.studio.owner).toBe('studio');
    expect(data.inventory.project.owner).toBe('project');
    expect(data.inventory.catalog.owner).toBe('catalog-installed-copy');
    expect(data.inventory.project.hasManifest).toBe(true);
    expect(data.inventory.project.entries.some((e) => e.name === 'react')).toBe(true);
    expect(data.inventory.conflicts.some((c) => c.name === 'react')).toBe(true);
  });

  it('enforces workflow approval gates and purges deleted project records', async () => {
    const createWf = await fetch(`${baseUrl}/api/studio/v1/workflows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ projectId: projectBId, templateId: 'release', title: 'Beta Release' }),
    });
    expect(createWf.status).toBe(201);
    const wfId = ((await createWf.json()) as { workflow: { id: string } }).workflow.id;

    // Advance stage 1 -> stage 2 (requiresApproval -> awaiting_approval)
    const adv1 = await fetch(`${baseUrl}/api/studio/v1/workflows/${wfId}/advance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'advance' }),
    });
    expect(adv1.status).toBe(200);
    expect(((await adv1.json()) as { workflow: { status: string } }).workflow.status).toBe('awaiting_approval');

    // Trying to advance without approval must fail 409
    const blocked = await fetch(`${baseUrl}/api/studio/v1/workflows/${wfId}/advance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'advance' }),
    });
    expect(blocked.status).toBe(409);

    // Approve gate advances cleanly
    const approved = await fetch(`${baseUrl}/api/studio/v1/workflows/${wfId}/advance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'approve' }),
    });
    expect(approved.status).toBe(200);

    // Purge Beta project data and confirm empty workflow list
    expect(purgeHook(projectBId)).toBe(true);
    const listAfter = await fetch(`${baseUrl}/api/studio/v1/workflows?projectId=${projectBId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const listAfterData = (await listAfter.json()) as { workflows: unknown[] };
    expect(listAfterData.workflows.length).toBe(0);
  });

  it('persists registry metadata updates and rejects invalid repository URLs', async () => {
    const badRes = await fetch(`${baseUrl}/api/studio/v1/projects/${projectAId}/registry`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ repositoryUrl: 'ftp://invalid.example.com/repo' }),
    });
    expect(badRes.status).toBe(400);

    const okRes = await fetch(`${baseUrl}/api/studio/v1/projects/${projectAId}/registry`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        version: '2.4.0',
        repositoryUrl: 'https://github.com/valdevra/alpha-esdp',
        defaultBranch: 'main',
      }),
    });
    expect(okRes.status).toBe(200);
    const okData = (await okRes.json()) as {
      registry: { version: string; repositoryUrl: string; defaultBranch: string };
    };
    expect(okData.registry.version).toBe('2.4.0');
    expect(okData.registry.repositoryUrl).toBe('https://github.com/valdevra/alpha-esdp');
    expect(okData.registry.defaultBranch).toBe('main');

    const getRes = await fetch(`${baseUrl}/api/studio/v1/projects/${projectAId}/registry`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(getRes.status).toBe(200);
    const getData = (await getRes.json()) as { registry: { version: string; defaultBranch: string } };
    expect(getData.registry.version).toBe('2.4.0');
    expect(getData.registry.defaultBranch).toBe('main');
  });

  it('scopes isolation report by project membership and detects symlinks & cross-project references', async () => {
    // Viewer A only sees Project A in isolation report
    const viewerReport = await fetch(`${baseUrl}/api/studio/v1/isolation/report`, {
      headers: { Authorization: `Bearer ${memberToken}` },
    });
    expect(viewerReport.status).toBe(200);
    const viewerData = (await viewerReport.json()) as {
      osSandboxActive: boolean;
      reports: Array<{ projectId: string; status: string }>;
    };
    expect(viewerData.osSandboxActive).toBe(false);
    expect(viewerData.reports.map((r) => r.projectId)).toEqual([projectAId]);
    expect(viewerData.reports[0].status).toBe('verified');

    // Cross-project verify must be forbidden for Viewer A
    const crossVerify = await fetch(`${baseUrl}/api/studio/v1/projects/${projectBId}/isolation/verify`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${memberToken}` },
    });
    expect(crossVerify.status).toBe(403);

    // Plant a real symlink, a sensitive .env file, and a cross-project path reference inside Project A
    const dirsA = storageBridge.resolveProjectDirs(projectAId);
    expect(dirsA).not.toBeNull();
    const plantedSymlink = path.join(dirsA!.workspace, 'escape-link');
    const plantedEnv = path.join(dirsA!.workspace, '.env');
    const plantedRef = path.join(dirsA!.workspace, 'cross-ref.ts');
    try {
      fs.symlinkSync(tmpRoot, plantedSymlink);
      fs.writeFileSync(plantedEnv, 'SECRET_KEY=do_not_export\n', 'utf8');
      fs.writeFileSync(plantedRef, `export const ref = "projects/${projectBId}/config.json";\n`, 'utf8');

      const verifyRes = await fetch(`${baseUrl}/api/studio/v1/projects/${projectAId}/isolation/verify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(verifyRes.status).toBe(200);
      const verifyData = (await verifyRes.json()) as {
        report: {
          status: string;
          symlinksFound: number;
          sensitiveFilesFound: number;
          findings: Array<{ code: string; severity: string }>;
        };
      };
      expect(verifyData.report.status).toBe('failed');
      expect(verifyData.report.symlinksFound).toBe(1);
      expect(verifyData.report.sensitiveFilesFound).toBe(1);
      const codes = verifyData.report.findings.map((f) => f.code);
      expect(codes).toContain('SYMLINK_DETECTED');
      expect(codes).toContain('SENSITIVE_FILE_DETECTED');
      expect(codes).toContain('CROSS_PROJECT_REFERENCE');

      // Safe export must exclude .env and symlinks and record project.exported audit event
      const exportRes = await fetch(`${baseUrl}/api/studio/v1/projects/${projectAId}/export`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(exportRes.status).toBe(200);
      const exportData = (await exportRes.json()) as {
        bundle: {
          schemaVersion: string;
          secretsIncluded: boolean;
          fileInventory: Array<{ path: string }>;
        };
      };
      expect(exportData.bundle.schemaVersion).toBe('esdp-export/1');
      expect(exportData.bundle.secretsIncluded).toBe(false);
      const exportedPaths = exportData.bundle.fileInventory.map((f) => f.path);
      expect(exportedPaths).toContain('package.json');
      expect(exportedPaths).not.toContain('.env');
      expect(exportedPaths).not.toContain('escape-link');

      const crossExport = await fetch(`${baseUrl}/api/studio/v1/projects/${projectBId}/export`, {
        headers: { Authorization: `Bearer ${memberToken}` },
      });
      expect(crossExport.status).toBe(403);

      const auditRes = await fetch(`${baseUrl}/api/studio/v1/audit?projectId=${projectAId}&limit=10`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const auditData = (await auditRes.json()) as { records: Array<{ action: string }> };
      expect(auditData.records.some((r) => r.action === 'project.exported')).toBe(true);
    } finally {
      if (fs.existsSync(plantedSymlink)) fs.unlinkSync(plantedSymlink);
      if (fs.existsSync(plantedEnv)) fs.unlinkSync(plantedEnv);
      if (fs.existsSync(plantedRef)) fs.unlinkSync(plantedRef);
    }
  });

  it('returns scoped security posture and real project backups overview', async () => {
    const unauth = await fetch(`${baseUrl}/api/studio/v1/security/posture`);
    expect(unauth.status).toBe(401);

    const postureRes = await fetch(`${baseUrl}/api/studio/v1/security/posture`, {
      headers: { Authorization: `Bearer ${memberToken}` },
    });
    expect(postureRes.status).toBe(200);
    const postureData = (await postureRes.json()) as {
      posture: {
        osSandboxActive: boolean;
        totals: { projectsChecked: number; projectsVerified: number };
      };
    };
    expect(postureData.posture.osSandboxActive).toBe(false);
    expect(postureData.posture.totals.projectsChecked).toBe(1);
    expect(postureData.posture.totals.projectsVerified).toBe(1);

    // Create a real backup inside Project A via projectSourceRoutes
    const bakCreate = await fetch(`${baseUrl}/api/studio/projects/${projectAId}/source/backups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ label: 'pre-release', reason: 'Manual ESDP verification' }),
    });
    expect(bakCreate.ok).toBe(true);

    const bakOverview = await fetch(`${baseUrl}/api/studio/v1/backups/overview`, {
      headers: { Authorization: `Bearer ${memberToken}` },
    });
    expect(bakOverview.status).toBe(200);
    const bakData = (await bakOverview.json()) as {
      total: number;
      backups: Array<{ projectId: string; label: string; checksumPresent: boolean }>;
    };
    expect(bakData.total).toBe(1);
    expect(bakData.backups[0].projectId).toBe(projectAId);
    expect(bakData.backups[0].label).toBe('pre-release');
    expect(bakData.backups[0].checksumPresent).toBe(true);
  });
});
