import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyResourceDomain,
  isForbiddenDestinationPath,
  validateCatalogInstallRequest,
  validateGenerationRequest,
  validateStudioCatalogPurity,
} from './projectDomainPolicy.ts';

test('classifies Studio Core strictly into studio-catalog and project assets into project-catalog', () => {
  assert.equal(classifyResourceDomain('core'), 'studio-catalog');
  assert.equal(classifyResourceDomain('core-module'), 'studio-catalog');
  assert.equal(classifyResourceDomain('studio-core'), 'studio-catalog');
  assert.equal(classifyResourceDomain('plugin'), 'project-catalog');
  assert.equal(classifyResourceDomain('theme'), 'project-catalog');
  assert.equal(classifyResourceDomain('dashboard-theme'), 'project-catalog');
  assert.equal(classifyResourceDomain('dashboard-plugin'), 'project-catalog');
  assert.equal(classifyResourceDomain('master-plugin'), 'project-catalog');
  assert.equal(classifyResourceDomain('widget'), 'project-catalog');
  assert.equal(classifyResourceDomain('framework-package'), 'project-catalog');
  assert.equal(classifyResourceDomain('nonsense'), 'unknown');
});

test('blocks installing Studio Core modules or core IDs into individual projects', () => {
  const byKind = validateCatalogInstallRequest({
    projectId: 'proj-alpha',
    kind: 'core',
    resourceId: 'valdevra-core-cache-pro',
  });
  assert.equal(byKind.ok, false);
  if (!byKind.ok) assert.equal(byKind.code, 'STUDIO_CORE_PROTECTED');

  const disguised = validateCatalogInstallRequest({
    projectId: 'proj-alpha',
    kind: 'plugin',
    resourceId: 'valdevra-core-rbac-audit-pro',
  });
  assert.equal(disguised.ok, false);
  if (!disguised.ok) assert.equal(disguised.code, 'STUDIO_CORE_PROTECTED');

  const coreModule = validateCatalogInstallRequest({
    projectId: 'proj-alpha',
    kind: 'plugin',
    resourceId: 'core-admin',
  });
  assert.equal(coreModule.ok, false);
  if (!coreModule.ok) assert.equal(coreModule.code, 'STUDIO_CORE_PROTECTED');
});

test('authorizes valid Project Catalog installation and rejects cross-project mismatch', () => {
  const ok = validateCatalogInstallRequest({
    projectId: 'proj-alpha',
    targetProjectId: 'proj-alpha',
    kind: 'plugin',
    resourceId: 'valdevra-seo-suite',
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.targetSubpath, 'plugins/valdevra-seo-suite');
  }

  const mismatch = validateCatalogInstallRequest({
    projectId: 'proj-alpha',
    targetProjectId: 'proj-beta',
    kind: 'theme',
    resourceId: 'valdevra-core-theme',
  });
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) assert.equal(mismatch.code, 'CROSS_PROJECT_DENIED');
});

test('requires explicit project context for generation and blocks Studio/Catalog destinations', () => {
  const missingProject = validateGenerationRequest({
    projectId: '',
    generationType: 'json-to-app',
  });
  assert.equal(missingProject.ok, false);
  if (!missingProject.ok) assert.equal(missingProject.code, 'INVALID_PROJECT_ID');

  const forbiddenPaths = [
    'src/core/kernel.ts',
    'src/core-plugins/foo',
    'src/catalog/plugins',
    'studio-catalog/core-admin',
    'project-catalog/plugins',
    '../other-project/src',
    '/etc/passwd',
  ];
  for (const p of forbiddenPaths) {
    assert.equal(isForbiddenDestinationPath(p), true, `Expected forbidden path: ${p}`);
    const check = validateGenerationRequest({
      projectId: 'proj-alpha',
      generationType: 'source-reconstruction',
      destinationSubpath: p,
    });
    assert.equal(check.ok, false);
    if (!check.ok) assert.equal(check.code, 'FORBIDDEN_DESTINATION');
  }

  const valid = validateGenerationRequest({
    projectId: 'proj-alpha',
    generationType: 'source-reconstruction',
    destinationSubpath: 'apps/web',
  });
  assert.equal(valid.ok, true);
});

test('validates Studio Catalog purity and detects project-asset leakage', () => {
  const clean = validateStudioCatalogPurity({
    studioFileNames: ['core-admin.tsx', 'core-content.tsx', 'core-pro.tsx', 'valdevra-core-cache-pro'],
    projectCatalogKinds: ['plugin', 'theme', 'widget', 'master-plugin', 'framework-package'],
  });
  assert.equal(clean.ok, true);
  assert.equal(clean.violations.length, 0);

  const dirty = validateStudioCatalogPurity({
    studioFileNames: ['core-admin.tsx', 'valdevra-seo-suite'],
    projectCatalogKinds: ['plugin', 'core'],
  });
  assert.equal(dirty.ok, false);
  assert.equal(dirty.violations.length, 2);
});
