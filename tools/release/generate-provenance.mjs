#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function sha256File(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function detectGitRevision() {
  if (!fs.existsSync(path.join(rootDir, '.git'))) {
    return null;
  }
  try {
    const rev = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return /^[0-9a-f]{40}$/.test(rev) ? rev : null;
  } catch {
    return null;
  }
}

function listWorkspacePackageDirs() {
  const dirs = [];
  for (const name of ['types', 'core', 'server', 'react', 'cli']) {
    const dir = path.join(rootDir, 'packages', name);
    if (fs.existsSync(path.join(dir, 'package.json'))) {
      dirs.push({ dir, group: 'framework' });
    }
  }
  const cmsRoot = path.join(rootDir, 'packages', 'cms');
  if (fs.existsSync(cmsRoot)) {
    const cmsDirs = fs
      .readdirSync(cmsRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    for (const name of cmsDirs) {
      const dir = path.join(cmsRoot, name);
      if (fs.existsSync(path.join(dir, 'package.json'))) {
        dirs.push({ dir, group: 'cms' });
      }
    }
  }
  return dirs;
}

function listDistBundles() {
  const distDir = path.join(rootDir, 'dist');
  const results = [];
  const indexHtml = path.join(distDir, 'index.html');
  if (fs.existsSync(indexHtml)) {
    results.push({
      name: 'dist/index.html',
      digest: { sha256: sha256File(indexHtml) },
      kind: 'app-entry',
    });
  }
  const assetsDir = path.join(distDir, 'assets');
  if (fs.existsSync(assetsDir)) {
    const files = fs
      .readdirSync(assetsDir, { withFileTypes: true })
      .filter((d) => d.isFile() && /\.(?:js|css)$/.test(d.name))
      .map((d) => d.name)
      .sort();
    for (const file of files) {
      const fullPath = path.join(assetsDir, file);
      results.push({
        name: `dist/assets/${file}`,
        digest: { sha256: sha256File(fullPath) },
        kind: file.endsWith('.css') ? 'app-stylesheet' : 'app-bundle',
      });
    }
  }
  return results;
}

export function generateProvenance({ includeTimestamp = true } = {}) {
  const rootPkg = readJson(path.join(rootDir, 'package.json'));
  const rootPkgSha = sha256File(path.join(rootDir, 'package.json'));
  const sbomPath = path.join(rootDir, 'dist', 'sbom.cdx.json');
  const sbomSha = sha256File(sbomPath);
  const sourceRevision = detectGitRevision();

  const workspaceSubjects = [];
  for (const { dir, group } of listWorkspacePackageDirs()) {
    const pkg = readJson(path.join(dir, 'package.json'));
    const relPath = path.relative(rootDir, dir).replace(/\\/g, '/');
    const distEntry = path.join(dir, 'dist', 'index.js');
    const distSha = sha256File(distEntry);
    const pkgSha = sha256File(path.join(dir, 'package.json'));
    workspaceSubjects.push({
      name: `${pkg.name}@${pkg.version}`,
      kind: 'workspace-package',
      group,
      artifact: `${relPath}/dist/index.js`,
      digest: distSha ? { sha256: distSha } : {},
      manifestDigest: pkgSha ? { sha256: pkgSha } : {},
    });
  }

  const distBundles = listDistBundles();
  const subject = [...workspaceSubjects, ...distBundles].sort((a, b) => a.name.localeCompare(b.name));

  const provenance = {
    _type: 'https://in-toto.io/Statement/v1',
    subject,
    predicateType: 'https://valdevra.dev/provenance/v1',
    predicate: {
      buildDefinition: {
        buildType: 'https://valdevra.dev/build-types/local-workspace/v1',
        externalParameters: {
          rootPackage: `${rootPkg.name}@${rootPkg.version}`,
          rootManifestSha256: rootPkgSha,
          nodeEngine: rootPkg.engines?.node ?? null,
        },
        resolvedDependencies: sbomSha
          ? [{ name: 'dist/sbom.cdx.json', digest: { sha256: sbomSha } }]
          : [],
      },
      runDetails: {
        builder: {
          id: 'valdevra-local-release-provenance',
          version: rootPkg.version,
          environment: {
            nodeVersion: process.version,
            platform: process.platform,
            arch: process.arch,
          },
        },
        metadata: {
          ...(includeTimestamp ? { generatedAt: new Date().toISOString() } : {}),
          sourceRevision,
          sourceRevisionAvailable: sourceRevision !== null,
          signingStatus: 'unsigned-local',
          sigstoreVerified: false,
        },
      },
    },
  };

  return {
    provenance,
    stats: {
      workspaceCount: workspaceSubjects.length,
      workspaceHashedCount: workspaceSubjects.filter((s) => Boolean(s.digest?.sha256)).length,
      distBundleCount: distBundles.length,
      totalSubjects: subject.length,
      sbomLinked: Boolean(sbomSha),
      sourceRevisionAvailable: sourceRevision !== null,
      signingStatus: 'unsigned-local',
    },
  };
}

export function validateProvenance(provenance) {
  const issues = [];
  if (provenance?._type !== 'https://in-toto.io/Statement/v1') {
    issues.push('_type must be https://in-toto.io/Statement/v1');
  }
  if (provenance?.predicateType !== 'https://valdevra.dev/provenance/v1') {
    issues.push('predicateType must be https://valdevra.dev/provenance/v1');
  }
  if (!Array.isArray(provenance?.subject) || provenance.subject.length === 0) {
    issues.push('subject array is empty');
  }

  const workspaceSubjects = (provenance?.subject ?? []).filter((s) => s.kind === 'workspace-package');
  if (workspaceSubjects.length < 25) {
    issues.push(`expected >= 25 workspace subjects, found ${workspaceSubjects.length}`);
  }
  for (const subj of workspaceSubjects) {
    if (!/^[0-9a-f]{64}$/.test(subj?.digest?.sha256 ?? '')) {
      issues.push(`missing or invalid SHA-256 digest for ${subj?.name ?? 'unknown'}`);
    }
  }

  const meta = provenance?.predicate?.runDetails?.metadata;
  if (!meta) {
    issues.push('missing predicate.runDetails.metadata');
  } else {
    if (meta.sourceRevision !== null && !/^[0-9a-f]{40}$/.test(String(meta.sourceRevision))) {
      issues.push('sourceRevision must be null or a 40-hex commit SHA');
    }
    if (meta.signingStatus === 'unsigned-local' && meta.sigstoreVerified === true) {
      issues.push('unsigned-local provenance cannot claim sigstoreVerified: true');
    }
  }

  if (JSON.stringify(provenance).includes('workspace:')) {
    issues.push('provenance must not contain workspace: protocol strings');
  }

  return issues;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const outIdx = args.indexOf('--out');
  const outPath =
    outIdx >= 0 && args[outIdx + 1]
      ? path.resolve(process.cwd(), args[outIdx + 1])
      : path.join(rootDir, 'dist', 'release-provenance.json');

  const { provenance, stats } = generateProvenance({ includeTimestamp: true });
  const issues = validateProvenance(provenance);
  if (issues.length > 0) {
    console.error(`Provenance check FAILED:\n - ${issues.join('\n - ')}`);
    process.exit(1);
  }

  if (checkOnly) {
    console.log(
      `Provenance check OK: ${stats.workspaceHashedCount}/${stats.workspaceCount} workspace packages hashed, ${stats.distBundleCount} dist bundles hashed, sbomLinked=${stats.sbomLinked}, sourceRevision=${stats.sourceRevisionAvailable ? 'present' : 'null'}, signing=${stats.signingStatus}.`
    );
  } else {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(provenance, null, 2)}\n`, 'utf8');
    console.log(
      `Wrote release provenance to ${path.relative(rootDir, outPath)} (${stats.workspaceCount} workspace packages, ${stats.distBundleCount} dist bundles, signing=${stats.signingStatus}).`
    );
  }
}
