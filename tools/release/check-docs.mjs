#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultRootDir = path.resolve(__dirname, '../..');

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.playwright-cli', 'coverage']);
const LEGACY_URL_REGEX = /github\.com\/valdevra\/(?:valdevracms|valdevra\.js)\b/i;
const MARKDOWN_LINK_REGEX = /\[[^\]]*\]\(([^)#\s]+)(?:#[^)]*)?\)/g;

const REQUIRED_CORE_DOCS = [
  'README.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'docs/README.md',
  'docs/API_AND_CLI_REFERENCE.md',
  'docs/VALDEVRA_STUDIO_RUNBOOK.md',
];

function walkMarkdownFiles(rootDir) {
  const results = [];
  if (!fs.existsSync(rootDir)) return results;

  const stack = [rootDir];
  while (stack.length > 0) {
    const current = stack.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        if (relPath === 'public/assets/aistudio') continue;
        stack.push(fullPath);
        continue;
      }
      if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        results.push(relPath);
      }
    }
  }
  return results.sort();
}

function listWorkspacePackageDirs(rootDir) {
  const dirs = [];
  for (const name of ['cli', 'core', 'react', 'server', 'types']) {
    const rel = `packages/${name}`;
    if (fs.existsSync(path.join(rootDir, rel, 'package.json'))) dirs.push(rel);
  }
  const cmsDir = path.join(rootDir, 'packages', 'cms');
  if (fs.existsSync(cmsDir)) {
    for (const entry of fs.readdirSync(cmsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const rel = `packages/cms/${entry.name}`;
      if (fs.existsSync(path.join(rootDir, rel, 'package.json'))) dirs.push(rel);
    }
  }
  return dirs.sort();
}

function stripFencedCodeBlocks(content) {
  return content.replace(/```[\s\S]*?```/g, '');
}

export function checkDocumentation(rootDir = defaultRootDir, { requireCoreDocs = true } = {}) {
  const markdownFiles = walkMarkdownFiles(rootDir);
  const brokenLinks = [];
  const legacyUrls = [];
  const missingCoreDocs = [];
  const missingPkgReadmes = [];
  const missingPkgRepoLinks = [];
  const missingPkgSubpaths = [];

  if (requireCoreDocs) {
    for (const rel of REQUIRED_CORE_DOCS) {
      const full = path.join(rootDir, rel);
      if (!fs.existsSync(full) || fs.statSync(full).size === 0) {
        missingCoreDocs.push(rel);
      }
    }
  }

  for (const rel of markdownFiles) {
    const fullPath = path.join(rootDir, rel);
    const raw = fs.readFileSync(fullPath, 'utf8');
    if (LEGACY_URL_REGEX.test(raw)) {
      legacyUrls.push(rel);
    }

    const prose = stripFencedCodeBlocks(raw);
    MARKDOWN_LINK_REGEX.lastIndex = 0;
    let match;
    while ((match = MARKDOWN_LINK_REGEX.exec(prose)) !== null) {
      const target = match[1].trim();
      if (!target || /^(https?:|mailto:|data:|tel:)/i.test(target)) continue;
      const resolved = path.resolve(path.dirname(fullPath), target);
      if (!fs.existsSync(resolved)) {
        brokenLinks.push({ file: rel, target });
      }
    }
  }

  const packageDirs = listWorkspacePackageDirs(rootDir);
  for (const pkgRel of packageDirs) {
    const pkgJson = JSON.parse(fs.readFileSync(path.join(rootDir, pkgRel, 'package.json'), 'utf8'));
    const readmePath = path.join(rootDir, pkgRel, 'README.md');
    if (!fs.existsSync(readmePath)) {
      missingPkgReadmes.push(pkgRel);
      continue;
    }
    const readme = fs.readFileSync(readmePath, 'utf8');
    if (!readme.includes('github.com/valdevra-studio/')) {
      missingPkgRepoLinks.push(pkgRel);
    }
    const subpaths = Object.keys(pkgJson.exports || {}).filter((key) => key !== '.' && key !== './package.json');
    const undocumented = subpaths.filter((sub) => !readme.includes(sub.replace(/^\./, '')));
    if (undocumented.length > 0) {
      missingPkgSubpaths.push({ package: pkgRel, subpaths: undocumented });
    }
  }

  const ok =
    brokenLinks.length === 0 &&
    legacyUrls.length === 0 &&
    missingCoreDocs.length === 0 &&
    missingPkgReadmes.length === 0 &&
    missingPkgRepoLinks.length === 0 &&
    missingPkgSubpaths.length === 0;

  return {
    ok,
    filesChecked: markdownFiles.length,
    packagesChecked: packageDirs.length,
    brokenLinks,
    legacyUrls,
    missingCoreDocs,
    missingPkgReadmes,
    missingPkgRepoLinks,
    missingPkgSubpaths,
  };
}

function runCli() {
  const result = checkDocumentation();
  if (!result.ok) {
    console.error('Docs check FAILED:');
    if (result.missingCoreDocs.length) console.error(' - Missing core docs:', result.missingCoreDocs);
    if (result.brokenLinks.length) console.error(' - Broken relative links:', result.brokenLinks);
    if (result.legacyUrls.length) console.error(' - Legacy repo URLs:', result.legacyUrls);
    if (result.missingPkgReadmes.length) console.error(' - Missing package READMEs:', result.missingPkgReadmes);
    if (result.missingPkgRepoLinks.length) console.error(' - Missing package repo links:', result.missingPkgRepoLinks);
    if (result.missingPkgSubpaths.length) console.error(' - Undocumented package subpaths:', result.missingPkgSubpaths);
    process.exit(1);
  }
  console.log(
    `Docs check OK: ${result.filesChecked} markdown files checked, ${result.packagesChecked} workspace packages checked, 0 broken links, 0 legacy URLs, 0 undocumented subpaths.`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli();
}
