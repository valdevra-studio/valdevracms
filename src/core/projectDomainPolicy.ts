/**
 * Pure Domain Separation & Isolation Policy for Valdevra Studio Pro.
 *
 * Defines the strict boundaries between:
 *  1. `studio`          — Central administration platform.
 *  2. `project-catalog` — Independent repository of project-installable resources.
 *  3. `studio-catalog`  — Protected repository holding Studio Core modules ONLY.
 *  4. `project`         — Independent, isolated application environment where
 *                         installed copies and generated source live exclusively.
 */

export type ValdevraDomain = 'studio' | 'project-catalog' | 'studio-catalog' | 'project';

export type ProjectCatalogResourceKind =
  | 'plugin'
  | 'theme'
  | 'dashboard-theme'
  | 'dashboard-plugin'
  | 'master-plugin'
  | 'module'
  | 'package'
  | 'framework-package'
  | 'widget'
  | 'website-widget'
  | 'dashboard-widget'
  | 'component'
  | 'extension';

export type StudioCoreResourceKind = 'core' | 'core-module' | 'studio-core';

export type AnyResourceKind = ProjectCatalogResourceKind | StudioCoreResourceKind;

export type ProjectGenerationType =
  | 'json-to-app'
  | 'ai-generation'
  | 'plugin-generation'
  | 'theme-generation'
  | 'module-generation'
  | 'package-generation'
  | 'widget-generation'
  | 'component-generation'
  | 'source-reconstruction';

export const VALDEVRA_DOMAINS: Readonly<Record<ValdevraDomain, {
  id: ValdevraDomain;
  label: string;
  writableByProject: boolean;
  writableByCatalog: boolean;
  writableByReconstruction: boolean;
  superAdminOnly: boolean;
}>> = {
  studio: {
    id: 'studio',
    label: 'Valdevra Studio',
    writableByProject: false,
    writableByCatalog: false,
    writableByReconstruction: false,
    superAdminOnly: true,
  },
  'project-catalog': {
    id: 'project-catalog',
    label: 'Project Catalog',
    writableByProject: false,
    writableByCatalog: false,
    writableByReconstruction: false,
    superAdminOnly: false,
  },
  'studio-catalog': {
    id: 'studio-catalog',
    label: 'Studio Catalog',
    writableByProject: false,
    writableByCatalog: false,
    writableByReconstruction: false,
    superAdminOnly: true,
  },
  project: {
    id: 'project',
    label: 'Individual Project',
    writableByProject: true,
    writableByCatalog: false,
    writableByReconstruction: true,
    superAdminOnly: false,
  },
};

export const PROJECT_CATALOG_STRUCTURE: Readonly<Record<ProjectCatalogResourceKind, {
  kind: ProjectCatalogResourceKind;
  label: string;
  catalogFolder: string;
  projectInstallFolder: string;
}>> = {
  plugin: {
    kind: 'plugin',
    label: 'Plugins',
    catalogFolder: 'src/plugins',
    projectInstallFolder: 'plugins',
  },
  theme: {
    kind: 'theme',
    label: 'Themes',
    catalogFolder: 'src/themes',
    projectInstallFolder: 'themes',
  },
  'dashboard-theme': {
    kind: 'dashboard-theme',
    label: 'Dashboard Themes',
    catalogFolder: 'src/catalog/dashboard-themes',
    projectInstallFolder: 'dashboard-themes',
  },
  'dashboard-plugin': {
    kind: 'dashboard-plugin',
    label: 'Dashboard Plugins',
    catalogFolder: 'src/catalog/dashboard-plugins',
    projectInstallFolder: 'dashboard-plugins',
  },
  'master-plugin': {
    kind: 'master-plugin',
    label: 'Master Plugins',
    catalogFolder: 'src/catalog/masterPluginsCatalog.ts',
    projectInstallFolder: 'masters',
  },
  module: {
    kind: 'module',
    label: 'Modules',
    catalogFolder: 'src/modules',
    projectInstallFolder: 'modules',
  },
  package: {
    kind: 'package',
    label: 'Packages',
    catalogFolder: 'src/catalog/frameworkPackagesCatalog.ts',
    projectInstallFolder: 'packages',
  },
  'framework-package': {
    kind: 'framework-package',
    label: 'Framework Packages',
    catalogFolder: 'src/catalog/frameworkPackagesCatalog.ts',
    projectInstallFolder: 'packages',
  },
  widget: {
    kind: 'widget',
    label: 'Widgets',
    catalogFolder: 'src/catalog/widgetsCatalog.ts',
    projectInstallFolder: 'widgets',
  },
  'website-widget': {
    kind: 'website-widget',
    label: 'Website Widgets',
    catalogFolder: 'src/catalog/widgetsCatalog.ts',
    projectInstallFolder: 'widgets/website',
  },
  'dashboard-widget': {
    kind: 'dashboard-widget',
    label: 'Dashboard Widgets',
    catalogFolder: 'src/catalog/widgetsCatalog.ts',
    projectInstallFolder: 'widgets/dashboard',
  },
  component: {
    kind: 'component',
    label: 'Components',
    catalogFolder: 'src/catalog/widgetsCatalog.ts',
    projectInstallFolder: 'components',
  },
  extension: {
    kind: 'extension',
    label: 'Extensions',
    catalogFolder: 'src/plugins',
    projectInstallFolder: 'extensions',
  },
};

