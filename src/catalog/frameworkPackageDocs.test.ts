import assert from 'node:assert/strict';
import test from 'node:test';
import { FRAMEWORK_PACKAGES_CATALOG } from './frameworkPackagesCatalog.ts';
import {
  buildFrameworkPackageDocs,
  filterDirectoryPackagesForProject,
  findCatalogPackageByIdentifier,
  resolveProjectPackageTags,
} from './frameworkPackageDocs.ts';

test('resolveProjectPackageTags derives domain tags from blueprint, category, and isolation', () => {
  const commerceTags = resolveProjectPackageTags({
    blueprintId: 'ecommerce-store',
    category: 'Commerce',
    isolationStrategy: 'separate-schema',
  });
  assert.ok(commerceTags.includes('ecommerce'));
  assert.ok(commerceTags.includes('commerce'));
  assert.ok(commerceTags.includes('payments'));
  assert.ok(commerceTags.includes('security'));
  assert.ok(commerceTags.includes('data'));

  const editorialTags = resolveProjectPackageTags({
    blueprintId: 'editorial-review',
    category: 'Media & Publishing',
  });
  assert.ok(editorialTags.includes('editorial'));
  assert.ok(editorialTags.includes('seo'));
  assert.ok(editorialTags.includes('publishing'));

  const fallbackTags = resolveProjectPackageTags({});
  assert.ok(fallbackTags.length >= 4);
});

test('filterDirectoryPackagesForProject filters by project tags, selectedTag, search, and showAll', () => {
  const commerceTags = ['ecommerce', 'payments', 'store'];
  const fitted = filterDirectoryPackagesForProject(FRAMEWORK_PACKAGES_CATALOG, commerceTags);
  assert.ok(fitted.length > 0);
  assert.ok(fitted.length < FRAMEWORK_PACKAGES_CATALOG.length);
  assert.ok(fitted.every((entry) => entry.matchedTags.length > 0));
  assert.equal(fitted[0]!.pkg.category, 'ecommerce');

  const singleTag = filterDirectoryPackagesForProject(FRAMEWORK_PACKAGES_CATALOG, commerceTags, {
    selectedTag: 'payments',
  });
  assert.ok(singleTag.length > 0);
  assert.ok(singleTag.every((entry) => entry.allTags.includes('payments')));

  const all = filterDirectoryPackagesForProject(FRAMEWORK_PACKAGES_CATALOG, commerceTags, {
    showAll: true,
  });
  assert.equal(all.length, FRAMEWORK_PACKAGES_CATALOG.length);

  const searched = filterDirectoryPackagesForProject(FRAMEWORK_PACKAGES_CATALOG, commerceTags, {
    showAll: true,
    search: 'two-factor',
  });
  assert.ok(searched.some((entry) => entry.pkg.id === 'two-factor-authentication'));
});

test('buildFrameworkPackageDocs generates complete docs and README.md for every catalog package', () => {
  assert.ok(FRAMEWORK_PACKAGES_CATALOG.length >= 175);
  for (const pkg of FRAMEWORK_PACKAGES_CATALOG) {
    const docs = buildFrameworkPackageDocs(pkg, 'https://studio.example/api/studio/npm');
    assert.ok(docs.overview.length > 5, `missing overview for ${pkg.id}`);
    assert.ok(docs.npmrcSnippet.includes(`${pkg.scope}:registry=https://studio.example/api/studio/npm/`));
    assert.ok(docs.installNpm.includes(pkg.npmName));
    assert.ok(docs.installPnpm.includes(pkg.npmName));
    assert.ok(docs.quickStartCode.includes(pkg.npmName));
    assert.ok(docs.implementationSteps.length >= 5);
    assert.ok(docs.configFields.length >= 1);
    assert.ok(docs.securityNotes.length >= 3);
    assert.ok(docs.markdown.includes('# ' + pkg.npmName));
    assert.ok(docs.markdown.includes('## Implementation Steps'));
    assert.ok(docs.markdown.includes('## Quick Start Example'));
  }

  const relativeDocs = buildFrameworkPackageDocs(FRAMEWORK_PACKAGES_CATALOG[0]!, '/api/studio/npm');
  assert.ok(
    relativeDocs.npmrcSnippet.includes(`${FRAMEWORK_PACKAGES_CATALOG[0]!.scope}:registry=http://localhost:3000/api/studio/npm/`),
    `Expected absolute .npmrc URL, got: ${relativeDocs.npmrcSnippet}`
  );
});

test('findCatalogPackageByIdentifier matches id, npmName, canonicalNpmName, and sanitized key', () => {
  const byId = findCatalogPackageByIdentifier('valdevra--core');
  assert.equal(byId?.npmName, '@valdevra/core');

  const byCanonicalAlias = findCatalogPackageByIdentifier('@valdevra/cms-shared');
  assert.equal(byCanonicalAlias?.legacyWorkspaceName, '@valdevra-cms/shared');

  const byLegacy = findCatalogPackageByIdentifier('@valdevra-cms/projects');
  assert.equal(byLegacy?.canonicalNpmName, '@valdevra/cms-projects');

  assert.equal(findCatalogPackageByIdentifier('does-not-exist-xyz'), null);
});
