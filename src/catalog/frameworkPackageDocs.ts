/**
 * Pure, inert documentation generator and project-tag matcher for the
 * Valdevra Framework Packages Catalog.
 *
 * ZERO RUNTIME IMPACT:
 * - Only inspects static metadata from `frameworkPackagesCatalog.ts` and
 *   `frameworkPackages150Data.ts`.
 * - Never imports package runtimes, executes code, or mutates Studio state.
 */
import {
  PACKAGES_150_BY_ID,
  type PackageChangelogEntry,
  type PackageConfigField,
  type PackageVerificationTask,
} from './frameworkPackages150Data.ts';
import {
  FRAMEWORK_PACKAGES_CATALOG,
  VALDEVRA_ORGANIZATION_SCOPE,
  type InertFrameworkPackageSpec,
} from './frameworkPackagesCatalog.ts';

export interface ProjectTagProfileSource {
  id?: string;
  name?: string;
  category?: string;
  blueprintId?: string;
  isolationStrategy?: string;
  tags?: readonly string[];
}

export interface BlueprintTagSource {
  id?: string;
  category?: string;
  tags?: readonly string[];
}

export interface ProjectPackageFit {
  pkg: InertFrameworkPackageSpec;
  allTags: readonly string[];
  matchedTags: readonly string[];
  fitScore: number;
}

export interface FrameworkPackageDocs {
  id: string;
  npmName: string;
  canonicalNpmName: string;
  version: string;
  organization: string;
  scope: string;
  category: string;
  categoryLabel: string;
  overview: string;
  architectureNote: string;
  existingOverlapNote?: string;
  requiresApprovalReason?: string;
  hasExecutableRuntime: boolean;
  devStatus: string;
  license: string;
  frameworkRange: string;
  sdkApiVersion: string;
  tags: readonly string[];
  features: readonly string[];
  permissions: readonly string[];
  capabilities: readonly string[];
  services: readonly string[];
  events: readonly string[];
  requiredDeps: readonly string[];
  optionalDeps: readonly string[];
  configFields: readonly PackageConfigField[];
  changelog: readonly PackageChangelogEntry[];
  verificationTasks: readonly PackageVerificationTask[];
  npmrcSnippet: string;
  installNpm: string;
  installPnpm: string;
  quickStartCode: string;
  implementationSteps: readonly string[];
  securityNotes: readonly string[];
  markdown: string;
}

const CATEGORY_TO_PROJECT_TAGS: Readonly<Record<string, readonly string[]>> = {
  'valdevra-core': ['foundation', 'runtime', 'core', 'saas', 'api', 'corporate', 'editorial', 'commerce', 'blog'],
  'valdevra-cms': ['cms', 'content', 'publishing', 'editorial', 'corporate', 'blog', 'docs'],
  foundation: ['foundation', 'core', 'saas', 'corporate', 'enterprise', 'runtime'],
  ui: ['ui', 'frontend', 'design', 'corporate', 'editorial', 'commerce', 'blog', 'saas', 'docs'],
  content: ['content', 'publishing', 'editorial', 'reviews', 'blog', 'docs', 'marketing', 'corporate', 'landing'],
  identity: ['identity', 'auth', 'users', 'saas', 'commerce', 'enterprise', 'community', 'security'],
  data: ['data', 'database', 'saas', 'enterprise', 'commerce', 'analytics', 'api'],
  api: ['api', 'integrations', 'saas', 'docs', 'webhooks', 'enterprise'],
  communication: ['communication', 'notifications', 'community', 'commerce', 'saas', 'corporate', 'marketing'],
  ecommerce: ['ecommerce', 'commerce', 'store', 'products', 'payments', 'checkout'],
  business: ['business', 'crm', 'corporate', 'saas', 'enterprise', 'marketing', 'store'],
  media: ['media', 'images', 'video', 'editorial', 'reviews', 'commerce', 'products', 'blog', 'publishing'],
  'search-seo': ['seo', 'search', 'editorial', 'reviews', 'publishing', 'marketing', 'commerce', 'blog', 'docs'],
  security: ['security', 'compliance', 'enterprise', 'saas', 'commerce', 'identity', 'dedicated-db'],
  analytics: ['analytics', 'monitoring', 'marketing', 'commerce', 'saas', 'editorial', 'corporate'],
  i18n: ['i18n', 'accessibility', 'localization', 'editorial', 'commerce', 'corporate', 'blog'],
};

