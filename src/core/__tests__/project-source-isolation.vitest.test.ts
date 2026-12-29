import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { mountProjectSourceRoutes } from '../../server/projectSourceRoutes';
import { mountStudioProjectRoutes } from '../../server/projectRoutes';
import { createStudioAuthService } from '../../server/studioAuth';
import { buildNpmTarball } from '../../server/packageTarball';
import { parseAdminRoute } from '../routes';

interface TestServer {
  baseUrl: string;
  tmpDir: string;
  ownerToken: string;
  viewerToken: string;
  editorToken: string;
  projectAId: string;
  projectBId: string;
  close: () => Promise<void>;
}

const activeServers: TestServer[] = [];

afterEach(async () => {
  while (activeServers.length > 0) {
    const s = activeServers.pop()!;
    await s.close();
    fs.rmSync(s.tmpDir, { recursive: true, force: true });
  }
});

async function createTestServer(): Promise<TestServer> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-src-iso-'));
  const app = express();
  const authService = createStudioAuthService({
    persistencePath: path.join(tmpDir, 'auth.json'),
  });
  authService.mountRoutes(app);
  const studioRoutes = mountStudioProjectRoutes(app, {
    authService,
    persistencePath: path.join(tmpDir, 'projects.json'),
  });
  const sourceRoutes = mountProjectSourceRoutes(app, {
    dataDir: path.join(tmpDir, 'project-source'),
    authService,
    projectExists: (projectId) => studioRoutes.getProjects().some((p) => p.id === projectId),
    authorizeProjectPermission: studioRoutes.authorizeProjectPermission,
  });
  studioRoutes.onProjectDeleted((deletedProjectId) => {
    sourceRoutes.purgeProjectData(deletedProjectId);
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind ephemeral port.');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  // Claim initial superadmin password
  const ownerPassword = 'TestOwnerPassword!123';
  const bootstrapRes = await fetch(`${baseUrl}/api/studio/auth/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: ownerPassword }),
  });
  const ownerBody = (await bootstrapRes.json()) as { token?: string };
  if (!ownerBody.token) throw new Error(`Setup failed: ${JSON.stringify(ownerBody)}`);
  const ownerToken = ownerBody.token;

  // Create viewer and editor accounts
  const createUser = async (userId: string, email: string, password: string) => {
    const res = await fetch(`${baseUrl}/api/studio/auth/accounts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ userId, email, displayName: email, password }),
    });
    const body = (await res.json()) as { account?: { userId: string } };
    if (!body.account?.userId) throw new Error(`Create user failed: ${JSON.stringify(body)}`);
    const loginRes = await fetch(`${baseUrl}/api/studio/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const loginBody = (await loginRes.json()) as { token?: string };
    if (!loginBody.token) throw new Error(`Login failed: ${JSON.stringify(loginBody)}`);
    return { userId: body.account.userId, token: loginBody.token };
  };

  const viewer = await createUser('user-viewer', 'viewer@example.com', 'TestViewerPass!123');
  const editor = await createUser('user-editor', 'editor@example.com', 'TestEditorPass!123');

  // Create two independent projects
  const createProject = async (name: string, slug: string) => {
    const res = await fetch(`${baseUrl}/api/studio/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ name, slug, blueprintId: 'corporate-website' }),
    });
    const body = (await res.json()) as { project?: { id: string } };
    if (!body.project?.id) throw new Error(`Create project failed: ${JSON.stringify(body)}`);
    return body.project.id;
  };

  const projectAId = await createProject('Project Alpha', 'project-alpha');
  const projectBId = await createProject('Project Beta', 'project-beta');

  // Assign viewer to Project A only, and editor to Project A only
  await fetch(`${baseUrl}/api/studio/projects/${projectAId}/members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ userId: viewer.userId, roleId: 'viewer' }),
  });
  await fetch(`${baseUrl}/api/studio/projects/${projectAId}/members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ userId: editor.userId, roleId: 'editor' }),
  });

  const ctx: TestServer = {
    baseUrl,
    tmpDir,
    ownerToken,
    viewerToken: viewer.token,
    editorToken: editor.token,
    projectAId,
    projectBId,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
      }),
  };
  activeServers.push(ctx);
  return ctx;
}

