import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildInternalProjectIR,
  sha256HexSync,
  utf8ToBytes,
} from '../projectReconstructionEngine';
import { mountProjectSourceRoutes } from '../../server/projectSourceRoutes';
import { mountStudioProjectRoutes } from '../../server/projectRoutes';
import { createStudioAuthService } from '../../server/studioAuth';
import { cmsRoutes, parseAdminRoute } from '../routes';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);
const PE_BYTES = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);

interface TestHarness {
  url: string;
  dataDir: string;
  adminToken: string;
  viewerToken: string;
  projectAlphaId: string;
  projectBetaId: string;
  close: () => Promise<void>;
}

const harnesses: TestHarness[] = [];

async function createHarness(): Promise<TestHarness> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-recon-test-'));
  const app = express();
  const authService = createStudioAuthService({
    persistencePath: path.join(tmpDir, 'auth.json'),
  });
  authService.mountRoutes(app);

  const studioRoutes = mountStudioProjectRoutes(app, {
    authService,
    persistencePath: path.join(tmpDir, 'projects.json'),
  });

  const sourceDataDir = path.join(tmpDir, 'source');
  const sourceRoutes = mountProjectSourceRoutes(app, {
    dataDir: sourceDataDir,
    authService,
    projectExists: (id) => studioRoutes.getProjects().some((p) => p.id === id),
    authorizeProjectPermission: studioRoutes.authorizeProjectPermission,
  });
  studioRoutes.onProjectDeleted((deletedId) => {
    sourceRoutes.purgeProjectData(deletedId);
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const url = `http://127.0.0.1:${port}`;

  // Claim superadmin password
  const setupRes = await fetch(`${url}/api/studio/auth/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'AdminPassword!123' }),
  });
  const setupData = (await setupRes.json()) as { token?: string };
  if (!setupRes.ok || !setupData.token) {
    throw new Error(`Setup failed: ${JSON.stringify(setupData)}`);
  }
  const adminToken = setupData.token;

  // Create two isolated projects
  const createProj = async (name: string, slug: string): Promise<string> => {
    const res = await fetch(`${url}/api/studio/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ name, slug, blueprintId: 'corporate-site', themeId: 'default' }),
    });
    const body = (await res.json()) as { project?: { id: string } };
    if (!res.ok || !body.project?.id) throw new Error(`Create project failed: ${JSON.stringify(body)}`);
    return body.project.id;
  };
  const projectAlphaId = await createProj('Alpha App', 'alpha-app');
  const projectBetaId = await createProj('Beta App', 'beta-app');

  // Create viewer member account and grant viewer role on Alpha only
  const accRes = await fetch(`${url}/api/studio/auth/accounts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      userId: 'user-viewer-recon',
      email: 'viewer@valdevra.test',
      displayName: 'Recon Viewer',
      password: 'ViewerPassword!123',
    }),
  });
  if (!accRes.ok) throw new Error(`Create viewer failed: ${await accRes.text()}`);

  const memRes = await fetch(`${url}/api/studio/projects/${projectAlphaId}/members`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ userId: 'user-viewer-recon', roleId: 'viewer' }),
  });
  if (!memRes.ok) throw new Error(`Add viewer member failed: ${await memRes.text()}`);

  const viewerLogin = await fetch(`${url}/api/studio/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'viewer@valdevra.test', password: 'ViewerPassword!123' }),
  });
  const viewerData = (await viewerLogin.json()) as { token?: string };
  if (!viewerLogin.ok || !viewerData.token) {
    throw new Error(`Viewer login failed: ${JSON.stringify(viewerData)}`);
  }

  const h: TestHarness = {
    url,
    dataDir: sourceDataDir,
    adminToken,
    viewerToken: viewerData.token,
    projectAlphaId,
    projectBetaId,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
  harnesses.push(h);
  return h;
}