const STUDIO_CORE_KINDS = new Set<string>(['core', 'core-module', 'core-plugin', 'studio-core']);
const PROJECT_CATALOG_KINDS = new Set<string>(Object.keys(PROJECT_CATALOG_STRUCTURE));
const SAFE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/;

export function isStudioCoreKind(rawKind: string): boolean {
  return STUDIO_CORE_KINDS.has(rawKind.trim().toLowerCase());
}

export function isProjectCatalogKind(rawKind: string): rawKind is ProjectCatalogResourceKind {
  return PROJECT_CATALOG_KINDS.has(rawKind.trim().toLowerCase());
}

export function classifyResourceDomain(
  rawKind: string
): 'studio-catalog' | 'project-catalog' | 'unknown' {
  const normalized = rawKind.trim().toLowerCase();
  if (STUDIO_CORE_KINDS.has(normalized)) return 'studio-catalog';
  if (PROJECT_CATALOG_KINDS.has(normalized)) return 'project-catalog';
  return 'unknown';
}

export function isSafeDomainResourceId(id: string): boolean {
  if (!SAFE_ID_RE.test(id)) return false;
  if (id.includes('..') || id.includes('/') || id.includes('\\')) return false;
  return true;
}

export function resolveProjectInstallFolder(kind: ProjectCatalogResourceKind): string {
  return PROJECT_CATALOG_STRUCTURE[kind].projectInstallFolder;
}

export function isForbiddenDestinationPath(rawPath: string): boolean {
  const norm = rawPath.replace(/\\/g, '/').trim().toLowerCase();
  if (!norm) return true;
  if (norm.startsWith('/') || /^[a-z]:/i.test(norm)) return true;
  const parts = norm.split('/').filter(Boolean);
  if (parts.includes('..')) return true;
  const blockedPrefixes = [
    'src/core',
    'src/core-plugins',
    'src/modules/core-',
    'src/server',
    'src/catalog',
    'studio-catalog',
    'project-catalog',
    '.valdevra-data',
    'packages/',
    'node_modules/',
  ];
  return blockedPrefixes.some((prefix) => norm === prefix || norm.startsWith(prefix));
}

export interface InstallAuthorizationCheck {
  ok: true;
  projectId: string;
  resourceKind: ProjectCatalogResourceKind;
  resourceId: string;
  targetSubpath: string;
}

export interface PolicyRejection {
  ok: false;
  code:
    | 'STUDIO_CORE_PROTECTED'
    | 'INVALID_PROJECT_ID'
    | 'INVALID_RESOURCE_ID'
    | 'UNKNOWN_RESOURCE_KIND'
    | 'FORBIDDEN_DESTINATION'
    | 'CROSS_PROJECT_DENIED';
  error: string;
}

