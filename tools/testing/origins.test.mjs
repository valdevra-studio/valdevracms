import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkWorkspaceLeaks, scanResourceOrigins } from '../release/check-origins.mjs';

test('workspace passes resource-origin and workspace protocol leak checks', () => {
  const origins = scanResourceOrigins();
  assert.equal(origins.ok, true, `Unexpected origin findings: ${JSON.stringify(origins.findings)}`);
  assert.ok(origins.filesScanned > 50, 'Expected substantial source files scanned');

  const leaks = checkWorkspaceLeaks();
  assert.equal(leaks.ok, true, `Unexpected workspace leaks: ${JSON.stringify(leaks.leaks)}`);
  assert.ok(leaks.manifestsChecked >= 26, `Expected >= 26 manifests, got ${leaks.manifestsChecked}`);
});

test('scanResourceOrigins detects remote CDNs, Google Fonts, remote scripts, CSS imports, and workspace: leaks', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-origins-test-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'packages', 'core'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, 'index.html'),
      [
        '<!doctype html>',
        '<html><head>',
        '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">',
        '<script src="https://unpkg.com/example@1.0.0/index.js"></script>',
        '</head><body></body></html>',
      ].join('\n'),
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpDir, 'src', 'bad.css'),
      '@import url("https://cdn.jsdelivr.net/npm/reset.css");\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpDir, 'packages', 'core', 'package.json'),
      JSON.stringify({
        name: '@valdevra/core',
        version: '1.1.0',
        dependencies: { '@valdevra/types': 'workspace:*' },
      }),
      'utf8'
    );

    const origins = scanResourceOrigins(tmpDir, { includeDist: false });
    assert.equal(origins.ok, false);
    assert.ok(origins.findings.some((f) => f.rule === 'blocked-cdn-host' && f.file === 'index.html'));
    assert.ok(origins.findings.some((f) => f.rule === 'remote-script-tag' && f.file === 'index.html'));
    assert.ok(origins.findings.some((f) => f.rule === 'remote-link-asset' && f.file === 'index.html'));
    assert.ok(origins.findings.some((f) => f.rule === 'remote-css-import' && f.file === 'src/bad.css'));

    const leaks = checkWorkspaceLeaks(tmpDir);
    assert.equal(leaks.ok, false);
    assert.equal(leaks.leaks.length, 1);
    assert.equal(leaks.leaks[0].dependency, '@valdevra/types');
    assert.equal(leaks.leaks[0].version, 'workspace:*');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