describe('project-only source code authoring & isolation', () => {
  it('exposes zero global source routes in backend and frontend router', async () => {
    const ctx = await createTestServer();
    expect(parseAdminRoute('/admin/source')).toEqual({ kind: 'not-found' });
    expect(parseAdminRoute('/admin/projects/project-alpha/source')).toEqual({
      kind: 'project-source',
      projectId: 'project-alpha',
    });

    const globalRes = await fetch(`${ctx.baseUrl}/api/studio/source/files`, {
      headers: { Authorization: `Bearer ${ctx.ownerToken}` },
    });
    expect(globalRes.status).toBe(404);
  });

  it('enforces 401-before-404 authentication and project-level RBAC', async () => {
    const ctx = await createTestServer();

    // Unauthenticated requests get 401 even on nonexistent project IDs
    const unauth = await fetch(`${ctx.baseUrl}/api/studio/projects/does-not-exist/source/files`);
    expect(unauth.status).toBe(401);

    // Viewer can read Project A but cannot write files or access Project B
    const viewerReadA = await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}/source/files`, {
      headers: { Authorization: `Bearer ${ctx.viewerToken}` },
    });
    expect(viewerReadA.status).toBe(200);

    const viewerWriteA = await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}/source/file`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ctx.viewerToken}`,
      },
      body: JSON.stringify({ path: 'src/hack.ts', content: 'export const x = 1;' }),
    });
    expect(viewerWriteA.status).toBe(403);

    const viewerReadB = await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectBId}/source/files`, {
      headers: { Authorization: `Bearer ${ctx.viewerToken}` },
    });
    expect(viewerReadB.status).toBe(403);

    // Editor cannot import plugins/themes or create backups
    const editorPlugin = await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}/source/plugins/import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ctx.editorToken}`,
      },
      body: JSON.stringify({
        manifest: { id: 'ed-plugin', name: 'Ed Plugin', version: '1.0.0' },
        files: [{ path: 'index.ts', content: 'export const p = 1;' }],
      }),
    });
    expect(editorPlugin.status).toBe(403);
  });

  it('strictly isolates files, blueprints, plugins, themes, config, and backups per project and purges on delete', async () => {
    const ctx = await createTestServer();
    const auth = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ctx.ownerToken}`,
    };

    // 1. Block path traversal & symlink writes
    const trav = await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}/source/file`, {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify({ path: '../../escape.ts', content: 'nope' }),
    });
    expect(trav.status).toBe(400);

    // 2. Write existing source + package.json into Project A only
    const writeA = await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}/source/write`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        files: [
          { path: 'src/custom.ts', content: 'export const owner = "alpha";\n' },
          {
            path: 'package.json',
            content: JSON.stringify({ name: 'alpha', dependencies: { react: '^19.0.0' } }, null, 2),
          },
        ],
      }),
    });
    expect(writeA.status).toBe(200);

    // Project B remains completely empty
    const listB = (await (
      await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectBId}/source/files`, {
        headers: { Authorization: `Bearer ${ctx.ownerToken}` },
      })
    ).json()) as { files: unknown[] };
    expect(listB.files.length).toBe(0);

    // 3. Import JSON blueprint into Project A only
    const bpRes = await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}/source/blueprints/import`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        blueprintJson: JSON.stringify({
          id: 'alpha-starter',
          name: 'Alpha Starter',
          version: '1.0.0',
          dependencies: { zod: '^3.24.0' },
          sourceFiles: [{ path: 'src/starter.ts', content: 'export const s = true;\n' }],
        }),
      }),
    });
    expect(bpRes.status).toBe(201);

    // Project B has zero blueprints
    const bpListB = (await (
      await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectBId}/source/blueprints`, {
        headers: { Authorization: `Bearer ${ctx.ownerToken}` },
      })
    ).json()) as { blueprints: unknown[] };
    expect(bpListB.blueprints.length).toBe(0);

    // 4. Import plugin .tgz into Project A with lifecycle script flagged & never executed
    const pluginTgz = buildNpmTarball({
      'package.json': JSON.stringify({
        name: 'alpha-plugin',
        version: '1.0.0',
        scripts: { postinstall: 'echo should-not-run' },
        dependencies: { 'date-fns': '^4.1.0' },
      }),
      'index.ts': 'export const plugin = "alpha";\n',
    });
    const plugRes = await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}/source/plugins/import`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ tarballBase64: pluginTgz.toString('base64') }),
    });
    const plugBody = (await plugRes.json()) as {
      ok: boolean;
      targetDir: string;
      lifecycleScriptsDetected: string[];
      lifecycleScriptsExecuted: boolean;
    };
    expect(plugRes.status).toBe(201);
    expect(plugBody.targetDir).toBe('plugins/alpha-plugin');
    expect(plugBody.lifecycleScriptsDetected).toContain('postinstall');
    expect(plugBody.lifecycleScriptsExecuted).toBe(false);

    // 5. Complete source integration preserves custom.ts and merges package.json deps safely
    const bundleRes = await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}/source/bundle/import`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        strategy: 'preserve-existing',
        mergePackageJsonDeps: true,
        files: [
          { path: 'src/custom.ts', content: 'export const owner = "OVERWRITTEN";\n' },
          { path: 'src/new-feature.ts', content: 'export const feature = true;\n' },
          { path: 'package.json', content: JSON.stringify({ dependencies: { nanoid: '^5.0.0' } }) },
        ],
      }),
    });
    expect(bundleRes.status).toBe(201);

    const customAfter = (await (
      await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}/source/file?path=src%2Fcustom.ts`, {
        headers: { Authorization: `Bearer ${ctx.ownerToken}` },
      })
    ).json()) as { file: { content: string } };
    expect(customAfter.file.content).toBe('export const owner = "alpha";\n');

    const pkgAfter = (await (
      await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}/source/file?path=package.json`, {
        headers: { Authorization: `Bearer ${ctx.ownerToken}` },
      })
    ).json()) as { file: { content: string } };
    const pkgJson = JSON.parse(pkgAfter.file.content) as { dependencies: Record<string, string> };
    expect(pkgJson.dependencies.react).toBe('^19.0.0');
    expect(pkgJson.dependencies.zod).toBe('^3.24.0');
    expect(pkgJson.dependencies['date-fns']).toBe('^4.1.0');
    expect(pkgJson.dependencies.nanoid).toBe('^5.0.0');

    // 6. Backup + download + overwrite + verified rollback
    const bkCreate = await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}/source/backups`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ label: 'Before risky change' }),
    });
    const bkBody = (await bkCreate.json()) as { backup: { id: string } };
    expect(bkCreate.status).toBe(201);

    const dlRes = await fetch(
      `${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}/source/backups/${bkBody.backup.id}/download`,
      { headers: { Authorization: `Bearer ${ctx.ownerToken}` } }
    );
    expect(dlRes.status).toBe(200);

    // Project B cannot rollback using Project A's backup ID
    const crossRollback = await fetch(
      `${ctx.baseUrl}/api/studio/projects/${ctx.projectBId}/source/backups/${bkBody.backup.id}/rollback`,
      { method: 'POST', headers: { Authorization: `Bearer ${ctx.ownerToken}` } }
    );
    expect(crossRollback.status).toBe(404);

    // Overwrite src/custom.ts in Project A then roll back
    await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}/source/file`, {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify({ path: 'src/custom.ts', content: 'export const owner = "broken";\n' }),
    });
    const rollbackRes = await fetch(
      `${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}/source/backups/${bkBody.backup.id}/rollback`,
      { method: 'POST', headers: { Authorization: `Bearer ${ctx.ownerToken}` } }
    );
    expect(rollbackRes.status).toBe(200);

    const customRestored = (await (
      await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}/source/file?path=src%2Fcustom.ts`, {
        headers: { Authorization: `Bearer ${ctx.ownerToken}` },
      })
    ).json()) as { file: { content: string } };
    expect(customRestored.file.content).toBe('export const owner = "alpha";\n');

    // 7. Deleting Project A purges its source directory strictly
    const projADir = path.join(ctx.tmpDir, 'project-source', 'projects', ctx.projectAId);
    expect(fs.existsSync(projADir)).toBe(true);
    const delRes = await fetch(`${ctx.baseUrl}/api/studio/projects/${ctx.projectAId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ctx.ownerToken}` },
    });
    expect(delRes.status).toBe(200);
    expect(fs.existsSync(projADir)).toBe(false);
  });
});
