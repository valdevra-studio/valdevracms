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
import { mountProjectReconstructionRoutes } from '../../server/projectReconstructionRoutes';
import { mountStudioProjectRoutes } from '../../server/projectRoutes';
import { createStudioAuthService } from '../../server/studioAuth';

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
        outcomeClassification: string;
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
        integrityChecks: {
          bomMismatches: string[];
        };
      };
    };

    expect(recon.verificationReport.exact100PercentFaithful).toBe(true);
    expect(recon.verificationReport.outcomeClassification).toBe('EXACT RECONSTRUCTION');
    expect(recon.verificationReport.integrityChecks.bomMismatches).toEqual([]);
    expect(recon.verificationReport.counts.reconstructedSuccessfully).toBe(6);
    expect(recon.verificationReport.counts.couldNotReconstructFaithfully).toBe(0);

    // Check actual reconstructed bytes on disk inside proj-alpha only
    const alphaWs = path.join(h.dataDir, 'projects', h.projectAlphaId, 'workspace');
    const diskApp = fs.readFileSync(path.join(alphaWs, 'src', 'App.tsx'));
    expect(diskApp.toString('utf8')).toBe(crlfSource);
    const diskLogo = fs.readFileSync(path.join(alphaWs, 'public', 'icons', 'logo.png'));
    expect(sha256HexSync(new Uint8Array(diskLogo))).toBe(sha256HexSync(PNG_BYTES));
    expect(fs.existsSync(path.join(alphaWs, '.gitignore'))).toBe(true);

    // Verify Project B workspace untouched and cannot access Project A session, file preview, or delete it
    const betaWs = path.join(h.dataDir, 'projects', h.projectBetaId, 'workspace');
    expect(fs.existsSync(betaWs)).toBe(false);
    const crossRead = await fetch(
      `${h.url}/api/studio/projects/${h.projectBetaId}/source/reconstruction/sessions/${created.session.id}`,
      { headers: { Authorization: `Bearer ${h.adminToken}` } }
    );
    expect(crossRead.status).toBe(404);
    const crossFileRead = await fetch(
      `${h.url}/api/studio/projects/${h.projectBetaId}/source/reconstruction/sessions/${created.session.id}/file?path=src/App.tsx`,
      { headers: { Authorization: `Bearer ${h.adminToken}` } }
    );
    expect(crossFileRead.status).toBe(404);
    const crossDelete = await fetch(
      `${h.url}/api/studio/projects/${h.projectBetaId}/source/reconstruction/sessions/${created.session.id}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${h.adminToken}` } }
    );
    expect(crossDelete.status).toBe(404);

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
        outcomeClassification: string;
        counts: { blocked: number; requiresManualReview: number };
      };
    };
    expect(held.verificationReport.exact100PercentFaithful).toBe(false);
    expect(held.verificationReport.outcomeClassification).toBe('PARTIAL RECONSTRUCTION');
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
        outcomeClassification: string;
        nonFaithfulReasons: string[];
        counts: { blocked: number; couldNotReconstructFaithfully: number };
        integrityChecks: { alteredForSecurity: string[] };
      };
    };

    expect(recon.verificationReport.exact100PercentFaithful).toBe(false);
    expect(recon.verificationReport.outcomeClassification).toBe('MODIFIED RECONSTRUCTION');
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

    // Clean re-verify passes for unaltered security-modified package.json
    const verifyCleanRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${created.session.id}/verify`,
      { method: 'POST', headers: { Authorization: `Bearer ${h.adminToken}` } }
    );
    expect(verifyCleanRes.status).toBe(200);
    const verifyClean = (await verifyCleanRes.json()) as {
      verificationReport: {
        outcomeClassification: string;
        integrityChecks: { hashMismatches: string[] };
        outcomes: Array<{ path: string; status: string; verified: boolean }>;
      };
    };
    expect(verifyClean.verificationReport.outcomeClassification).toBe('MODIFIED RECONSTRUCTION');
    expect(verifyClean.verificationReport.integrityChecks.hashMismatches).toEqual([]);
    expect(verifyClean.verificationReport.outcomes.find((o) => o.path === 'package.json')?.verified).toBe(true);

    // Tamper with security-modified package.json on disk and confirm POST /verify flags it honestly
    fs.writeFileSync(path.join(alphaWs, 'package.json'), '{"name":"tampered"}\n', 'utf8');
    const verifyTamperedRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${created.session.id}/verify`,
      { method: 'POST', headers: { Authorization: `Bearer ${h.adminToken}` } }
    );
    expect(verifyTamperedRes.status).toBe(200);
    const verifyTampered = (await verifyTamperedRes.json()) as {
      verificationReport: {
        outcomeClassification: string;
        integrityChecks: { hashMismatches: string[] };
        outcomes: Array<{ path: string; status: string; verified: boolean }>;
      };
    };
    expect(verifyTampered.verificationReport.outcomeClassification).toBe('FAILED RECONSTRUCTION');
    expect(verifyTampered.verificationReport.integrityChecks.hashMismatches).toContain('package.json');
    const pkgOutcome = verifyTampered.verificationReport.outcomes.find((o) => o.path === 'package.json');
    expect(pkgOutcome?.status).toBe('failed');
    expect(pkgOutcome?.verified).toBe(false);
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

  it('blocks parent-directory symlink escapes, preserves UTF-8 BOM, and reports skipped node_modules explicitly', async () => {
    const h = await createHarness();
    const externalDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-bom-app-'));
    const symlinkWrapper = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-symlink-wrap-'));
    try {
      // Parent symlink pointing to Studio internal dataDir must be blocked via realpath canonicalization
      const nestedInsideData = path.join(h.dataDir, 'projects', h.projectAlphaId);
      fs.mkdirSync(nestedInsideData, { recursive: true });
      const parentLink = path.join(symlinkWrapper, 'escape-parent');
      fs.symlinkSync(h.dataDir, parentLink);
      const escapeRes = await fetch(
        `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/read-local`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
          body: JSON.stringify({ sourcePath: path.join(parentLink, 'projects', h.projectAlphaId) }),
        }
      );
      expect(escapeRes.status).toBe(403);

      // UTF-8 BOM file + node_modules directory must be handled transparently
      const bomBytes = Buffer.from([0xef, 0xbb, 0xbf, ...Buffer.from('export const bom = "ok";\r\n', 'utf8')]);
      fs.mkdirSync(path.join(externalDir, 'src'), { recursive: true });
      fs.mkdirSync(path.join(externalDir, 'node_modules', 'pkg'), { recursive: true });
      fs.writeFileSync(path.join(externalDir, 'src', 'bom.ts'), bomBytes);
      fs.writeFileSync(path.join(externalDir, 'node_modules', 'pkg', 'index.js'), 'module.exports = 1;\n');

      const readRes = await fetch(
        `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/read-local`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
          body: JSON.stringify({ sourcePath: externalDir }),
        }
      );
      expect(readRes.status).toBe(201);
      const readBody = (await readRes.json()) as {
        session: { id: string };
        irSummary: {
          boms: Record<string, number>;
          skippedReadErrors: Array<{ path: string; reason: string }>;
        };
      };
      expect(readBody.irSummary.boms.utf8).toBe(1);
      expect(readBody.irSummary.skippedReadErrors.some((e) => e.path === 'node_modules')).toBe(true);

      const reconRes = await fetch(
        `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${readBody.session.id}/reconstruct`,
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
      const reconBody = (await reconRes.json()) as {
        verificationReport: {
          exact100PercentFaithful: boolean;
          outcomeClassification: string;
          integrityChecks: { bomMismatches: string[]; hashMismatches: string[] };
        };
      };
      // node_modules was explicitly skipped, so report MUST classify honestly as FILTERED RECONSTRUCTION (not fake 100%)
      expect(reconBody.verificationReport.exact100PercentFaithful).toBe(false);
      expect(reconBody.verificationReport.outcomeClassification).toBe('FILTERED RECONSTRUCTION');
      expect(reconBody.verificationReport.integrityChecks.bomMismatches).toEqual([]);
      expect(reconBody.verificationReport.integrityChecks.hashMismatches).toEqual([]);

      const diskBytes = fs.readFileSync(
        path.join(h.dataDir, 'projects', h.projectAlphaId, 'workspace', 'src', 'bom.ts')
      );
      expect(diskBytes.equals(bomBytes)).toBe(true);
    } finally {
      fs.rmSync(externalDir, { recursive: true, force: true });
      fs.rmSync(symlinkWrapper, { recursive: true, force: true });
    }
  });

  it('supports read-only dry-run preview, enforces conflict strategies, and blocks cross-project preview', async () => {
    const h = await createHarness();
    const alphaWs = path.join(h.dataDir, 'projects', h.projectAlphaId, 'workspace');
    fs.mkdirSync(path.join(alphaWs, 'src'), { recursive: true });
    const existingContent = 'export const v = "existing-local";\n';
    fs.writeFileSync(path.join(alphaWs, 'src', 'shared.ts'), existingContent, 'utf8');

    const ir = buildInternalProjectIR([
      { path: 'src/shared.ts', bytes: utf8ToBytes('export const v = "incoming";\n') },
      { path: 'src/new-file.ts', bytes: utf8ToBytes('export const created = true;\n') },
    ]);

    const createRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({ ir }),
      }
    );
    expect(createRes.status).toBe(201);
    const { session } = (await createRes.json()) as { session: { id: string } };

    // Cross-project preview must be denied
    const crossPreview = await fetch(
      `${h.url}/api/studio/projects/${h.projectBetaId}/source/reconstruction/sessions/${session.id}/preview`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({ conflictStrategy: 'fail-on-conflict' }),
      }
    );
    expect(crossPreview.status).toBe(404);

    // Dry-run preview predicts abort on fail-on-conflict without touching disk
    const previewFailRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${session.id}/preview`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({ conflictStrategy: 'fail-on-conflict' }),
      }
    );
    expect(previewFailRes.status).toBe(200);
    const previewFail = (await previewFailRes.json()) as {
      dryRun: boolean;
      willAbortOnConflict: boolean;
      conflicts: string[];
      predictedOutcomeClassification: string;
      summary: { willCreate: number; conflictCount: number };
    };
    expect(previewFail.dryRun).toBe(true);
    expect(previewFail.willAbortOnConflict).toBe(true);
    expect(previewFail.conflicts).toEqual(['src/shared.ts']);
    expect(previewFail.predictedOutcomeClassification).toBe('FAILED RECONSTRUCTION');
    expect(fs.existsSync(path.join(alphaWs, 'src', 'new-file.ts'))).toBe(false);

    // Actual reconstruct with fail-on-conflict returns 409 and writes zero files
    const failRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${session.id}/reconstruct`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({ conflictStrategy: 'fail-on-conflict' }),
      }
    );
    expect(failRes.status).toBe(409);
    expect(fs.existsSync(path.join(alphaWs, 'src', 'new-file.ts'))).toBe(false);
    expect(fs.readFileSync(path.join(alphaWs, 'src', 'shared.ts'), 'utf8')).toBe(existingContent);

    // preserve-existing keeps differing local file intact and classifies as FILTERED RECONSTRUCTION
    const preserveRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${session.id}/reconstruct`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({ conflictStrategy: 'preserve-existing' }),
      }
    );
    expect(preserveRes.status).toBe(200);
    const preserveBody = (await preserveRes.json()) as {
      verificationReport: { outcomeClassification: string; exact100PercentFaithful: boolean };
    };
    expect(preserveBody.verificationReport.outcomeClassification).toBe('FILTERED RECONSTRUCTION');
    expect(preserveBody.verificationReport.exact100PercentFaithful).toBe(false);
    expect(fs.readFileSync(path.join(alphaWs, 'src', 'shared.ts'), 'utf8')).toBe(existingContent);
    expect(fs.existsSync(path.join(alphaWs, 'src', 'new-file.ts'))).toBe(true);

    // overwrite-changed replaces differing file (with safety backup) and achieves EXACT RECONSTRUCTION
    const overwriteRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${session.id}/reconstruct`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({ conflictStrategy: 'overwrite-changed' }),
      }
    );
    expect(overwriteRes.status).toBe(200);
    const overwriteBody = (await overwriteRes.json()) as {
      backupId: string;
      verificationReport: { outcomeClassification: string; exact100PercentFaithful: boolean };
    };
    expect(overwriteBody.backupId).toBeTruthy();
    expect(overwriteBody.verificationReport.outcomeClassification).toBe('EXACT RECONSTRUCTION');
    expect(overwriteBody.verificationReport.exact100PercentFaithful).toBe(true);
    expect(fs.readFileSync(path.join(alphaWs, 'src', 'shared.ts'), 'utf8')).toBe('export const v = "incoming";\n');
  });

  it('rolls back overwritten and newly created files cleanly and deletes staging dirs on mid-transaction write failure', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-recon-rollback-'));
    const projectId = 'proj-rollback';
    const projectRoot = path.join(tmpDir, 'projects', projectId);
    const workspaceDir = path.join(projectRoot, 'workspace');
    fs.mkdirSync(path.join(workspaceDir, 'src'), { recursive: true });

    const originalExisting = 'export const state = "original-before-tx";\n';
    const existingFile = path.join(workspaceDir, 'src', 'a-existing.ts');
    const createdFile = path.join(workspaceDir, 'src', 'b-created.ts');
    fs.writeFileSync(existingFile, originalExisting, 'utf8');

    const app = express();
    let writeCalls = 0;
    let originsSaved = false;

    const realWriteAtomic = (filePath: string, data: string | Buffer) => {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, data);
      fs.renameSync(tmp, filePath);
    };

    mountProjectReconstructionRoutes(app, {
      authorize: (req, res) => {
        if (String(req.params.projectId ?? '') !== projectId) {
          res.status(404).json({ error: 'Project not found' });
          return null;
        }
        return {
          dirs: { projectId, root: projectRoot, workspace: workspaceDir },
          actorId: 'test-actor',
        };
      },
      resolveWorkspaceFile: (dirs, rawRelPath) => {
        const cleaned = rawRelPath.replace(/^\/+/, '');
        const absPath = path.resolve(dirs.workspace, cleaned);
        if (!absPath.startsWith(path.resolve(dirs.workspace) + path.sep)) {
          return { ok: false, error: 'Escapes workspace' };
        }
        return { ok: true, relPath: cleaned, absPath };
      },
      assertNoSymlinkInside: () => {},
      writeFileAtomic: (filePath, data) => {
        writeCalls++;
        if (writeCalls === 2) {
          // Simulate partial write + I/O error on the 2nd commit write
          fs.mkdirSync(path.dirname(filePath), { recursive: true });
          fs.writeFileSync(filePath, 'PARTIAL-CORRUPT');
          throw new Error('Simulated disk write failure');
        }
        realWriteAtomic(filePath, data);
      },
      writeJsonAtomic: (filePath, value) => {
        realWriteAtomic(filePath, JSON.stringify(value, null, 2));
      },
      readJsonSafe: <T,>(filePath: string): T | null => {
        try {
          return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
        } catch {
          return null;
        }
      },
      createSafetyBackup: () => ({ id: 'backup-rollback-1' }),
      loadOrigins: () => ({}),
      saveOrigins: () => {
        originsSaved = true;
      },
      appendHistory: () => {},
    });

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const port = (server.address() as AddressInfo).port;
      const url = `http://127.0.0.1:${port}`;

      const ir = buildInternalProjectIR([
        { path: 'src/a-existing.ts', bytes: utf8ToBytes('export const state = "updated-by-tx";\n') },
        { path: 'src/b-created.ts', bytes: utf8ToBytes('export const created = true;\n') },
      ]);

      const createRes = await fetch(
        `${url}/api/studio/projects/${projectId}/source/reconstruction/sessions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ir }),
        }
      );
      expect(createRes.status).toBe(201);
      const { session } = (await createRes.json()) as { session: { id: string } };

      const reconRes = await fetch(
        `${url}/api/studio/projects/${projectId}/source/reconstruction/sessions/${session.id}/reconstruct`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ conflictStrategy: 'overwrite-changed' }),
        }
      );
      expect(reconRes.status).toBe(500);
      const reconBody = (await reconRes.json()) as {
        ok: boolean;
        outcomeClassification: string;
        backupId: string;
      };
      expect(reconBody.ok).toBe(false);
      expect(reconBody.outcomeClassification).toBe('FAILED RECONSTRUCTION');
      expect(reconBody.backupId).toBe('backup-rollback-1');
      expect(originsSaved).toBe(false);

      // Overwritten file must be restored verbatim; newly created file must be removed
      expect(fs.readFileSync(existingFile, 'utf8')).toBe(originalExisting);
      expect(fs.existsSync(createdFile)).toBe(false);

      // Zero leftover staging-* directories inside session folder
      const sessionDir = path.join(projectRoot, 'reconstruction', session.id);
      const leftovers = fs.readdirSync(sessionDir).filter((name) => name.startsWith('staging-'));
      expect(leftovers).toEqual([]);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('handles destination directory collisions without EISDIR crashes and excludes nested .valdevra-data folders explicitly', async () => {
    const h = await createHarness();
    const externalDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-dir-collide-'));
    try {
      // Create external source containing a nested .valdevra-data directory
      fs.mkdirSync(path.join(externalDir, 'src'), { recursive: true });
      fs.mkdirSync(path.join(externalDir, '.valdevra-data'), { recursive: true });
      fs.writeFileSync(path.join(externalDir, 'src', 'collide.ts'), 'export const c = 1;\n', 'utf8');
      fs.writeFileSync(path.join(externalDir, '.valdevra-data', 'secret.json'), '{}', 'utf8');

      const readRes = await fetch(
        `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/read-local`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
          body: JSON.stringify({ sourcePath: externalDir }),
        }
      );
      expect(readRes.status).toBe(201);
      const readBody = (await readRes.json()) as {
        session: { id: string };
        irSummary: {
          totals: { fileCount: number };
          skippedReadErrors: Array<{ path: string; reason: string }>;
        };
      };
      expect(readBody.irSummary.totals.fileCount).toBe(1);
      expect(readBody.irSummary.skippedReadErrors.some((e) => e.path === '.valdevra-data')).toBe(true);

      // Create a directory in Alpha's workspace at the exact path where collide.ts would be written
      const alphaCollideDir = path.join(h.dataDir, 'projects', h.projectAlphaId, 'workspace', 'src', 'collide.ts');
      fs.mkdirSync(alphaCollideDir, { recursive: true });

      // Dry-run preview must report collision & block without throwing EISDIR
      const previewRes = await fetch(
        `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${readBody.session.id}/preview`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
          body: JSON.stringify({ conflictStrategy: 'preserve-existing' }),
        }
      );
      expect(previewRes.status).toBe(200);
      const previewBody = (await previewRes.json()) as {
        conflicts: string[];
        summary: { willBlock: number };
        plan: Array<{ path: string; action: string }>;
      };
      expect(previewBody.conflicts).toEqual(['src/collide.ts']);
      expect(previewBody.summary.willBlock).toBe(1);
      expect(previewBody.plan[0]?.action).toBe('block');

      // fail-on-conflict aborts cleanly with 409
      const failRes = await fetch(
        `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${readBody.session.id}/reconstruct`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
          body: JSON.stringify({ conflictStrategy: 'fail-on-conflict' }),
        }
      );
      expect(failRes.status).toBe(409);

      // preserve-existing records failed outcome honestly (no 500 EISDIR crash)
      const preserveRes = await fetch(
        `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${readBody.session.id}/reconstruct`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
          body: JSON.stringify({ conflictStrategy: 'preserve-existing' }),
        }
      );
      expect(preserveRes.status).toBe(200);
      const preserveBody = (await preserveRes.json()) as {
        verificationReport: {
          exact100PercentFaithful: boolean;
          outcomeClassification: string;
          outcomes: Array<{ path: string; status: string }>;
        };
      };
      expect(preserveBody.verificationReport.exact100PercentFaithful).toBe(false);
      expect(preserveBody.verificationReport.outcomeClassification).toBe('FAILED RECONSTRUCTION');
      expect(preserveBody.verificationReport.outcomes[0]?.status).toBe('failed');
      expect(fs.lstatSync(alphaCollideDir).isDirectory()).toBe(true);
    } finally {
      fs.rmSync(externalDir, { recursive: true, force: true });
    }
  });

  it('preserves binary PNG and UTF-8 BOM bytes losslessly across reconstruction safety backups and rollback', async () => {
    const h = await createHarness();
    const alphaWs = path.join(h.dataDir, 'projects', h.projectAlphaId, 'workspace');
    fs.mkdirSync(path.join(alphaWs, 'public'), { recursive: true });
    fs.mkdirSync(path.join(alphaWs, 'src'), { recursive: true });

    const originalPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0xff, 0xfe, 0x80, 0x91, 0xa2, 0xb3, 0xc4, 0xd5,
    ]);
    const replacementPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77,
    ]);
    const originalBom = Buffer.from([0xef, 0xbb, 0xbf, ...Buffer.from('export const ver = "orig";\r\n', 'utf8')]);
    const replacementBom = Buffer.from([0xef, 0xbb, 0xbf, ...Buffer.from('export const ver = "new";\r\n', 'utf8')]);

    fs.writeFileSync(path.join(alphaWs, 'public', 'logo.png'), originalPng);
    fs.writeFileSync(path.join(alphaWs, 'src', 'ver.ts'), originalBom);

    // Check file list and single-file read return exact byte-level SHA-256 and Base64 for binary PNG
    const listRes = await fetch(`${h.url}/api/studio/projects/${h.projectAlphaId}/source/files`, {
      headers: { Authorization: `Bearer ${h.adminToken}` },
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { files: Array<{ path: string; sha256: string }> };
    expect(listBody.files.find((f) => f.path === 'public/logo.png')?.sha256).toBe(
      sha256HexSync(new Uint8Array(originalPng))
    );

    const fileRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/file?path=public/logo.png`,
      { headers: { Authorization: `Bearer ${h.adminToken}` } }
    );
    expect(fileRes.status).toBe(200);
    const fileBody = (await fileRes.json()) as {
      file: { encoding: string; content: string; sha256: string };
    };
    expect(fileBody.file.encoding).toBe('base64');
    expect(Buffer.from(fileBody.file.content, 'base64').equals(originalPng)).toBe(true);
    expect(fileBody.file.sha256).toBe(sha256HexSync(new Uint8Array(originalPng)));

    // Attempting to overwrite a binary PNG via the text editor endpoint must be rejected (400)
    const putBinaryRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/file`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({ path: 'public/logo.png', content: fileBody.file.content }),
      }
    );
    expect(putBinaryRes.status).toBe(400);
    expect(fs.readFileSync(path.join(alphaWs, 'public', 'logo.png')).equals(originalPng)).toBe(true);

    // Reconstruct replacement PNG + BOM using overwrite-changed (triggers safety backup)
    const ir = buildInternalProjectIR([
      { path: 'public/logo.png', bytes: new Uint8Array(replacementPng), mimeType: 'image/png' },
      { path: 'src/ver.ts', bytes: new Uint8Array(replacementBom) },
    ]);
    const createRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({ ir }),
      }
    );
    expect(createRes.status).toBe(201);
    const { session } = (await createRes.json()) as { session: { id: string } };

    const reconRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${session.id}/reconstruct`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({ conflictStrategy: 'overwrite-changed' }),
      }
    );
    expect(reconRes.status).toBe(200);
    const reconBody = (await reconRes.json()) as { backupId: string };
    expect(fs.readFileSync(path.join(alphaWs, 'public', 'logo.png')).equals(replacementPng)).toBe(true);

    // Roll back to pre-reconstruction safety backup and verify EXACT original bytes restored
    const rollbackRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/backups/${reconBody.backupId}/rollback`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${h.adminToken}` },
      }
    );
    expect(rollbackRes.status).toBe(200);
    expect(fs.readFileSync(path.join(alphaWs, 'public', 'logo.png')).equals(originalPng)).toBe(true);
    expect(fs.readFileSync(path.join(alphaWs, 'src', 'ver.ts')).equals(originalBom)).toBe(true);
  });

  it('strips rejected dependencies from a UTF-8 BOM CRLF package.json while preserving BOM and CRLF', async () => {
    const h = await createHarness();
    const rawJson = JSON.stringify(
      {
        name: 'bom-strip-app',
        version: '1.0.0',
        dependencies: { react: '^19.0.0', baddep: 'file:../../escape' },
      },
      null,
      2
    ).replace(/\n/g, '\r\n') + '\r\n';
    const bomPkgBytes = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8ToBytes(rawJson)]);

    const ir = buildInternalProjectIR([{ path: 'package.json', bytes: bomPkgBytes }]);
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
      securityReport: { dependencyFindings: Array<{ packageName: string }> };
    };
    expect(created.securityReport.dependencyFindings.some((d) => d.packageName === 'baddep')).toBe(true);

    const reconRes = await fetch(
      `${h.url}/api/studio/projects/${h.projectAlphaId}/source/reconstruction/sessions/${created.session.id}/reconstruct`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({
          approvedPaths: ['package.json'],
          rejectedDependencies: ['baddep'],
          conflictStrategy: 'overwrite-changed',
        }),
      }
    );
    expect(reconRes.status).toBe(200);
    const reconBody = (await reconRes.json()) as {
      verificationReport: {
        outcomeClassification: string;
        integrityChecks: { alteredForSecurity: string[]; bomMismatches: string[] };
      };
    };
    expect(reconBody.verificationReport.outcomeClassification).toBe('MODIFIED RECONSTRUCTION');
    expect(reconBody.verificationReport.integrityChecks.alteredForSecurity).toContain('package.json');
    expect(reconBody.verificationReport.integrityChecks.bomMismatches).toEqual([]);

    const written = fs.readFileSync(
      path.join(h.dataDir, 'projects', h.projectAlphaId, 'workspace', 'package.json')
    );
    // Must still start with UTF-8 BOM bytes
    expect(written[0]).toBe(0xef);
    expect(written[1]).toBe(0xbb);
    expect(written[2]).toBe(0xbf);
    const writtenText = written.subarray(3).toString('utf8');
    expect(writtenText).toContain('\r\n');
    const parsed = JSON.parse(writtenText) as { dependencies: Record<string, string> };
    expect(parsed.dependencies.react).toBe('^19.0.0');
    expect(parsed.dependencies.baddep).toBeUndefined();
  });
});