const BLUEPRINT_DEFAULT_TAGS: Readonly<Record<string, readonly string[]>> = {
  'editorial-review': ['editorial', 'reviews', 'publishing', 'seo', 'media', 'content', 'analytics'],
  'corporate-website': ['corporate', 'marketing', 'landing', 'seo', 'content', 'analytics', 'ui'],
  'ecommerce-store': ['ecommerce', 'commerce', 'store', 'products', 'payments', 'seo', 'media', 'analytics'],
  'saas-application': ['saas', 'docs', 'api', 'identity', 'data', 'security', 'analytics'],
  'blog-minimal': ['blog', 'publishing', 'content', 'seo', 'media', 'ui', 'i18n'],
  'social-community': ['community', 'identity', 'communication', 'media', 'ui', 'security'],
  'developer-docs': ['docs', 'api', 'search', 'content', 'ui', 'foundation'],
  'ai-engineering-studio': ['saas', 'api', 'foundation', 'data', 'security', 'analytics'],
};

function normalizeTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9@._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function resolveProjectPackageTags(
  project?: ProjectTagProfileSource | null,
  blueprint?: BlueprintTagSource | null
): string[] {
  const tags = new Set<string>();
  const add = (t: string | undefined) => {
    if (!t) return;
    const norm = normalizeTag(t);
    if (norm && norm.length >= 2) tags.add(norm);
  };

  if (project?.blueprintId) {
    const bpTags = BLUEPRINT_DEFAULT_TAGS[project.blueprintId];
    if (bpTags) {
      for (const t of bpTags) add(t);
    }
    for (const part of project.blueprintId.split(/[-_]+/)) {
      add(part);
    }
  }

  for (const t of blueprint?.tags ?? []) add(t);
  for (const t of project?.tags ?? []) add(t);

  const catText = `${project?.category ?? ''} ${blueprint?.category ?? ''}`.toLowerCase();
  if (catText.includes('commerce') || catText.includes('store') || catText.includes('shop')) {
    ['ecommerce', 'commerce', 'store', 'products', 'payments'].forEach(add);
  }
  if (catText.includes('media') || catText.includes('publish') || catText.includes('editorial')) {
    ['editorial', 'publishing', 'content', 'media', 'seo'].forEach(add);
  }
  if (catText.includes('market') || catText.includes('corporate')) {
    ['corporate', 'marketing', 'landing', 'seo', 'analytics'].forEach(add);
  }
  if (catText.includes('software') || catText.includes('saas') || catText.includes('developer') || catText.includes('engineering')) {
    ['saas', 'api', 'docs', 'foundation', 'data', 'security'].forEach(add);
  }
  if (catText.includes('social') || catText.includes('community')) {
    ['community', 'identity', 'communication', 'media'].forEach(add);
  }

  if (project?.isolationStrategy === 'dedicated-db' || project?.isolationStrategy === 'separate-schema') {
    add('security');
    add('data');
    add('dedicated-db');
  }

  if (tags.size === 0) {
    ['foundation', 'content', 'seo', 'ui', 'security', 'analytics'].forEach(add);
  }

  return Array.from(tags);
}

export function getPackageProjectTags(pkg: InertFrameworkPackageSpec): string[] {
  const tags = new Set<string>();
  const add = (t: string) => {
    const norm = normalizeTag(t);
    if (norm) tags.add(norm);
  };

  add(pkg.category);
  const mapped = CATEGORY_TO_PROJECT_TAGS[pkg.category] ?? [];
  for (const t of mapped) add(t);
  for (const t of pkg.tags) {
    if (t !== 'framework-package' && t !== VALDEVRA_ORGANIZATION_SCOPE) {
      add(t);
    }
  }
  return Array.from(tags);
}

export interface DirectoryFilterOptions {
  selectedTag?: string | null;
  search?: string;
  showAll?: boolean;
  category?: string;
}