afterEach(async () => {
  while (harnesses.length > 0) {
    await harnesses.pop()!.close();
  }
});

describe('project-independent source reconstruction engine isolation & verification', () => {
  it('exposes zero global reconstruction routes and enforces 401-before-404 and real project RBAC', async () => {
    const h = await createHarness();
    const global1 = await fetch(`${h.url}/api/studio/source/reconstruction/sessions`);
    const global2 = await fetch(`${h.url}/api/studio/reconstruction/sessions`);
    expect(global1.status).toBe(404);
    expect(global2.status).toBe(404);

    // Unauthenticated returns 401 even for nonexistent project
    const unauth = await fetch(`${h.url}/api/studio/projects/does-not-exist/source/reconstruction/sessions`);
    expect(unauth.status).toBe(401);

    // Viewer can read Alpha, cannot create session on Alpha, cannot read Beta
    const viewerRead = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions`,
      { headers: { Authorization: `Bearer ${h.viewerToken}` } }
    );
    expect(viewerRead.status).toBe(200);

    const ir = buildInternalProjectIR([{ path: 'index.html', bytes: utf8ToBytes('<h1>Hi</h1>\n') }]);
    const viewerWrite = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.viewerToken}` },
        body: JSON.stringify({ ir }),
      }
    );
    expect(viewerWrite.status).toBe(403);

    const viewerBeta = await fetch(
      `${h.url}/api/studio/projects/${h.projectBetaId}/source/reconstruction/sessions`,
      { headers: { Authorization: `Bearer ${h.viewerToken}` } }
    );
    expect(viewerBeta.status).toBe(403);
  });

  it('reconstructs a complete clean web app with 100% SHA-256, CRLF, hidden file, and binary fidelity and purges on delete', async () => {
    const h = await createHarness();
    const crlfSource = "import React from 'react';\r\nexport function App() {\r\n  return <main>Hello</main>;\r\n}\r\n";
    const ir = buildInternalProjectIR(
      [
        { path: 'webapp/package.json', bytes: utf8ToBytes(JSON.stringify({ name: 'webapp', version: '1.0.0', dependencies: { react: '^19.0.0' } }, null, 2)) },
        { path: 'webapp/.gitignore', bytes: utf8ToBytes('dist\nnode_modules\n') },
        { path: 'webapp/vite.config.ts', bytes: utf8ToBytes('export default {};\n') },
        { path: 'webapp/index.html', bytes: utf8ToBytes('<!doctype html><html><body><div id="root"></div></body></html>\n') },
        { path: 'webapp/src/App.tsx', bytes: utf8ToBytes(crlfSource) },
        { path: 'webapp/public/icons/logo.png', bytes: PNG_BYTES, mimeType: 'image/png' },
      ],
      { stripCommonRoot: true }
    );

    const createRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({ ir }),
      }
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      session: { id: string };
      securityReport: { summary: { blocked: number; approved: number } };
    };
    expect(created.securityReport.summary.blocked).toBe(0);
    expect(created.securityReport.summary.approved).toBe(6);

    const reconRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${created.session.id}/reconstruct`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({
          approvedPaths: [],
          excludedPaths: [],
          rejectedDependencies: [],
          conflictStrategy: 'preserve-existing',
        }),
      }
    );
    expect(reconRes.status).toBe(200);
    const recon = (await reconRes.json()) as {
      backupId: string;
      verificationReport: {
        exact100PercentFaithful: boolean;
        counts: {
          readSuccessfully: number;
          convertedSuccessfully: number;
          approved: number;
          blocked: number;
          excluded: number;
          reconstructedSuccessfully: number;
          requiresManualReview: number;
          couldNotReconstructFaithfully: number;
        };
      };
    };

    expect(recon.verificationReport.exact100PercentFaithful).toBe(true);
    expect(recon.verificationReport.counts.reconstructedSuccessfully).toBe(6);
    expect(recon.verificationReport.counts.couldNotReconstructFaithfully).toBe(0);

    // Check actual reconstructed bytes on disk inside proj-alpha only
    const alphaWs = path.join(h.dataDir, 'projects', h.projectAlphaId, 'workspace');
    const diskApp = fs.readFileSync(path.join(alphaWs, 'src', 'App.tsx'));
    expect(diskApp.toString('utf8')).toBe(crlfSource);
    const diskLogo = fs.readFileSync(path.join(alphaWs, 'public', 'icons', 'logo.png'));
    expect(sha256HexSync(new Uint8Array(diskLogo))).toBe(sha256HexSync(PNG_BYTES));
    expect(fs.existsSync(path.join(alphaWs, '.gitignore'))).toBe(true);

    // Verify Project B workspace untouched and cannot access Project A session
    const betaWs = path.join(h.dataDir, 'projects', h.projectBetaId, 'workspace');
    expect(fs.existsSync(betaWs)).toBe(false);
    const crossRead = await fetch(
      `${h.url}/api/studio/projects/${h.projectBetaId}/source/reconstruction/sessions/${created.session.id}`,
      { headers: { Authorization: `Bearer ${h.adminToken}` } }
    );
    expect(crossRead.status).toBe(404);

    // Deleting Project A via Studio API cascades purge of workspace + reconstruction IR
    const delRes = await fetch(`${h.url}/api/studio/projects/${h.projectAlphaId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${h.adminToken}` },
    });
    expect(delRes.status).toBe(200);
    expect(fs.existsSync(path.join(h.dataDir, 'projects', h.projectAlphaId))).toBe(false);
  });

  it('never writes blocked files even if requested, strips rejected dependencies honestly, and never fakes 100%', async () => {
    const h = await createHarness();
    const ir = buildInternalProjectIR([
      { path: 'src/ok.ts', bytes: utf8ToBytes('export const ok = 1;\n') },
      { path: 'src/eval-file.ts', bytes: utf8ToBytes('export const x = eval("1+1");\n') },
      { path: 'public/disguised.png', bytes: PE_BYTES },
      {
        path: 'package.json',
        bytes: utf8ToBytes(
          JSON.stringify({
            name: 'risky-app',
            version: '1.0.0',
            dependencies: { react: '^19.0.0', evilpkg: 'file:../../escape' },
          })
        ),
      },
    ]);

    const createRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({ ir }),
      }
    );
    const created = (await createRes.json()) as { session: { id: string } };

    // Pass 1: Attempt to force-approve the blocked disguised PE executable WITHOUT approving suspicious package.json
    const holdRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${created.session.id}/reconstruct`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({
          approvedPaths: ['public/disguised.png', 'src/eval-file.ts'],
          excludedPaths: [],
          rejectedDependencies: ['evilpkg'],
          conflictStrategy: 'preserve-existing',
        }),
      }
    );
    expect(holdRes.status).toBe(200);
    const held = (await holdRes.json()) as {
      verificationReport: {
        exact100PercentFaithful: boolean;
        counts: { blocked: number; requiresManualReview: number };
      };
    };
    expect(held.verificationReport.exact100PercentFaithful).toBe(false);
    expect(held.verificationReport.counts.blocked).toBe(1);
    expect(held.verificationReport.counts.requiresManualReview).toBe(1);
    expect(fs.existsSync(path.join(h.dataDir, 'projects', h.projectAlphaId, 'workspace', 'package.json'))).toBe(false);

    // Pass 2: Explicitly approve package.json while rejecting unsafe dependency evilpkg
    const reconRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${created.session.id}/reconstruct`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({
          approvedPaths: ['public/disguised.png', 'src/eval-file.ts', 'package.json'],
          excludedPaths: [],
          rejectedDependencies: ['evilpkg'],
          conflictStrategy: 'preserve-existing',
        }),
      }
    );
    expect(reconRes.status).toBe(200);
    const recon = (await reconRes.json()) as {
      verificationReport: {
        exact100PercentFaithful: boolean;
        nonFaithfulReasons: string[];
        counts: { blocked: number; couldNotReconstructFaithfully: number };
        integrityChecks: { alteredForSecurity: string[] };
      };
    };

    expect(recon.verificationReport.exact100PercentFaithful).toBe(false);
    expect(recon.verificationReport.counts.blocked).toBe(1);
    expect(recon.verificationReport.integrityChecks.alteredForSecurity).toContain('package.json');

    const alphaWs = path.join(h.dataDir, 'projects', h.projectAlphaId, 'workspace');
    // Blocked executable MUST NOT exist on disk
    expect(fs.existsSync(path.join(alphaWs, 'public', 'disguised.png'))).toBe(false);
    // Clean file and explicitly approved suspicious file exist
    expect(fs.existsSync(path.join(alphaWs, 'src', 'ok.ts'))).toBe(true);
    expect(fs.existsSync(path.join(alphaWs, 'src', 'eval-file.ts'))).toBe(true);
    // Rejected dependency stripped from reconstructed package.json
    const pkg = JSON.parse(fs.readFileSync(path.join(alphaWs, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    expect(pkg.dependencies.react).toBe('^19.0.0');
    expect(pkg.dependencies.evilpkg).toBeUndefined();
  });

  it('supports zero-upload read-only local directory reading, blocks Studio/system dirs and symlinks, and never modifies source', async () => {
    const h = await createHarness();
    const externalDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-orig-app-'));
    try {
      // Confirm engine manifest advertises zero uploads and zero external JSON imports
      const manifestRes = await fetch(
        `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/engine-manifest`,
        { headers: { Authorization: `Bearer ${h.adminToken}` } }
      );
      expect(manifestRes.status).toBe(200);
      const manifestBody = (await manifestRes.json()) as {
        engine: { uploadsAllowed: boolean; externalJsonImportAllowed: boolean };
      };
      expect(manifestBody.engine.uploadsAllowed).toBe(false);
      expect(manifestBody.engine.externalJsonImportAllowed).toBe(false);

      // Global read-local route must not exist
      const globalRead = await fetch(`${h.url}/api/studio/source/reconstruction/read-local`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourcePath: externalDir }),
      });
      expect(globalRead.status).toBe(404);

      // Unauthenticated and non-superadmin viewer must be blocked
      const unauth = await fetch(
        `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/read-local`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sourcePath: externalDir }),
        }
      );
      expect(unauth.status).toBe(401);

      const viewerReadLocal = await fetch(
        `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/read-local`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${h.viewerToken}`,
          },
          body: JSON.stringify({ sourcePath: externalDir }),
        }
      );
      expect(viewerReadLocal.status).toBe(403);

      // Multipart upload must be rejected
      const multipartRes = await fetch(
        `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/read-local`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'multipart/form-data; boundary=----test',
            Authorization: `Bearer ${h.adminToken}`,
          },
          body: '------test--',
        }
      );
      expect(multipartRes.status).toBe(400);

      // System dirs and Studio dataDir must be blocked
      for (const forbidden of ['/etc', h.dataDir]) {
        const res = await fetch(
          `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/read-local`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${h.adminToken}`,
            },
            body: JSON.stringify({ sourcePath: forbidden }),
          }
        );
        expect(res.status).toBe(403);
      }

      // Create real read-only source web app with CRLF file, binary PNG, hidden file, and a symlink
      fs.mkdirSync(path.join(externalDir, 'src'), { recursive: true });
      fs.mkdirSync(path.join(externalDir, 'public'), { recursive: true });
      const origAppContent = 'export const appName = "ExactReadOnly";\r\n';
      const origAppPath = path.join(externalDir, 'src', 'app.ts');
      fs.writeFileSync(origAppPath, origAppContent, 'utf8');
      fs.writeFileSync(path.join(externalDir, 'public', 'icon.png'), PNG_BYTES);
      fs.writeFileSync(path.join(externalDir, '.gitignore'), 'dist\n');
      fs.symlinkSync('/etc/hosts', path.join(externalDir, 'sneaky-link'));
      const mtimeBefore = fs.statSync(origAppPath).mtimeMs;

      // Read directly from disk with ZERO upload bytes
      const readRes = await fetch(
        `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/read-local`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${h.adminToken}`,
          },
          body: JSON.stringify({ sourcePath: externalDir }),
        }
      );
      expect(readRes.status).toBe(201);
      const readBody = (await readRes.json()) as {
        session: { id: string; sourceMode: string };
        securityReport: { summary: { blocked: number; approved: number } };
      };
      expect(readBody.session.sourceMode).toBe('read-only-local-path');
      expect(readBody.securityReport.summary.blocked).toBe(1); // sneaky-link blocked
      expect(readBody.securityReport.summary.approved).toBe(3);

      // Reconstruct from internal JSON IR strictly inside project Alpha
      const reconRes = await fetch(
        `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${readBody.session.id}/reconstruct`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${h.adminToken}`,
          },
          body: JSON.stringify({
            approvedPaths: [],
            excludedPaths: [],
            rejectedDependencies: [],
            conflictStrategy: 'preserve-existing',
          }),
        }
      );
      expect(reconRes.status).toBe(200);

      // Verify original source untouched (read-only guarantee)
      expect(fs.statSync(origAppPath).mtimeMs).toBe(mtimeBefore);
      expect(fs.readFileSync(origAppPath, 'utf8')).toBe(origAppContent);

      // Verify Alpha got exact approved files and NOT the symlink
      const alphaWs = path.join(h.dataDir, 'projects', h.projectAlphaId, 'workspace');
      expect(fs.readFileSync(path.join(alphaWs, 'src', 'app.ts'), 'utf8')).toBe(origAppContent);
      expect(sha256HexSync(new Uint8Array(fs.readFileSync(path.join(alphaWs, 'public', 'icon.png'))))).toBe(sha256HexSync(PNG_BYTES));
      expect(fs.existsSync(path.join(alphaWs, '.gitignore'))).toBe(true);
      expect(fs.existsSync(path.join(alphaWs, 'sneaky-link'))).toBe(false);

      // Verify Beta untouched
      expect(fs.existsSync(path.join(h.dataDir, 'projects', h.projectBetaId, 'workspace'))).toBe(false);

      // Verify UI source contains zero <input type="file"> upload elements
      const uiSource = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/admin/projects/ProjectReconstructionTab.tsx'),
        'utf8'
      );
      expect(uiSource).not.toMatch(/<input\b[^>]*type=["']file["']/i);
    } finally {
      fs.rmSync(externalDir, { recursive: true, force: true });
    }
  });

  it('keeps reconstruction exclusively inside isolated projects with no Studio route or console', () => {
    expect(parseAdminRoute('/admin/reconstruction')).toEqual({ kind: 'not-found' });
    expect('studioReconstruction' in cmsRoutes).toBe(false);
    expect(
      parseAdminRoute('/admin/projects/project-alpha/source')
    ).toEqual({ kind: 'project-source', projectId: 'project-alpha' });
    expect(
      cmsRoutes.projectSource('project-alpha', { tab: 'reconstruct' })
    ).toBe('/admin/projects/project-alpha/source?tab=reconstruct');
    expect(
      fs.existsSync(path.resolve(process.cwd(), 'src/components/admin/StudioReconstructionConsole.tsx'))
    ).toBe(false);
    const adminShell = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/admin/AdminShell.tsx'),
      'utf8'
    );
    expect(adminShell).not.toMatch(/studioReconstruction|\/admin\/reconstruction/);
    expect(adminShell).toContain("id: 'proj-reconstruction'");
  });
});
