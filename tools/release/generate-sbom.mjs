#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function sha256File(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function toPurl(name, version) {
  const encoded = name.startsWith('@')
    ? `%40${encodeURIComponent(name.slice(1).split('/')[0])}/${encodeURIComponent(name.split('/')[1] ?? '')}`
    : encodeURIComponent(name);
  return `pkg:npm/${encoded}@${encodeURIComponent(version)}`;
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

export function generateSbom({ includeTimestamp = true } = {}) {
  const rootPkg = readJson(path.join(rootDir, 'package.json'));
  const rootPurl = toPurl(rootPkg.name, rootPkg.version);
  const workspaceDirs = listWorkspacePackageDirs();

  const componentsMap = new Map();
  const dependencyGraph = new Map();
  const workspaceNames = new Set();

  for (const { dir, group } of workspaceDirs) {
    const pkg = readJson(path.join(dir, 'package.json'));
    workspaceNames.add(pkg.name);
    const purl = toPurl(pkg.name, pkg.version);
    const distEntry = path.join(dir, 'dist', 'index.js');
    const distSha = sha256File(distEntry);
    const relPath = path.relative(rootDir, dir).replace(/\\/g, '/');

    const component = {
      type: 'library',
      'bom-ref': purl,
      name: pkg.name,
      version: pkg.version,
      purl,
      scope: 'required',
      description: pkg.description || undefined,
      licenses: pkg.license ? [{ license: { id: pkg.license } }] : undefined,
      hashes: distSha ? [{ alg: 'SHA-256', content: distSha }] : undefined,
      properties: [
        { name: 'valdevra:workspace-group', value: group },
        { name: 'valdevra:workspace-path', value: relPath },
        { name: 'valdevra:artifact', value: distSha ? `${relPath}/dist/index.js` : 'not-built' },
      ],
    };
    componentsMap.set(purl, component);

    const deps = new Set([
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.peerDependencies ?? {}),
    ]);
    dependencyGraph.set(purl, deps);
  }

  // Add external runtime & dev dependencies declared in root package.json
  const lockPath = path.join(rootDir, 'package-lock.json');
  const lockPackages = fs.existsSync(lockPath) ? readJson(lockPath).packages ?? {} : {};
  const addDeclaredDeps = (depsObj, scope) => {
    for (const [name, range] of Object.entries(depsObj ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
      if (workspaceNames.has(name)) continue;
      const lockEntry = lockPackages[`node_modules/${name}`];
      const version = lockEntry?.version || String(range).replace(/^[\^~>=<\s]+/, '') || '0.0.0';
      const purl = toPurl(name, version);
      if (componentsMap.has(purl)) continue;
      const component = {
        type: 'library',
        'bom-ref': purl,
        name,
        version,
        purl,
        scope,
        licenses: lockEntry?.license ? [{ license: { id: lockEntry.license } }] : undefined,
        properties: [
          { name: 'valdevra:workspace-group', value: scope === 'optional' ? 'dev-dependency' : 'runtime-dependency' },
          { name: 'valdevra:version-range', value: String(range) },
        ],
      };
      if (typeof lockEntry?.integrity === 'string' && lockEntry.integrity.startsWith('sha512-')) {
        const hex = Buffer.from(lockEntry.integrity.slice('sha512-'.length), 'base64').toString('hex');
        component.hashes = [{ alg: 'SHA-512', content: hex }];
      }
      componentsMap.set(purl, component);
    }
  };

  addDeclaredDeps(rootPkg.dependencies, 'required');
  addDeclaredDeps(rootPkg.devDependencies, 'optional');

  const nameToRef = new Map();
  for (const [ref, comp] of componentsMap.entries()) {
    nameToRef.set(comp.name, ref);
  }

  const rootDeps = new Set();
  for (const depName of Object.keys(rootPkg.dependencies ?? {})) {
    const depRef = nameToRef.get(depName);
    if (depRef) rootDeps.add(depRef);
  }
  const dependencies = [
    { ref: rootPurl, dependsOn: [...rootDeps].sort() },
  ];
  for (const [ref, depNames] of [...dependencyGraph.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const resolved = [...depNames].map((n) => nameToRef.get(n)).filter(Boolean).sort();
    dependencies.push({ ref, dependsOn: resolved });
  }

  const components = [...componentsMap.values()].sort((a, b) => a.name.localeCompare(b.name));
  const serialSource = components.map((c) => `${c['bom-ref']}:${c.hashes?.[0]?.content ?? ''}`).join('|');
  const deterministicUuid = crypto.createHash('sha256').update(serialSource).digest('hex');
  const serialNumber = `urn:uuid:${deterministicUuid.slice(0, 8)}-${deterministicUuid.slice(8, 12)}-5${deterministicUuid.slice(13, 16)}-a${deterministicUuid.slice(17, 20)}-${deterministicUuid.slice(20, 32)}`;

  const bom = {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    serialNumber,
    version: 1,
    metadata: {
      ...(includeTimestamp ? { timestamp: new Date().toISOString() } : {}),
      tools: [
        {
          vendor: 'Valdevra',
          name: 'valdevra-sbom-generator',
          version: rootPkg.version,
        },
      ],
      component: {
        type: 'application',
        'bom-ref': rootPurl,
        name: rootPkg.name,
        version: rootPkg.version,
        purl: rootPurl,
        description: rootPkg.description,
        licenses: rootPkg.license ? [{ license: { id: rootPkg.license } }] : undefined,
      },
    },
    components,
    dependencies,
  };

  return {
    bom,
    stats: {
      workspaceCount: workspaceNames.size,
      totalComponents: components.length,
      hashedArtifacts: components.filter((c) => Array.isArray(c.hashes) && c.hashes.length > 0).length,
      dependencyNodes: dependencies.length,
    },
  };
}

export function validateSbom(bom) {
  const issues = [];
  if (bom?.bomFormat !== 'CycloneDX') issues.push('bomFormat must be CycloneDX');
  if (bom?.specVersion !== '1.5') issues.push('specVersion must be 1.5');
  if (!bom?.metadata?.component?.name) issues.push('missing metadata.component.name');
  if (!Array.isArray(bom?.components) || bom.components.length === 0) issues.push('components array is empty');
  const workspaceComps = (bom?.components ?? []).filter((c) =>
    c.properties?.some((p) => p.name === 'valdevra:workspace-group' && (p.value === 'framework' || p.value === 'cms'))
  );
  if (workspaceComps.length < 25) issues.push(`expected >= 25 workspace packages, found ${workspaceComps.length}`);
  const missingDistHash = workspaceComps.filter((c) => !c.hashes?.some((h) => h.alg === 'SHA-256'));
  if (missingDistHash.length > 0) {
    issues.push(`missing SHA-256 dist hash for: ${missingDistHash.map((c) => c.name).join(', ')}`);
  }
  if (JSON.stringify(bom).includes('workspace:')) {
    issues.push('SBOM must not contain workspace: protocol strings');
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
      : path.join(rootDir, 'dist', 'sbom.cdx.json');

  const { bom, stats } = generateSbom({ includeTimestamp: true });
  const issues = validateSbom(bom);
  if (issues.length > 0) {
    console.error(`SBOM check FAILED:\n - ${issues.join('\n - ')}`);
    process.exit(1);
  }

  if (checkOnly) {
    console.log(
      `SBOM check OK: CycloneDX 1.5, ${stats.workspaceCount} workspace packages (${stats.hashedArtifacts} hashed), ${stats.totalComponents} total components, ${stats.dependencyNodes} dependency nodes.`
    );
  } else {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(bom, null, 2)}\n`, 'utf8');
    console.log(
      `Wrote CycloneDX 1.5 SBOM to ${path.relative(rootDir, outPath)} (${stats.workspaceCount} workspace packages, ${stats.totalComponents} components, ${stats.hashedArtifacts} hashed).`
    );
  }
}