export function filterDirectoryPackagesForProject(
  packages: readonly InertFrameworkPackageSpec[],
  projectTags: readonly string[],
  options: DirectoryFilterOptions = {}
): ProjectPackageFit[] {
  const projectTagSet = new Set(projectTags.map(normalizeTag).filter(Boolean));
  const selectedTag = options.selectedTag ? normalizeTag(options.selectedTag) : null;
  const query = (options.search ?? '').trim().toLowerCase();
  const category = options.category && options.category !== 'all' ? options.category : null;

  const results: ProjectPackageFit[] = [];

  for (const pkg of packages) {
    if (category && pkg.category !== category) continue;

    const allTags = getPackageProjectTags(pkg);
    const matchedTags = allTags.filter((t) => projectTagSet.has(t));

    if (selectedTag && selectedTag !== 'all') {
      if (!allTags.includes(selectedTag)) continue;
    } else if (!options.showAll && projectTagSet.size > 0 && matchedTags.length === 0) {
      continue;
    }

    if (query) {
      const hay = [
        pkg.name,
        pkg.npmName,
        pkg.canonicalNpmName,
        pkg.description,
        pkg.categoryLabel,
        ...allTags,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(query)) continue;
    }

    const categoryBoost = projectTagSet.has(normalizeTag(pkg.category)) ? 4 : 0;
    const runtimeBoost = pkg.hasExecutableRuntime ? 2 : 0;
    const fitScore = matchedTags.length + categoryBoost + runtimeBoost;

    results.push({ pkg, allTags, matchedTags, fitScore });
  }

  return results.sort(
    (a, b) =>
      b.fitScore - a.fitScore ||
      a.pkg.canonicalNpmName.localeCompare(b.pkg.canonicalNpmName)
  );
}