export function validateCatalogInstallRequest(input: {
  projectId: string;
  kind: string;
  resourceId: string;
  targetProjectId?: string;
}): InstallAuthorizationCheck | PolicyRejection {
  const projectId = input.projectId.trim();
  if (!projectId || !isSafeDomainResourceId(projectId)) {
    return {
      ok: false,
      code: 'INVALID_PROJECT_ID',
      error: 'A valid target project ID is required for installation.',
    };
  }
  if (input.targetProjectId && input.targetProjectId.trim() !== projectId) {
    return {
      ok: false,
      code: 'CROSS_PROJECT_DENIED',
      error: 'Cross-project installation is denied. Target project must match the active route.',
    };
  }
  const kind = input.kind.trim().toLowerCase();
  if (isStudioCoreKind(kind)) {
    return {
      ok: false,
      code: 'STUDIO_CORE_PROTECTED',
      error: 'Studio Core modules belong exclusively to Studio Catalog and cannot be installed into projects.',
    };
  }
  if (!isProjectCatalogKind(kind)) {
    return {
      ok: false,
      code: 'UNKNOWN_RESOURCE_KIND',
      error: `Resource kind "${input.kind}" is not registered in the Project Catalog.`,
    };
  }
  const resourceId = input.resourceId.trim();
  if (!resourceId || !isSafeDomainResourceId(resourceId)) {
    return {
      ok: false,
      code: 'INVALID_RESOURCE_ID',
      error: 'Resource ID contains invalid characters.',
    };
  }
  // Guard against Studio core IDs sneaking through under another kind
  const lowerId = resourceId.toLowerCase();
  const isProjectTheme = kind === 'theme' && lowerId === 'valdevra-core-theme';
  if (
    !isProjectTheme &&
    (lowerId.startsWith('valdevra-core-') ||
      lowerId === 'core-admin' ||
      lowerId === 'core-content' ||
      lowerId === 'core-pro')
  ) {
    return {
      ok: false,
      code: 'STUDIO_CORE_PROTECTED',
      error: `Resource "${resourceId}" is a protected Studio Core module and cannot be installed into a project.`,
    };
  }
  const folder = resolveProjectInstallFolder(kind);
  return {
    ok: true,
    projectId,
    resourceKind: kind,
    resourceId,
    targetSubpath: `${folder}/${resourceId}`,
  };
}

export function validateGenerationRequest(input: {
  projectId: string | null | undefined;
  generationType: ProjectGenerationType;
  destinationSubpath?: string;
}): { ok: true; projectId: string; destinationSubpath: string } | PolicyRejection {
  const projectId = (input.projectId ?? '').trim();
  if (!projectId || !isSafeDomainResourceId(projectId)) {
    return {
      ok: false,
      code: 'INVALID_PROJECT_ID',
      error: `Generation operation "${input.generationType}" requires an explicitly selected target project.`,
    };
  }
  const dest = (input.destinationSubpath ?? '').trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (dest && isForbiddenDestinationPath(dest)) {
    return {
      ok: false,
      code: 'FORBIDDEN_DESTINATION',
      error: `Destination "${dest}" targets a protected Studio, Catalog, or external directory and is blocked.`,
    };
  }
  return {
    ok: true,
    projectId,
    destinationSubpath: dest || 'generated',
  };
}

export function validateStudioCatalogPurity(input: {
  studioFileNames: string[];
  projectCatalogKinds: string[];
}): {
  ok: boolean;
  violations: string[];
} {
  const violations: string[] = [];
  for (const name of input.studioFileNames) {
    const lower = name.toLowerCase();
    const isCoreModule =
      lower.startsWith('core-') ||
      lower.startsWith('valdevra-core-');
    if (!isCoreModule) {
      violations.push(`Non-core entry "${name}" is not permitted inside Studio Catalog.`);
    }
  }
  for (const kind of input.projectCatalogKinds) {
    if (isStudioCoreKind(kind)) {
      violations.push(`Studio Core kind "${kind}" is not permitted inside Project Catalog.`);
    }
  }
  return {
    ok: violations.length === 0,
    violations,
  };
}
