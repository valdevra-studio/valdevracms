import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeIntegrationPlan,
  isPathProtected,
  isSafeExtensionId,
  mergePackageJsonContent,
  normalizeSafeRelativePath,
  validateBlueprintJson,
  validateExtensionSourceBundle,
} from './projectSourceValidation';

test('normalizeSafeRelativePath blocks traversal, absolute paths, backslashes, .git, and node_modules', () => {
  assert.equal(normalizeSafeRelativePath('src/index.ts').ok, true);
  assert.equal(normalizeSafeRelativePath('./src/app/page.tsx').ok, true);
  assert.equal(normalizeSafeRelativePath('../secret.txt').ok, false);
  assert.equal(normalizeSafeRelativePath('src/../../etc/passwd').ok, false);
  assert.equal(normalizeSafeRelativePath('/etc/passwd').ok, false);
  assert.equal(normalizeSafeRelativePath('C:\\Windows\\system32').ok, false);
  assert.equal(normalizeSafeRelativePath('src\\file.ts').ok, false);
  assert.equal(normalizeSafeRelativePath('src/foo\0bar.ts').ok, false);
  assert.equal(normalizeSafeRelativePath('.git/config').ok, false);
  assert.equal(normalizeSafeRelativePath('node_modules/pkg/index.js').ok, false);
});

test('isSafeExtensionId enforces lowercase kebab-case identifiers', () => {
  assert.equal(isSafeExtensionId('acme-blog-theme'), true);
  assert.equal(isSafeExtensionId('my-plugin-v2'), true);
  assert.equal(isSafeExtensionId('../escape'), false);
  assert.equal(isSafeExtensionId('UpperCase'), false);
  assert.equal(isSafeExtensionId('a--b'), false);
});

test('validateBlueprintJson validates valid blueprint and rejects unsafe prototype keys', () => {
  const valid = validateBlueprintJson(
    JSON.stringify({
      id: 'acme-starter',
      name: 'Acme Starter',
      version: '1.2.0',
      category: 'SaaS',
      recommendedThemeId: 'valdevra-obsidian',
      requiredPluginIds: ['valdevra-core-pro'],
      defaultPages: [{ title: 'Home', slug: 'home' }],
      defaultMenus: [
        { label: 'Home', href: '/' },
        { label: 'Bad', href: 'javascript:alert(1)' },
      ],
      sourceFiles: [{ path: 'src/hero.tsx', content: 'export const Hero = () => null;\n' }],
    })
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.blueprint.id, 'acme-starter');
    assert.equal(valid.blueprint.defaultPages[0]?.slug, '/home');
    assert.equal(valid.blueprint.defaultMenus.length, 1);
    assert.equal(valid.blueprint.sourceFiles.length, 1);
    assert.equal(valid.warnings.length, 1);
  }

  const proto = validateBlueprintJson('{"name":"Bad","__proto__":{"polluted":true}}');
  assert.equal(proto.ok, false);
});

test('validateExtensionSourceBundle blocks src/core imports and flags lifecycle scripts', () => {
  const blocked = validateExtensionSourceBundle(
    'plugin',
    { id: 'bad-plugin', name: 'Bad Plugin', version: '1.0.0' },
    [{ path: 'index.ts', content: "import { kernel } from '../../../src/core/kernel';" }],
    { blockCoreImports: true }
  );
  assert.equal(blocked.ok, false);

  const ok = validateExtensionSourceBundle(
    'theme',
    {
      id: 'clean-theme',
      name: 'Clean Theme',
      version: '1.0.0',
      scripts: { postinstall: 'echo noop' },
    },
    [{ path: 'theme.json', content: '{"id":"clean-theme"}' }],
    { blockCoreImports: true }
  );
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.deepEqual(ok.lifecycleScripts, ['postinstall']);
    assert.equal(ok.warnings.length, 1);
  }
});

test('mergePackageJsonContent preserves existing dependencies and reports conflicts', () => {
  const merged = mergePackageJsonContent(
    JSON.stringify({
      name: 'proj-a',
      dependencies: { react: '^19.0.0', lodash: '^4.17.21' },
      scripts: { dev: 'vite' },
    }),
    JSON.stringify({
      name: 'incoming',
      dependencies: { react: '^18.0.0', zod: '^3.23.0' },
      devDependencies: { vitest: '^3.0.0' },
      scripts: { dev: 'evil', build: 'vite build' },
    })
  );
  assert.equal(merged.ok, true);
  if (merged.ok) {
    const deps = merged.result.merged.dependencies as Record<string, string>;
    const scripts = merged.result.merged.scripts as Record<string, string>;
    assert.equal(deps.react, '^19.0.0');
    assert.equal(deps.lodash, '^4.17.21');
    assert.equal(deps.zod, '^3.23.0');
    assert.equal(scripts.dev, 'vite');
    assert.equal(scripts.build, 'vite build');
    assert.deepEqual(merged.result.addedDependencies, ['zod@^3.23.0']);
    assert.deepEqual(merged.result.addedDevDependencies, ['vitest@^3.0.0']);
    assert.equal(merged.result.conflictingDependencies.length, 1);
  }
});

test('computeIntegrationPlan preserves existing files, respects protected paths, and merges package.json', () => {
  const existing = new Map<string, string>([
    ['src/custom.ts', 'export const keep = true;\n'],
    ['src/same.ts', 'export const same = 1;\n'],
    ['.env', 'SECRET=1\n'],
    ['package.json', JSON.stringify({ name: 'p', dependencies: { react: '^19.0.0' } }, null, 2)],
  ]);

  const plan = computeIntegrationPlan(
    existing,
    [
      { path: 'src/new.ts', content: 'export const added = true;\n' },
      { path: 'src/custom.ts', content: 'export const keep = false;\n' },
      { path: 'src/same.ts', content: 'export const same = 1;\n' },
      { path: '.env', content: 'SECRET=overwritten\n' },
      {
        path: 'package.json',
        content: JSON.stringify({ dependencies: { zod: '^3.23.0' } }),
      },
    ],
    {
      strategy: 'preserve-existing',
      mergePackageJsonDeps: true,
      blockCoreImports: true,
      protectedPaths: ['.env', '.env.*'],
    }
  );

  assert.equal(plan.summary.addCount, 1);
  assert.equal(plan.summary.conflictSkipCount, 1);
  assert.equal(plan.summary.unchangedCount, 1);
  assert.equal(plan.summary.protectedSkipCount, 1);
  assert.equal(plan.summary.mergeCount, 1);
  assert.equal(plan.summary.blockedByConflict, false);
  assert.equal(isPathProtected('.env.local', ['.env', '.env.*']), true);
  assert.equal(isPathProtected('src/app.ts', ['.env', '.env.*']), false);
});
