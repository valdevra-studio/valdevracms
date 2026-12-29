import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkDocumentation } from '../release/check-docs.mjs';

test('workspace passes automated documentation integrity checks', () => {
  const result = checkDocumentation();
  assert.equal(result.ok, true, `Unexpected documentation findings: ${JSON.stringify(result)}`);
  assert.ok(result.filesChecked >= 70, `Expected >= 70 markdown files, got ${result.filesChecked}`);
  assert.equal(result.packagesChecked, 25);
});

test('checkDocumentation detects broken links, legacy URLs, missing repo links, and undocumented subpaths', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-docs-test-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'packages', 'cms', 'demo'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, 'README.md'),
      [
        '# Demo',
        'See [missing](./does-not-exist.md).',
        'Legacy: https://github.com/valdevra/valdevracms',
        '```md',
        '[ignored-code-example](./ignored-in-fence.md)',
        '```',
      ].join('\n'),
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpDir, 'packages', 'cms', 'demo', 'package.json'),
      JSON.stringify({
        name: '@valdevra-cms/demo',
        version: '1.0.0',
        exports: { '.': './dist/index.js', './helpers': './dist/helpers.js' },
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpDir, 'packages', 'cms', 'demo', 'README.md'),
      '# @valdevra-cms/demo\n\nNo repo link or subpath docs.\n',
      'utf8'
    );

    const result = checkDocumentation(tmpDir, { requireCoreDocs: false });
    assert.equal(result.ok, false);
    assert.deepEqual(result.brokenLinks, [{ file: 'README.md', target: './does-not-exist.md' }]);
    assert.deepEqual(result.legacyUrls, ['README.md']);
    assert.deepEqual(result.missingPkgRepoLinks, ['packages/cms/demo']);
    assert.deepEqual(result.missingPkgSubpaths, [
      { package: 'packages/cms/demo', subpaths: ['./helpers'] },
    ]);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
