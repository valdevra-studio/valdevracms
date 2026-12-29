#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultRootDir = path.resolve(__dirname, '../..');

const BLOCKED_CDN_HOSTS = [
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdn.jsdelivr.net',
  'unpkg.com',
  'cdnjs.cloudflare.com',
  'cdn.tailwindcss.com',
  'ga.jspm.io',
  'esm.sh',
  'ajax.googleapis.com',
  'code.jquery.com',
];

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.playwright-cli', 'coverage']);
const SOURCE_EXTENSIONS = new Set(['.html', '.htm', '.css', '.scss', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx']);
const DIST_EXTENSIONS = new Set(['.html', '.css', '.js', '.mjs']);

const CDN_HOST_REGEX = new RegExp(
  `(?:https?:)?//(?:${BLOCKED_CDN_HOSTS.map((h) => h.replace(/\./g, '\\.')).join('|')})(?=[/"'\`\\s)>\\]}]|$)`,
  'gi'
);
const REMOTE_SCRIPT_TAG_REGEX = /<script\b[^>]*\bsrc\s*=\s*["']https?:\/\/[^"']+["'][^>]*>/gi;
const REMOTE_LINK_ASSET_REGEX = /<link\b[^>]*\brel\s*=\s*["'](?:stylesheet|preload|modulepreload|icon|shortcut icon|apple-touch-icon|preconnect|dns-prefetch)["'][^>]*\bhref\s*=\s*["']https?:\/\/[^"']+["'][^>]*>/gi;
const REMOTE_LINK_ASSET_ALT_REGEX = /<link\b[^>]*\bhref\s*=\s*["']https?:\/\/[^"']+["'][^>]*\brel\s*=\s*["'](?:stylesheet|preload|modulepreload|icon|shortcut icon|apple-touch-icon|preconnect|dns-prefetch)["'][^>]*>/gi;
const REMOTE_CSS_IMPORT_REGEX = /@import\s+(?:url\(\s*)?["']?https?:\/\/[^"'\s)]+/gi;

function isTestOrDocSource(relPath) {
  const normalized = relPath.replace(/\\/g, '/');
  if (/(?:\.test\.|\.spec\.|\/__tests__\/)/.test(normalized)) return true;
  if (normalized.startsWith('src/components/admin/docs/')) return true;
  if (normalized.startsWith('public/assets/aistudio/')) return true;
  return false;
}

function walkFiles(dirPath, extensions, rootDir, { skipTestAndDocs = false } = {}) {
  const results = [];
  if (!fs.existsSync(dirPath)) return results;

  const stack = [dirPath];
  while (stack.length > 0) {
    const current = stack.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name) && fullPath !== dirPath) continue;
        stack.push(fullPath);
        continue;
      }
      if (!entry.isFile()) continue;
      if (!extensions.has(path.extname(entry.name).toLowerCase())) continue;
      if (skipTestAndDocs && isTestOrDocSource(relPath)) continue;
      results.push({ fullPath, relPath });
    }
  }
  return results.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

function collectLineMatches(content, regex, rule, relPath) {
  const matches = [];
  regex.lastIndex = 0;
  let m;
  while ((m = regex.exec(content)) !== null) {
    const line = content.slice(0, m.index).split('\n').length;
    matches.push({
      rule,
      file: relPath,
      line,
      snippet: m[0].slice(0, 140),
    });
  }
  return matches;
}

function scanContent(content, relPath, { isDist = false } = {}) {
  const findings = [];
  findings.push(...collectLineMatches(content, CDN_HOST_REGEX, 'blocked-cdn-host', relPath));
  findings.push(...collectLineMatches(content, REMOTE_SCRIPT_TAG_REGEX, 'remote-script-tag', relPath));
  findings.push(...collectLineMatches(content, REMOTE_LINK_ASSET_REGEX, 'remote-link-asset', relPath));
  findings.push(...collectLineMatches(content, REMOTE_LINK_ASSET_ALT_REGEX, 'remote-link-asset', relPath));
  if (!isDist || relPath.endsWith('.css') || relPath.endsWith('.html')) {
    findings.push(...collectLineMatches(content, REMOTE_CSS_IMPORT_REGEX, 'remote-css-import', relPath));
  }
  // Deduplicate identical rule/file/line/snippet hits (e.g., dual link regexes)
  const seen = new Set();
  return findings.filter((f) => {
    const key = `${f.rule}|${f.file}|${f.line}|${f.snippet}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function scanResourceOrigins(rootDir = defaultRootDir, { includeDist = true } = {}) {
  const findings = [];
  let filesScanned = 0;

  const indexHtml = path.join(rootDir, 'index.html');
  if (fs.existsSync(indexHtml)) {
    filesScanned += 1;
    findings.push(...scanContent(fs.readFileSync(indexHtml, 'utf8'), 'index.html'));
  }

  for (const dirName of ['src', 'packages']) {
    const files = walkFiles(path.join(rootDir, dirName), SOURCE_EXTENSIONS, rootDir, {
      skipTestAndDocs: true,
    });
    for (const file of files) {
      filesScanned += 1;
      findings.push(...scanContent(fs.readFileSync(file.fullPath, 'utf8'), file.relPath));
    }
  }

  let distScanned = false;
  const distDir = path.join(rootDir, 'dist');
  if (includeDist && fs.existsSync(distDir)) {
    distScanned = true;
    const distFiles = walkFiles(distDir, DIST_EXTENSIONS, rootDir);
    for (const file of distFiles) {
      filesScanned += 1;
      findings.push(
        ...scanContent(fs.readFileSync(file.fullPath, 'utf8'), file.relPath, { isDist: true })
      );
    }
  }

  return {
    ok: findings.length === 0,
    filesScanned,
    distScanned,
    blockedHosts: BLOCKED_CDN_HOSTS,
    findings,
  };
}

export function checkWorkspaceLeaks(rootDir = defaultRootDir) {
  const leaks = [];
  const manifestPaths = [];

  const rootPkgPath = path.join(rootDir, 'package.json');
  if (fs.existsSync(rootPkgPath)) manifestPaths.push(rootPkgPath);

  const packagesDir = path.join(rootDir, 'packages');
  if (fs.existsSync(packagesDir)) {
    for (const entry of fs.readdirSync(packagesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (entry.name === 'cms') {
        const cmsDir = path.join(packagesDir, 'cms');
        for (const cmsEntry of fs.readdirSync(cmsDir, { withFileTypes: true })) {
          if (!cmsEntry.isDirectory()) continue;
          const pkgPath = path.join(cmsDir, cmsEntry.name, 'package.json');
          if (fs.existsSync(pkgPath)) manifestPaths.push(pkgPath);
        }
      } else {
        const pkgPath = path.join(packagesDir, entry.name, 'package.json');
        if (fs.existsSync(pkgPath)) manifestPaths.push(pkgPath);
      }
    }
  }

  const depFields = ['dependencies', 'peerDependencies', 'optionalDependencies', 'devDependencies'];
  for (const pkgPath of manifestPaths.sort()) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const relPath = path.relative(rootDir, pkgPath).replace(/\\/g, '/');
    for (const field of depFields) {
      const deps = pkg[field];
      if (!deps || typeof deps !== 'object') continue;
      for (const [name, version] of Object.entries(deps)) {
        if (typeof version === 'string' && version.startsWith('workspace:')) {
          leaks.push({ file: relPath, field, dependency: name, version });
        }
      }
    }
  }

  return {
    ok: leaks.length === 0,
    manifestsChecked: manifestPaths.length,
    leaks,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const jsonOutput = args.includes('--json');
  const includeDist = !args.includes('--no-dist');

  const origins = scanResourceOrigins(defaultRootDir, { includeDist });
  const workspaceLeaks = checkWorkspaceLeaks(defaultRootDir);
  const ok = origins.ok && workspaceLeaks.ok;

  if (jsonOutput) {
    console.log(JSON.stringify({ ok, origins, workspaceLeaks }, null, 2));
    process.exit(ok ? 0 : 1);
  }

  if (!ok) {
    console.error('Origins & workspace protocol check FAILED:');
    for (const f of origins.findings) {
      console.error(` - [${f.rule}] ${f.file}:${f.line} -> ${f.snippet}`);
    }
    for (const l of workspaceLeaks.leaks) {
      console.error(` - [workspace-leak] ${l.file} ${l.field}.${l.dependency}=${l.version}`);
    }
    process.exit(1);
  }

  console.log(
    `Origins check OK: ${origins.filesScanned} files scanned (dist: ${origins.distScanned ? 'yes' : 'no'}), 0 external CDN/font/script/style violations, ${workspaceLeaks.manifestsChecked} manifests checked, 0 workspace: leaks.`
  );
}
