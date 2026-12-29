#!/usr/bin/env node
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

const steps = [
  { label: 'Dependency cycle check', cmd: 'node', args: ['tools/scripts/build-packages.mjs', '--check-cycles'] },
  { label: 'Valdevra framework alignment check', cmd: 'node', args: ['tools/scripts/sync-valdevra.mjs', 'check'] },
  { label: 'CMS package NPM readiness check', cmd: 'node', args: ['tools/release/check-readiness.mjs'] },
  { label: 'Package changelog check', cmd: 'node', args: ['tools/release/generate-changelog.mjs', '--check'] },
  { label: 'Resource-origin & workspace: leak check', cmd: 'node', args: ['tools/release/check-origins.mjs'] },
  { label: 'Documentation integrity check', cmd: 'node', args: ['tools/release/check-docs.mjs'] },
  { label: 'Generate CycloneDX 1.5 SBOM', cmd: 'node', args: ['tools/release/generate-sbom.mjs'] },
  { label: 'Validate CycloneDX 1.5 SBOM', cmd: 'node', args: ['tools/release/generate-sbom.mjs', '--check'] },
  { label: 'Generate local release provenance', cmd: 'node', args: ['tools/release/generate-provenance.mjs'] },
  { label: 'Validate local release provenance', cmd: 'node', args: ['tools/release/generate-provenance.mjs', '--check'] },
  {
    label: 'Release tool unit tests',
    cmd: 'node',
    args: ['--test', 'tools/testing/sbom.test.mjs', 'tools/testing/origins.test.mjs', 'tools/testing/provenance.test.mjs', 'tools/testing/docs.test.mjs'],
  },
];

const startedAt = Date.now();
for (let i = 0; i < steps.length; i += 1) {
  const step = steps[i];
  process.stdout.write(`[${i + 1}/${steps.length}] ${step.label}... `);
  const stepStart = Date.now();
  try {
    execFileSync(step.cmd, step.args, { cwd: rootDir, stdio: 'pipe' });
    console.log(`PASS (${Date.now() - stepStart}ms)`);
  } catch (err) {
    console.log('FAIL');
    const out = `${err?.stdout?.toString?.() ?? ''}\n${err?.stderr?.toString?.() ?? ''}`.trim();
    if (out) console.error(out);
    process.exit(1);
  }
}

console.log(`Release gate OK: ${steps.length}/${steps.length} checks passed in ${Date.now() - startedAt}ms.`);