function buildQuickStartCode(
  pkg: InertFrameworkPackageSpec,
  services: readonly string[],
  events: readonly string[],
  configFields: readonly PackageConfigField[]
): string {
  const safeIdent = pkg.id
    .replace(/^valdevra(-cms)?--/, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((part, idx) =>
      idx === 0
        ? part.toLowerCase()
        : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()
    )
    .join('') || 'pkgModule';

  const serviceId = services[0] ?? `pkg:${pkg.id}`;
  const eventName = events[0] ?? `${pkg.id}:activated`;

  const configObjectLines =
    configFields.length > 0
      ? configFields.slice(0, 4).map((f) => {
          const val =
            typeof f.defaultValue === 'string'
              ? JSON.stringify(f.defaultValue)
              : String(f.defaultValue);
          return `    ${f.key}: ${val}, // ${f.label}`;
        })
      : [`    enabled: true,`, `    projectScoped: true,`];

  if (pkg.origin === 'workspace-core') {
    return `import * as ${safeIdent} from '${pkg.npmName}';

// Example: initialize inside your project entry point
console.info('Loaded runtime package:', '${pkg.npmName}', Object.keys(${safeIdent}));`;
  }

  if (pkg.origin === 'workspace-cms') {
    return `import type { ValdevraProject } from '${pkg.npmName}';

// Workspace alias: ${pkg.npmName}
// Canonical @valdevra identity: ${pkg.canonicalNpmName}
export function configureProjectModule(project: ValdevraProject) {
  return {
    projectId: project.id,
    package: '${pkg.npmName}',
    isolated: true,
  };
}`;
  }

  return `import { defineProjectPackage } from '${pkg.npmName}';

// 1. Register inside your project only (never mutates Studio or sibling projects)
export const ${safeIdent}Setup = defineProjectPackage({
  packageName: '${pkg.npmName}',
  serviceId: '${serviceId}',
  config: {
${configObjectLines.join('\n')}
  },
});

// 2. Listen for package lifecycle events on your project event bus
export function register${safeIdent.charAt(0).toUpperCase() + safeIdent.slice(1)}Hooks(bus: { on: (e: string, fn: () => void) => void }) {
  bus.on('${eventName}', () => {
    console.info('[${pkg.npmName}] ready for this project');
  });
}`;
}

function buildMarkdownGuide(docs: Omit<FrameworkPackageDocs, 'markdown'>): string {
  const lines: string[] = [
    `# ${docs.npmName}`,
    '',
    `> ${docs.overview}`,
    '',
    `- **Version:** \`${docs.version}\``,
    `- **Organization / Scope:** \`${docs.organization}\` (\`${docs.scope}\`)`,
    `- **Category:** ${docs.categoryLabel} (\`${docs.category}\`)`,
    `- **Compatibility:** Valdevra.js \`${docs.frameworkRange}\` · SDK \`${docs.sdkApiVersion}\``,
    `- **License:** ${docs.license}`,
    `- **Status:** ${docs.devStatus}${docs.hasExecutableRuntime ? ' (Executable runtime available)' : ' (Specification / inert metadata)'}`,
    '',
    '## Installation',
    '',
    'Configure the project-scoped `.npmrc` file first:',
    '',
    '```ini',
    docs.npmrcSnippet,
    '```',
    '',
    'Install into this project:',
    '',
    '```bash',
    docs.installNpm,
    `# or`,
    docs.installPnpm,
    '```',
    '',
    '## Implementation Steps',
    '',
    ...docs.implementationSteps.map((step, i) => `${i + 1}. ${step}`),
    '',
    '## Quick Start Example',
    '',
    '```ts',
    docs.quickStartCode,
    '```',
    '',
  ];

  if (docs.features.length > 0) {
    lines.push('## Features', '', ...docs.features.map((f) => `- ${f}`), '');
  }

  if (docs.configFields.length > 0) {
    lines.push(
      '## Configuration Reference',
      '',
      '| Key | Type | Default | Required | Description |',
      '| --- | --- | --- | --- | --- |',
      ...docs.configFields.map(
        (f) =>
          `| \`${f.key}\` | \`${f.type}\` | \`${String(f.defaultValue)}\` | ${f.required ? 'Yes' : 'No'} | ${f.description} |`
      ),
      ''
    );
  }

  if (docs.requiredDeps.length > 0 || docs.optionalDeps.length > 0) {
    lines.push('## Dependencies', '');
    lines.push(`- **Required:** ${docs.requiredDeps.length ? docs.requiredDeps.map((d) => `\`${d}\``).join(', ') : 'None'}`);
    lines.push(`- **Optional:** ${docs.optionalDeps.length ? docs.optionalDeps.map((d) => `\`${d}\``).join(', ') : 'None'}`);
    lines.push('');
  }

  if (docs.permissions.length > 0 || docs.services.length > 0 || docs.events.length > 0) {
    lines.push('## Contracts & Integration Surface', '');
    if (docs.permissions.length > 0) lines.push(`- **Permissions:** ${docs.permissions.map((p) => `\`${p}\``).join(', ')}`);
    if (docs.capabilities.length > 0) lines.push(`- **Capabilities:** ${docs.capabilities.map((c) => `\`${c}\``).join(', ')}`);
    if (docs.services.length > 0) lines.push(`- **Services:** ${docs.services.map((s) => `\`${s}\``).join(', ')}`);
    if (docs.events.length > 0) lines.push(`- **Events:** ${docs.events.map((e) => `\`${e}\``).join(', ')}`);
    lines.push('');
  }

  if (docs.securityNotes.length > 0) {
    lines.push('## Security & Project Isolation', '', ...docs.securityNotes.map((n) => `- ${n}`), '');
  }

  return lines.join('\n');
}

export function buildFrameworkPackageDocs(
  pkg: InertFrameworkPackageSpec,
  registryUrl = 'http://localhost:3000/api/studio/npm'
): FrameworkPackageDocs {
  const rich = PACKAGES_150_BY_ID.get(pkg.id);

  const features: readonly string[] = rich?.features ?? [
    pkg.description,
    `Official ${pkg.organization} (${pkg.scope}) package metadata`,
    'Strict project-level isolation and explicit opt-in activation',
  ];
  const permissions: readonly string[] = rich?.permissions ?? ['projects:plugins:manage'];
  const capabilities: readonly string[] = rich?.capabilities ?? [pkg.category];
  const services: readonly string[] = rich?.services ?? [`pkg:${pkg.id}`];
  const events: readonly string[] = rich?.events ?? [`${pkg.id}:activated`, `${pkg.id}:deactivated`];
  const configFields: readonly PackageConfigField[] = rich?.configFields ?? [
    {
      key: 'enabled',
      label: 'Enabled',
      type: 'boolean',
      defaultValue: false,
      required: false,
      description: 'Packages default to disabled after installation until explicitly enabled for this project.',
    },
    {
      key: 'strictIsolation',
      label: 'Strict Project Isolation',
      type: 'boolean',
      defaultValue: true,
      required: true,
      description: 'Keeps runtime configuration, storage, and secrets strictly inside this project namespace.',
    },
  ];
  const changelog: readonly PackageChangelogEntry[] = rich?.changelog ?? [
    {
      version: pkg.version,
      date: pkg.updatedAt,
      summary: pkg.documentationSummary,
    },
  ];
  const verificationTasks: readonly PackageVerificationTask[] = rich?.tasks ?? [
    { id: `${pkg.id}-metadata`, label: 'Catalog metadata registered under @valdevra', done: true },
    { id: `${pkg.id}-isolation`, label: 'Project-scoped repository & isolation verified', done: true },
  ];

  const trimmedRegistry = registryUrl.trim().replace(/\/+$/, '');
  const fallbackOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:3000';
  const cleanRegistry = /^https?:\/\//i.test(trimmedRegistry)
    ? trimmedRegistry
    : `${fallbackOrigin}${trimmedRegistry.startsWith('/') ? '' : '/'}${trimmedRegistry || 'api/studio/npm'}`;
  const npmrcSnippet = `${pkg.scope}:registry=${cleanRegistry}/\nalways-auth=true`;
  const installNpm = `npm install ${pkg.npmName}@${pkg.version}`;
  const installPnpm = `pnpm add ${pkg.npmName}@${pkg.version}`;
  const quickStartCode = buildQuickStartCode(pkg, services, events, configFields);

  const implementationSteps: string[] = [
    `Ensure the ${pkg.scope} internal repository is bound to this project (automatic when installing from Project → Packages → Directory).`,
    `Install ${pkg.npmName}@${pkg.version} into this project's isolated storage (installed DISABLED by default so nothing runs automatically).`,
    pkg.requiredDeps.length > 0
      ? `Verify required dependencies (${pkg.requiredDeps.join(', ')}) are resolved inside the internal repository (zero silent external fallback).`
      : `Confirm zero external runtime dependencies are required by this package.`,
    `Review configuration fields below and apply project-specific settings before enabling.`,
    `Explicitly click Enable inside Project → Packages → Installed (or Disabled) when ready to activate for this project only.`,
    `Import ${pkg.npmName} in your project codebase using the Quick Start snippet below and verify health in Project → Monitoring.`,
  ];

  const securityNotes: string[] = [
    'Zero automatic Studio runtime impact: listing, inspecting, or downloading never executes package code.',
    'Lifecycle scripts (preinstall/install/postinstall) are blocked by default during installation.',
    'Artifacts are verified with SHA-512 SRI integrity hashes and stored strictly inside this project namespace.',
    ...(rich?.requiresApprovalReason
      ? [`Approval required before enabling: ${rich.requiresApprovalReason}`]
      : []),
    ...(pkg.legacyWorkspaceName
      ? [`Compatibility alias: existing imports from ${pkg.legacyWorkspaceName} remain intact while canonical identity is ${pkg.canonicalNpmName}.`]
      : []),
  ];

  const baseDocs: Omit<FrameworkPackageDocs, 'markdown'> = {
    id: pkg.id,
    npmName: pkg.npmName,
    canonicalNpmName: pkg.canonicalNpmName,
    version: pkg.version,
    organization: pkg.organization,
    scope: pkg.scope,
    category: pkg.category,
    categoryLabel: pkg.categoryLabel,
    overview: pkg.description,
    architectureNote: pkg.documentationSummary,
    ...(rich?.existingOverlapNote ? { existingOverlapNote: rich.existingOverlapNote } : {}),
    ...(rich?.requiresApprovalReason ? { requiresApprovalReason: rich.requiresApprovalReason } : {}),
    hasExecutableRuntime: pkg.hasExecutableRuntime,
    devStatus: pkg.devStatus,
    license: pkg.license,
    frameworkRange: pkg.frameworkRange,
    sdkApiVersion: pkg.sdkApiVersion,
    tags: getPackageProjectTags(pkg),
    features,
    permissions,
    capabilities,
    services,
    events,
    requiredDeps: pkg.requiredDeps,
    optionalDeps: pkg.optionalDeps,
    configFields,
    changelog,
    verificationTasks,
    npmrcSnippet,
    installNpm,
    installPnpm,
    quickStartCode,
    implementationSteps,
    securityNotes,
  };

  return {
    ...baseDocs,
    markdown: buildMarkdownGuide(baseDocs),
  };
}

export function findCatalogPackageByIdentifier(
  identifier: string
): InertFrameworkPackageSpec | null {
  const needle = identifier.trim().toLowerCase();
  if (!needle) return null;
  const sanitizedKey = needle.replace(/^@/, '').replace('/', '--');
  for (const pkg of FRAMEWORK_PACKAGES_CATALOG) {
    if (
      pkg.id.toLowerCase() === needle ||
      pkg.id.toLowerCase() === sanitizedKey ||
      pkg.npmName.toLowerCase() === needle ||
      pkg.canonicalNpmName.toLowerCase() === needle ||
      pkg.name.toLowerCase() === needle
    ) {
      return pkg;
    }
  }
  return null;
}
