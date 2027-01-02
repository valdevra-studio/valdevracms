import { API_VERSION } from '@cmsvaldevra/sdk';
import { FRAMEWORK_PACKAGES_CATALOG } from '@/src/catalog/frameworkPackagesCatalog';
import { MASTER_PLUGIN_CATALOG } from '@/src/catalog/masterPluginsCatalog';
import type { KernelSnapshot } from './kernel';
import { cmsRoutes } from './routes';

export interface MapSpecIdentity {
  name: string;
  shortName: string;
  version: string;
  platformIdentity: string;
  ecosystem: string;
  architectureProfile: string;
  configurationStatus: string;
  tagline: string;
  finalArchitectureIdentity: string;
}

export interface MapSpecSection {
  number: number;
  title: string;
  domain:
    | 'foundation'
    | 'platform'
    | 'extensions'
    | 'projects'
    | 'operations'
    | 'governance';
  primaryPattern: string;
  summary: string;
  adopted: string[];
  excluded: string[];
}

export interface MapOwnershipBoundary {
  id: string;
  element: string;
  role: string;
  owns: string[];
  mustNotOwn: string[];
  route?: string;
}

export interface MapStudioSubsystem {
  id: string;
  name: string;
  responsibility: string;
  route: string;
  status: 'active' | 'integrated';
  backingView: string;
}

export interface MapCoreSubsystem {
  id: string;
  name: string;
  responsibility: string;
  modulePath: string;
  status: 'active' | 'integrated';
}

export interface MapFitnessCheckResult {
  id: string;
  section: number;
  title: string;
  category: 'boundaries' | 'isolation' | 'contracts' | 'security' | 'catalog';
  status: 'pass' | 'warn' | 'fail';
  detail: string;
  metric: string;
  actionLabel?: string;
  actionHref?: string;
}

export interface MapFitnessReport {
  specVersion: string;
  evaluatedAt: string;
  totalChecks: number;
  passed: number;
  warnings: number;
  failed: number;
  scorePercent: number;
  checks: MapFitnessCheckResult[];
}

export interface MapAdrRecord {
  id: string;
  title: string;
  status: 'accepted' | 'proposed';
  sections: number[];
  context: string;
  decision: string;
  rejectedAlternatives: string[];
  consequences: string[];
}

export interface MapSbomComponent {
  id: string;
  name: string;
  canonicalName: string;
  version: string;
  license: string;
  category: string;
  scope: string;
  aliasStatus: 'canonical' | 'compatibility-alias' | 'third-party';
  checksum: string;
  requiredDepsCount: number;
  sdkApiVersion: string;
}

export interface MapSbomReport {
  format: 'Valdevra-MAP-SBOM/1.0';
  specVersion: string;
  generatedAt: string;
  totalComponents: number;
  licensedComponents: number;
  missingLicenseCount: number;
  checksumCoveragePercent: number;
  canonicalCount: number;
  compatibilityAliasCount: number;
  thirdPartyCount: number;
  licenseBreakdown: { license: string; count: number }[];
  components: MapSbomComponent[];
}

export interface MapCompatibilityLayerRow {
  id: string;
  layer: string;
  totalArtifacts: number;
  certifiedCount: number;
  quarantinedCount: number;
  sdkTarget: string;
  status: 'certified' | 'warning';
  route: string;
}

export interface MapSdkCompatibilityEntry {
  sdkApiVersion: string;
  packageCount: number;
  matchesPlatformSdk: boolean;
  examplePackages: string[];
}

export interface MapCompatibilityReport {
  platformSdkVersion: string;
  specVersion: string;
  evaluatedAt: string;
  totalArtifacts: number;
  totalCertified: number;
  totalQuarantined: number;
  layers: MapCompatibilityLayerRow[];
  sdkMatrix: MapSdkCompatibilityEntry[];
}

export interface ProjectMapLockfileEntry {
  id: string;
  scope: 'project';
  enabled: boolean;
  configured: boolean;
  hasStorage: boolean;
}

export interface ProjectMapManifest {
  $schema: string;
  format: 'Valdevra-MAP-Project/2.0';
  specVersion: string;
  platform: string;
  sdkApiVersion: string;
  project: {
    id: string;
    name: string;
    slug: string;
    status: string;
    isRootProject: boolean;
    domainStrategy: string;
    domains: { hostname: string; isPrimary: boolean; verified: boolean }[];
  };
  composition: {
    activeThemeId: string | null;
    installedThemeIds: string[];
    activeDashboardThemeId: string | null;
  };
  extensions: {
    lockfileDigest: string;
    installedCount: number;
    enabledCount: number;
    lockfile: ProjectMapLockfileEntry[];
  };
  isolation: {
    boundaryStatus: 'isolated' | 'violation';
    coreLeakCount: number;
    leakedCorePluginIds: string[];
  };
  counts: {
    entries: number;
    media: number;
    menus: number;
  };
}

export interface MapManifestValidationIssue {
  severity: 'error' | 'warning';
  field: string;
  code: string;
  message: string;
}

export interface MapManifestValidationResult {
  valid: boolean;
  errorCount: number;
  warningCount: number;
  checkedFormat: string | null;
  checkedProjectId: string | null;
  digestStatus: 'verified' | 'mismatch' | 'invalid-format' | 'unavailable';
  expectedDigest: string | null;
  actualDigest: string | null;
  issues: MapManifestValidationIssue[];
}

export interface ProjectManifestAuditRow {
  projectId: string;
  name: string;
  slug: string;
  isRootProject: boolean;
  lockfileDigest: string;
  installedCount: number;
  enabledCount: number;
  boundaryStatus: 'isolated' | 'violation';
  valid: boolean;
  errorCount: number;
  warningCount: number;
  digestStatus: MapManifestValidationResult['digestStatus'];
}

export interface ProjectManifestFleetAudit {
  specVersion: string;
  evaluatedAt: string;
  totalProjects: number;
  validProjects: number;
  invalidProjects: number;
  isolatedProjects: number;
  verifiedDigests: number;
  rows: ProjectManifestAuditRow[];
}

export type MapLicenseClassification =
  | 'permissive'
  | 'weak-copyleft'
  | 'strong-copyleft'
  | 'proprietary-or-custom'
  | 'unspecified';

export interface MapLicenseCompatibilityEntry {
  license: string;
  count: number;
  classification: MapLicenseClassification;
  compatibleWithPlatform: boolean;
  note: string;
}

export interface MapLicenseCompatibilityFinding {
  severity: 'conflict' | 'review';
  license: string;
  classification: MapLicenseClassification;
  affectedCount: number;
  samplePackages: string[];
  message: string;
}

export interface MapLicenseCompatibilityReport {
  specVersion: string;
  evaluatedAt: string;
  status: 'compatible' | 'review-required' | 'conflict';
  totalComponents: number;
  classificationCounts: Record<MapLicenseClassification, number>;
  entries: MapLicenseCompatibilityEntry[];
  findings: MapLicenseCompatibilityFinding[];
}

export interface MapDeprecationPolicyRule {
  id: string;
  title: string;
  rule: string;
}

export interface MapDeprecationEntry {
  id: string;
  legacyName: string;
  canonicalName: string;
  version: string;
  category: string;
  status: 'compatibility-alias';
  action: 'migrate-import';
  guidance: string;
}

export interface MapDeprecationMigrationReport {
  specVersion: string;
  evaluatedAt: string;
  totalAliases: number;
  policies: MapDeprecationPolicyRule[];
  entries: MapDeprecationEntry[];
}

export interface MapDependencyUnresolvedRef {
  packageName: string;
  missingDep: string;
}

export interface MapDependencyHotspot {
  name: string;
  fanIn: number;
  fanOut: number;
}

export interface MapDependencyGraphReport {
  specVersion: string;
  evaluatedAt: string;
  status: 'healthy' | 'warning' | 'cycle-detected';
  totalNodes: number;
  totalEdges: number;
  rootPackages: number;
  maxDepth: number;
  cycleCount: number;
  cycles: string[][];
  unresolvedCount: number;
  unresolvedRefs: MapDependencyUnresolvedRef[];
  topHotspots: MapDependencyHotspot[];
}

export interface MapManifestDiffEntry {
  kind: 'added' | 'removed' | 'changed';
  field: string;
  section: 'metadata' | 'project' | 'composition' | 'extensions' | 'isolation';
  baselineValue: string;
  candidateValue: string;
  message: string;
}

export interface MapManifestDiffReport {
  hasDrift: boolean;
  digestChanged: boolean;
  baselineDigest: string | null;
  candidateDigest: string | null;
  addedExtensions: string[];
  removedExtensions: string[];
  changedExtensions: string[];
  entries: MapManifestDiffEntry[];
}

export const VALDEVRA_MAP_IDENTITY: MapSpecIdentity = {
  name: 'Valdevra MAP Studio',
  shortName: 'Valdevra MAP',
  version: '2.0.0',
  platformIdentity: 'Modular Application Platform (MAP)',
  ecosystem: 'Modular Application Ecosystem',
  architectureProfile: 'Enterprise',
  configurationStatus: 'Draft',
  tagline: 'Enterprise Modular Application Platform — Control Plane, Minimal Core Kernel & Isolated Projects',
  finalArchitectureIdentity:
    'Valdevra MAP is an Enterprise Modular Application Platform built on a Microkernel, Modular, Layered, Hexagonal and Clean Architecture foundation, operating through a centralized Control Plane, a minimal shared Core Engine, an independent extension ecosystem, a declarative Theme Composition Engine and fully isolated, project-owned application environments.',
};

export const VALDEVRA_MAP_OWNERSHIP_BOUNDARIES: MapOwnershipBoundary[] = [
  {
    id: 'studio',
    element: 'Studio',
    role: 'Platform Control Plane',
    owns: [
      'Platform administration & management interfaces',
      'Project lifecycle & build/deployment orchestration',
      'Platform configuration & governance coordination',
      'Catalog, runtime, security & observability dashboards',
    ],
    mustNotOwn: [
      'Project business logic or generated application source code',
      'Project-specific runtime data or application state',
    ],
    route: cmsRoutes.admin(),
  },
  {
    id: 'core',
    element: 'Core',
    role: 'Shared Platform Infrastructure',
    owns: [
      'Minimal Core Kernel & Service Container (DI)',
      'Extension lifecycle, manifest & contract validation engines',
      'Security enforcement, capability sandboxing & event dispatch',
      'Project provisioning, isolation & observability infrastructure',
    ],
    mustNotOwn: [
      'Project-specific application functionality',
      'Shared global mutable application state',
    ],
    route: cmsRoutes.core(),
  },
  {
    id: 'catalog',
    element: 'Catalog',
    role: 'Extension Registry & Distribution',
    owns: [
      'Central extension discovery & registration metadata',
      'Signed artifact distribution & immutable release tracking',
      'Version compatibility matrices & certification metadata',
      'Separation between Studio Core Catalog & Project Catalog',
    ],
    mustNotOwn: [
      'Runtime execution of project extensions',
      'Project-specific configuration or application data',
    ],
    route: cmsRoutes.catalog('all'),
  },
  {
    id: 'plugins',
    element: 'Plugins',
    role: 'Project-Scoped Application Capabilities',
    owns: [
      'Independent reusable application capability implementations',
      'Manifest-declared capabilities, permissions & contracts',
      'Isolated settings schemas & lifecycle hooks',
    ],
    mustNotOwn: [
      'Cross-project shared mutable state',
      'Direct internal access to Studio or Core internals',
    ],
    route: cmsRoutes.catalog('plugins'),
  },
  {
    id: 'master-plugins',
    element: 'Master Plugins',
    role: 'Umbrella Extension Composition',
    owns: [
      'Organization and orchestration of multiple standard plugins',
      'Composed suite configuration & dependency coordination',
    ],
    mustNotOwn: [
      'Plugin inheritance hierarchies replacing standard plugins',
      'Hidden bypasses of capability or security gates',
    ],
    route: cmsRoutes.catalog('master-plugins'),
  },
  {
    id: 'packages',
    element: 'Packages',
    role: 'Project-Scoped Reusable Libraries',
    owns: [
      'Independently versioned reusable libraries & technical specs',
      'License metadata, SBOM entries & contract interfaces',
    ],
    mustNotOwn: [
      'Implicit global activation across unrelated projects',
      'Application-specific business ownership',
    ],
    route: cmsRoutes.catalog('framework-packages'),
  },
  {
    id: 'themes',
    element: 'Themes',
    role: 'Project-Scoped Application Composition',
    owns: [
      'Declarative application structure, layout & presentation',
      'Design-system tokens, metadata-driven & rules-driven composition',
      'Adaptive layout integration for compatible capabilities',
    ],
    mustNotOwn: [
      'Application business logic or data persistence ownership',
      'Hardcoded cross-project or Studio redirects',
    ],
    route: cmsRoutes.catalog('themes'),
  },
  {
    id: 'components',
    element: 'Components',
    role: 'Reusable Application Building Blocks',
    owns: [
      'Independent composable UI & widget building blocks',
      'Accessibility-first reusable interface contracts',
    ],
    mustNotOwn: [
      'Coupled project business rules or private server secrets',
    ],
    route: cmsRoutes.catalog('widgets'),
  },
  {
    id: 'projects',
    element: 'Projects',
    role: 'Application Ownership & Execution',
    owns: [
      'All application-specific source code & generated functionality',
      'Business logic, relational data, object storage & configuration',
      'Independent dependencies, lockfiles, backups & execution lifecycle',
    ],
    mustNotOwn: [
      'Unrestricted dependencies on other projects’ internals',
      'Writes into Studio, Core, or Catalog directories',
    ],
    route: cmsRoutes.projects(),
  },
];

export const VALDEVRA_MAP_STUDIO_SUBSYSTEMS: MapStudioSubsystem[] = [
  {
    id: 'platform-dashboard',
    name: 'Platform Administration Dashboard',
    responsibility: 'Centralized administration interface for monitoring and managing the platform.',
    route: cmsRoutes.admin(),
    status: 'active',
    backingView: 'StudioDashboardView',
  },
  {
    id: 'project-management',
    name: 'Project Management System',
    responsibility: 'Creates, configures, manages, imports, exports, and maintains independent projects.',
    route: cmsRoutes.projects(),
    status: 'active',
    backingView: 'ProjectsStudioView',
  },
  {
    id: 'catalog-management',
    name: 'Catalog Management System',
    responsibility: 'Discovers, registers, distributes, and manages extensions, packages, themes, and components.',
    route: cmsRoutes.catalog('all'),
    status: 'active',
    backingView: 'CatalogView',
  },
  {
    id: 'extension-lifecycle',
    name: 'Extension Lifecycle Administration',
    responsibility: 'Manages extension installation, activation, deactivation, updates, removal, and health.',
    route: cmsRoutes.extensions('plugins'),
    status: 'active',
    backingView: 'ExtensionsHealthView',
  },
  {
    id: 'core-engine-management',
    name: 'Core Engine Management',
    responsibility: 'Manages Core Engine versions, infrastructure components, and platform-level configurations.',
    route: cmsRoutes.core(),
    status: 'active',
    backingView: 'CoreProView',
  },
  {
    id: 'runtime-administration',
    name: 'Runtime Administration',
    responsibility: 'Configures, monitors, and manages isolated project execution environments and domains.',
    route: cmsRoutes.domains(),
    status: 'active',
    backingView: 'ProjectsStudioView',
  },
  {
    id: 'dependency-compatibility',
    name: 'Dependency & Compatibility Management',
    responsibility: 'Resolves dependencies, validates compatibility matrices, and manages dependency graphs.',
    route: cmsRoutes.core('compatibility'),
    status: 'active',
    backingView: 'CoreProView (compatibility)',
  },
  {
    id: 'security-administration',
    name: 'Central Security Administration',
    responsibility: 'Manages security policies, permissions, identities, RBAC/ABAC access control, and monitoring.',
    route: cmsRoutes.users(),
    status: 'active',
    backingView: 'RbacUsersView',
  },
  {
    id: 'build-orchestration',
    name: 'Build Orchestration',
    responsibility: 'Coordinates project builds, compilation, contract validation, and artifact generation.',
    route: cmsRoutes.api('validator'),
    status: 'integrated',
    backingView: 'DeveloperApiView (validator)',
  },
  {
    id: 'deployment-orchestration',
    name: 'Deployment Orchestration',
    responsibility: 'Coordinates deployment operations, environments, backups, and release lifecycles.',
    route: cmsRoutes.settings('backup'),
    status: 'integrated',
    backingView: 'SettingsBackupView',
  },
  {
    id: 'platform-observability',
    name: 'Platform Observability Center',
    responsibility: 'Provides platform-level structured logs, metrics, tracing, health checks, and audit logs.',
    route: cmsRoutes.health(),
    status: 'active',
    backingView: 'ExtensionsHealthView (health)',
  },
  {
    id: 'architecture-governance',
    name: 'Architecture Governance Center',
    responsibility: 'Manages ADRs, architecture standards, fitness validation, certification, and MAP v2.0.0 compliance.',
    route: cmsRoutes.architecture(),
    status: 'active',
    backingView: 'ArchitectureGovernanceView',
  },
];

export const VALDEVRA_MAP_CORE_SUBSYSTEMS: MapCoreSubsystem[] = [
  {
    id: 'kernel-bootstrap',
    name: 'Kernel and Bootstrap System',
    responsibility: 'Initializes the platform and establishes the minimum execution environment.',
    modulePath: 'src/core/kernel.ts',
    status: 'active',
  },
  {
    id: 'service-container',
    name: 'Service Container',
    responsibility: 'Provides dependency injection, service registration, and controlled service resolution.',
    modulePath: 'src/core/kernel.ts',
    status: 'active',
  },
  {
    id: 'extension-lifecycle-sys',
    name: 'Extension Registration & Lifecycle System',
    responsibility: 'Manages extension discovery, registration, activation, execution, and deactivation.',
    modulePath: 'src/core/discovery.ts',
    status: 'active',
  },
  {
    id: 'manifest-processing',
    name: 'Manifest Processing Engine',
    responsibility: 'Processes and validates manifests defining extensions, projects, and platform components.',
    modulePath: 'src/core/compliance.ts',
    status: 'active',
  },
  {
    id: 'contract-validation',
    name: 'Contract Validation Engine',
    responsibility: 'Validates architectural contracts, schemas, SDK boundaries, and compatibility requirements.',
    modulePath: 'src/core/pluginGuard.ts',
    status: 'active',
  },
  {
    id: 'dependency-resolution',
    name: 'Dependency Resolution Engine',
    responsibility: 'Resolves extension dependencies, detects cycles, and enforces semantic versioning.',
    modulePath: 'src/core/semver.ts',
    status: 'active',
  },
  {
    id: 'project-runtime',
    name: 'Project Runtime Engine',
    responsibility: 'Provides isolated execution context switching and runtime hosting for each project.',
    modulePath: 'src/core/valdevraRuntime.ts',
    status: 'active',
  },
  {
    id: 'security-enforcement',
    name: 'Security Enforcement Engine',
    responsibility: 'Enforces permissions, capability sandboxing, route protection, and conflict policies.',
    modulePath: 'src/core/coreConflictGuard.ts',
    status: 'active',
  },
  {
    id: 'event-dispatch',
    name: 'Event Dispatch Engine',
    responsibility: 'Provides standardized action/filter hook registration, dispatching, and pub-sub mechanisms.',
    modulePath: 'src/core/hooks.ts',
    status: 'active',
  },
  {
    id: 'project-provisioning',
    name: 'Project Provisioning & Isolation Engine',
    responsibility: 'Creates independent project environments, buckets, caches, and boundary policies.',
    modulePath: 'src/core/projectDomainPolicy.ts',
    status: 'active',
  },
  {
    id: 'config-interpretation',
    name: 'Configuration Interpretation Engine',
    responsibility: 'Processes declarative JSON configurations and translates them into platform instructions.',
    modulePath: 'src/core/store.ts',
    status: 'active',
  },
  {
    id: 'observability-engine',
    name: 'Observability Infrastructure Engine',
    responsibility: 'Provides shared structured logging, metrics, health checks, and audit trail hooks.',
    modulePath: 'src/core/scopedCache.ts',
    status: 'integrated',
  },
];

export const VALDEVRA_MAP_PRINCIPLES: string[] = [
  'Strict separation between platform infrastructure and application functionality.',
  'Studio operates exclusively as the platform Control Plane.',
  'Core provides shared infrastructure without owning application business logic.',
  'Catalog manages extension discovery and distribution independently of execution.',
  'Plugins remain independent, standardized, and reusable.',
  'Master plugins compose standard plugins rather than replacing them.',
  'Packages remain independently versioned and reusable.',
  'Themes operate as application composition engines rather than business logic containers.',
  'Projects own all application-specific source code and functionality.',
  'All project-specific generation occurs inside the corresponding project.',
  'Every project maintains independent dependencies, configuration, data, and execution.',
  'Extensions communicate through standardized contracts and interfaces.',
  'Composition is preferred over inheritance.',
  'JSON manifests and schemas define architectural contracts.',
  'Security and isolation boundaries are enforced by the Core Engine.',
  'Architecture remains modular, extensible, portable, and provider-agnostic.',
  'Platform and project resources remain independently manageable.',
  'Architectural governance and automated validation apply throughout the ecosystem.',
];

export const VALDEVRA_MAP_SECTIONS: MapSpecSection[] = [
  {
    number: 1,
    title: 'Platform Identity and Product Structure',
    domain: 'foundation',
    primaryPattern: 'Modular Application Platform (MAP)',
    summary: 'Defines Studio, Core, Plugins, Packages, Themes, and Projects as independent architectural elements inside a Modular Application Ecosystem.',
    adopted: ['Studio Control Plane', 'Core Infrastructure', 'Project-Scoped Plugins', 'Project-Scoped Packages', 'Project-Scoped Themes', 'Project Ownership'],
    excluded: [],
  },
  {
    number: 2,
    title: 'Overall Architecture',
    domain: 'foundation',
    primaryPattern: 'Microkernel + Modular + Layered + Hexagonal + Clean',
    summary: 'Prioritizes modularity, clear separation of responsibilities, independent components, and controlled boundary communication.',
    adopted: ['Microkernel Architecture', 'Modular Architecture', 'Layered Architecture', 'Hexagonal Architecture', 'Clean Architecture'],
    excluded: ['Microservices Architecture', 'Distributed Architecture'],
  },
  {
    number: 3,
    title: 'Studio Architecture',
    domain: 'platform',
    primaryPattern: 'Control Plane Architecture',
    summary: 'Central administration, configuration, orchestration, and lifecycle management without owning project business logic.',
    adopted: ['Control Plane Architecture', 'Modular Studio Architecture', 'Workspace-Based Architecture', 'Extensible Studio Architecture'],
    excluded: ['Multi-User Collaboration'],
  },
  {
    number: 4,
    title: 'Catalog Architecture',
    domain: 'platform',
    primaryPattern: 'Central Extension Registry Architecture',
    summary: 'Standardized discovery and distribution for plugins, master plugins, packages, themes, and reusable components as verifiable artifacts.',
    adopted: ['Central Extension Registry', 'Private Registry', 'Signed Package Distribution', 'Immutable Releases'],
    excluded: ['Federated Registry Architecture'],
  },
  {
    number: 5,
    title: 'Core Engine Architecture',
    domain: 'platform',
    primaryPattern: 'Minimal Core Kernel Architecture',
    summary: 'Provides shared initialization, DI, middleware, lifecycle, and contract enforcement without owning project functionality.',
    adopted: ['Minimal Core Kernel', 'Service Registry', 'Dependency Injection', 'Middleware Pipeline', 'Extension Lifecycle Manager', 'Controlled Dynamic Extension Loading'],
    excluded: ['Shared Global Mutable State'],
  },
  {
    number: 6,
    title: 'VMS and Contract Architecture',
    domain: 'platform',
    primaryPattern: 'Manifest-Driven & Contract-First Architecture',
    summary: 'All extensions and projects use standardized JSON manifests, schema contracts, semantic versioning, and certification rules.',
    adopted: ['Manifest-Driven Architecture', 'JSON Schema Contracts', 'Contract-First Architecture', 'Semantic Versioning', 'Compatibility Matrix', 'Extension Certification'],
    excluded: [],
  },
  {
    number: 7,
    title: 'Extension Architecture',
    domain: 'extensions',
    primaryPattern: 'Independent Extension Composition',
    summary: 'Standard plugins, master umbrella suites, core modules, packages, and reusable components communicating via contracts rather than inheritance.',
    adopted: ['Independent Standard Plugins', 'Master Plugin Umbrella Architecture', 'Core Module Architecture', 'Independent Package Architecture', 'Reusable Component Architecture', 'Capability-Based Extensions', 'Composition Over Inheritance'],
    excluded: ['Plugin Inheritance'],
  },
  {
    number: 8,
    title: 'Theme Engine Architecture',
    domain: 'extensions',
    primaryPattern: 'Application Composition Engine Architecture',
    summary: 'Declarative layout, presentation, visual tokens, and metadata/rules-driven composition without owning application business logic.',
    adopted: ['Application Composition Engine', 'Declarative Theme Architecture', 'Metadata-Driven Composition', 'Adaptive Application Architecture', 'Layout and Presentation Engine', 'Rules-Driven Composition'],
    excluded: [],
  },
  {
    number: 9,
    title: 'Project Architecture',
    domain: 'projects',
    primaryPattern: 'Independent Project Architecture',
    summary: 'Every project has its own source code, manifest, dependencies, configuration, data, and execution lifecycle with restricted cross-project dependencies.',
    adopted: ['Independent Project Boundaries', 'Project Manifest Architecture', 'Modular Project Architecture', 'Optional Project Templates', 'Multi-Project Management'],
    excluded: ['Unrestricted Cross-Project Dependencies'],
  },
  {
    number: 10,
    title: 'Application and Domain Architecture',
    domain: 'projects',
    primaryPattern: 'DDD + Modular Monolith + Vertical Slice',
    summary: 'Organizes application capabilities by clear domain boundaries, internal modules, vertical slices, and composable components.',
    adopted: ['Domain-Driven Design', 'Modular Monolith Architecture', 'Vertical Slice Architecture', 'Component-Based Application Architecture'],
    excluded: ['MVC', 'CQRS', 'Micro-Frontend Architecture', 'Event Sourcing'],
  },
  {
    number: 11,
    title: 'Communication and Integration Architecture',
    domain: 'platform',
    primaryPattern: 'API-First Architecture',
    summary: 'Standardized REST APIs, typed service contracts, event-driven pub-sub, and webhooks for internal and external integrations.',
    adopted: ['REST APIs', 'Typed Service Contracts', 'Event-Driven Architecture', 'Publish-Subscribe', 'Webhooks'],
    excluded: ['GraphQL', 'gRPC'],
  },
  {
    number: 12,
    title: 'Data and Storage Architecture',
    domain: 'projects',
    primaryPattern: 'Domain-Owned & Project-Isolated Data',
    summary: 'Standardized database adapters over relational databases and object storage respecting strict domain ownership and project isolation.',
    adopted: ['Domain-Owned Data', 'Project-Isolated Data', 'Database Adapter Architecture', 'Relational Database', 'Object Storage'],
    excluded: ['Document Database Architecture', 'Polyglot Persistence'],
  },
  {
    number: 13,
    title: 'Security and Identity Architecture',
    domain: 'operations',
    primaryPattern: 'Zero-Trust Security Architecture',
    summary: 'Explicitly granted least-privilege permissions, capability sandboxing, RBAC/ABAC, centralized secrets, and signed packages.',
    adopted: ['Zero-Trust Security', 'Least Privilege', 'Capability-Based Security', 'Role-Based Access Control', 'Attribute-Based Access Control', 'Extension Sandboxing', 'Centralized Secrets Management', 'Code and Package Signing'],
    excluded: [],
  },
  {
    number: 14,
    title: 'Runtime and Execution Architecture',
    domain: 'operations',
    primaryPattern: 'Project-Scoped Runtime Architecture',
    summary: 'Independently managed execution environments with runtime adapters, process isolation, hot reload, and resource quotas.',
    adopted: ['Project-Scoped Runtime', 'Multi-Runtime Adapters', 'Process Isolation', 'Native Runtime', 'Development Hot Reload', 'Runtime Resource Quotas'],
    excluded: ['Container Runtime', 'WebAssembly Runtime'],
  },
  {
    number: 15,
    title: 'Frontend and Interface Architecture',
    domain: 'extensions',
    primaryPattern: 'Headless Architecture',
    summary: 'Design-system driven, reactive, component-based client-side UI with accessibility-first standards separated from business logic.',
    adopted: ['Headless Architecture', 'Design System', 'Reactive UI Architecture', 'Component-Based UI', 'Client-Side Rendering', 'Accessibility-First Architecture'],
    excluded: ['Server-Side Rendering', 'Hybrid Rendering'],
  },
  {
    number: 16,
    title: 'Configuration and Code Generation Architecture',
    domain: 'projects',
    primaryPattern: 'Declarative Configuration & Code Generation',
    summary: 'Schema-validated JSON project definitions, runtime interpretation, and build-time compilation generating code exclusively inside the target project.',
    adopted: ['Declarative Configuration', 'Schema-Validated Configuration', 'JSON-Based Project Definitions', 'Code Generation Engine', 'Runtime Configuration Interpreter', 'Build-Time Compilation', 'Configuration Versioning', 'Template-Based Generation'],
    excluded: [],
  },
  {
    number: 17,
    title: 'Build and Delivery Architecture',
    domain: 'operations',
    primaryPattern: 'Monorepo + Independently Versioned Packages',
    summary: 'Centralized platform monorepo delivering independently versioned, reproducible, incrementally built artifacts via CI/CD.',
    adopted: ['Monorepo for Platform Development', 'Independently Versioned Packages', 'Reproducible Builds', 'Incremental Build System', 'CI/CD', 'Artifact-Based Deployment'],
    excluded: ['GitOps'],
  },
  {
    number: 18,
    title: 'Testing and Quality Architecture',
    domain: 'operations',
    primaryPattern: 'Test Pyramid Architecture',
    summary: 'Unit, integration, contract, E2E, automated security, fuzz, and performance testing applied independently to each architectural layer.',
    adopted: ['Test Pyramid', 'Unit Testing', 'Integration Testing', 'Contract Testing', 'End-to-End Testing', 'Automated Security Testing', 'Fuzz Testing', 'Performance and Load Testing'],
    excluded: [],
  },
  {
    number: 19,
    title: 'Observability and Operations Architecture',
    domain: 'operations',
    primaryPattern: 'OpenTelemetry Foundation',
    summary: 'Unified structured logging, distributed tracing, metrics, health checks, audit logging, and SLO alerting across platform and projects.',
    adopted: ['OpenTelemetry', 'Structured Logging', 'Distributed Tracing', 'Metrics and Monitoring', 'Health Checks', 'Audit Logging', 'Alerting and SLOs'],
    excluded: [],
  },
  {
    number: 20,
    title: 'Infrastructure and Resource Ownership',
    domain: 'operations',
    primaryPattern: 'User-Controlled Project Resources',
    summary: 'Local-first, self-hosted, portable infrastructure decoupled behind standardized infrastructure adapters.',
    adopted: ['User-Controlled Project Resources', 'Local-First Architecture', 'Self-Hosted Deployment', 'Portable Infrastructure', 'Infrastructure Adapters'],
    excluded: ['Cloud Infrastructure', 'Edge Computing'],
  },
  {
    number: 21,
    title: 'AI and Automation Architecture',
    domain: 'extensions',
    primaryPattern: 'Provider-Agnostic AI Architecture',
    summary: 'Model abstraction layer, specialized agents, multi-agent orchestration, tool permissions, human-in-the-loop approvals, RAG, and evaluation.',
    adopted: ['Provider-Agnostic AI', 'AI Model Abstraction Layer', 'Specialized Agent Architecture', 'Multi-Agent Orchestration', 'Tool-Based Agent Permissions', 'Human-in-the-Loop', 'Retrieval-Augmented Generation', 'AI Evaluation Framework'],
    excluded: [],
  },
  {
    number: 22,
    title: 'Governance and Lifecycle Architecture',
    domain: 'governance',
    primaryPattern: 'Formal Architecture Governance',
    summary: 'ADRs, continuous architecture fitness functions, deprecation/migration policies, supply chain governance, certification, and versioned docs.',
    adopted: ['Architecture Decision Records', 'Architecture Governance', 'Architecture Fitness Functions', 'Deprecation and Migration Policy', 'Software Supply Chain Governance', 'Extension Certification', 'Technical Debt Management', 'Versioned Architecture Documentation'],
    excluded: [],
  },
  {
    number: 23,
    title: 'Backup, Recovery and Continuity Architecture',
    domain: 'operations',
    primaryPattern: 'Project-Level Backup and Recovery',
    summary: 'Independent immutable project backups, versioned snapshots, restore verification, and disaster recovery runbooks.',
    adopted: ['Project-Level Backups', 'Restore Verification', 'Disaster Recovery', 'Versioned Snapshots', 'Immutable Backups'],
    excluded: ['Cross-Region Replication'],
  },
  {
    number: 24,
    title: 'Extensibility and Interoperability Architecture',
    domain: 'extensions',
    primaryPattern: 'Open Extension Architecture',
    summary: 'Documented open extension interfaces, adapter architecture, protocol-neutral integration, standard import/export, and web standards.',
    adopted: ['Open Extension Interfaces', 'Adapter Architecture', 'Protocol-Neutral Integration', 'Standard Import and Export', 'Web Standards Compatibility'],
    excluded: ['Federated Integration'],
  },
  {
    number: 25,
    title: 'Scalability and Resilience Architecture',
    domain: 'operations',
    primaryPattern: 'Scalability & Resilience Architecture',
    summary: 'Stateless horizontal/vertical scaling, layered caching, backpressure queues, bulkhead isolation, and circuit breakers.',
    adopted: ['Horizontal Scaling', 'Vertical Scaling', 'Stateless Service Design', 'Layered Caching', 'Backpressure and Queue Limits', 'Bulkhead Isolation', 'Circuit Breakers'],
    excluded: ['Multi-Region Architecture'],
  },
  {
    number: 26,
    title: 'Internationalization and Accessibility Architecture',
    domain: 'extensions',
    primaryPattern: 'i18n, l10n, RTL & WCAG Compliance',
    summary: 'Multi-language localization, right-to-left layouts, timezone-aware dates, and WCAG accessibility compliance.',
    adopted: ['Internationalization Architecture', 'Localization Architecture', 'Right-to-Left Interface Support', 'Timezone-Aware Architecture', 'WCAG Accessibility Compliance'],
    excluded: ['Multi-Currency Support'],
  },
  {
    number: 27,
    title: 'Licensing and Commercial Governance',
    domain: 'governance',
    primaryPattern: 'Software Licensing & Compliance Governance',
    summary: 'Tracks license metadata, Software Bill of Materials (SBOM), and dependency license compatibility validation.',
    adopted: ['License Metadata', 'Software Bill of Materials', 'License Compatibility Validation'],
    excluded: ['Commercial Extension Support', 'Feature Entitlement Architecture'],
  },
  {
    number: 28,
    title: 'Architectural Ownership and Boundaries',
    domain: 'governance',
    primaryPattern: 'Explicit Ownership Boundaries',
    summary: 'Separates platform infrastructure from project-owned application functionality across Studio, Core, Extensions, Packages, Themes, and Projects.',
    adopted: ['Platform and Project Separation', 'Project-Owned Application Functionality', 'Studio Control Plane', 'Core Infrastructure Ownership', 'Independent Extension Ownership', 'Enforced Architectural Boundaries'],
    excluded: [],
  },
  {
    number: 29,
    title: 'Studio and Control Plane Subsystems',
    domain: 'platform',
    primaryPattern: '12 Modular Control Plane Subsystems',
    summary: 'Enumerates the twelve independent administration subsystems that compose Valdevra MAP Studio.',
    adopted: ['Platform Dashboard', 'Project Management', 'Catalog Management', 'Extension Lifecycle', 'Core Management', 'Runtime Admin', 'Dependency & Compatibility', 'Security Admin', 'Build Orchestration', 'Deployment Orchestration', 'Observability Center', 'Architecture Governance'],
    excluded: [],
  },
  {
    number: 30,
    title: 'Core Engine Subsystem Architecture',
    domain: 'platform',
    primaryPattern: '12 Core Infrastructure Subsystems',
    summary: 'Enumerates the twelve independent infrastructure engines comprising the Valdevra MAP Core Engine.',
    adopted: ['Kernel & Bootstrap', 'Service Container', 'Extension Lifecycle', 'Manifest Engine', 'Contract Validator', 'Dependency Resolver', 'Project Runtime', 'Security Engine', 'Event Dispatch', 'Project Provisioning', 'Config Interpreter', 'Observability Engine'],
    excluded: [],
  },
  {
    number: 31,
    title: 'Extension Packaging and Installation',
    domain: 'extensions',
    primaryPattern: 'Independent Artifact Distribution',
    summary: 'Project-scoped atomic installation, dependency graphs, extension lockfiles, integrity verification, compatibility checks, and rollback.',
    adopted: ['Independent Extension Artifacts', 'Project-Scoped Installation', 'Extension Dependency Graph', 'Project Extension Lockfile', 'Atomic Installation & Updates', 'Extension Rollback', 'Artifact Integrity Verification', 'Compatibility Enforcement'],
    excluded: [],
  },
  {
    number: 32,
    title: 'Project Lifecycle and Source Ownership',
    domain: 'projects',
    primaryPattern: 'Independent Provisioning & Lifecycle',
    summary: 'Ensures generated source code lives strictly inside its target project with independent manifests, dependencies, exports, and restoration.',
    adopted: ['Independent Project Provisioning', 'Project-Owned Source Code', 'Project-Scoped Code Generation', 'Project Manifest Validation', 'Project Dependency Isolation', 'Project Lifecycle Management', 'Independent Export & Portability', 'Independent Restoration'],
    excluded: [],
  },
  {
    number: 33,
    title: 'Global Architectural Ownership Policy',
    domain: 'governance',
    primaryPattern: 'Ecosystem Ownership Matrix',
    summary: 'Establishes the authoritative 9-layer ownership policy covering Studio, Core, Catalog, Plugins, Master Plugins, Packages, Themes, Components, and Projects.',
    adopted: ['Studio', 'Core', 'Catalog', 'Plugins', 'Master Plugins', 'Packages', 'Themes', 'Components', 'Projects'],
    excluded: [],
  },
  {
    number: 34,
    title: 'Fundamental Architectural Principles',
    domain: 'governance',
    primaryPattern: '18 Governing Principles',
    summary: 'Codifies the non-negotiable architectural invariants enforced across the Valdevra MAP ecosystem.',
    adopted: ['18 Fundamental Architectural Principles', 'Composition Over Inheritance', 'Manifest-First Contracts', 'Core-Enforced Security'],
    excluded: [],
  },
];

export const VALDEVRA_MAP_ADRS: MapAdrRecord[] = [
  {
    id: 'ADR-001',
    title: 'Microkernel & Modular Monolith Over Microservices',
    status: 'accepted',
    sections: [2, 10],
    context: 'Valdevra MAP requires predictable local-first execution, strong architectural boundaries, and low operational overhead for self-hosted deployments.',
    decision: 'Adopt Microkernel, Modular, Layered, Hexagonal, and Clean Architecture patterns combined with Modular Monolith and Vertical Slice application organization.',
    rejectedAlternatives: ['Microservices Architecture', 'Distributed Architecture', 'Micro-Frontend Architecture'],
    consequences: ['Simplified deployment and atomic releases', 'Strict internal module boundaries enforced by contracts and fitness functions'],
  },
  {
    id: 'ADR-002',
    title: 'Central Controlled Extension Registry Over Federation',
    status: 'accepted',
    sections: [4, 31],
    context: 'Enterprise platforms must guarantee extension provenance, reproducible lockfiles, and signed package distribution.',
    decision: 'Operate a Central Extension Registry with private registry support, signed artifacts, checksums, and immutable releases.',
    rejectedAlternatives: ['Federated Registry Architecture'],
    consequences: ['Single authoritative source of truth for extension metadata', 'Clear separation between Studio Core Catalog and Project Catalog'],
  },
  {
    id: 'ADR-003',
    title: 'Minimal Core Kernel Without Shared Global Mutable State',
    status: 'accepted',
    sections: [5, 30],
    context: 'Global mutable state creates cross-project leakage, brittle tests, and unpredictable extension interactions.',
    decision: 'Use a minimal kernel with explicit Service Container DI, middleware pipelines, controlled dynamic loading, and isolated project contexts.',
    rejectedAlternatives: ['Shared Global Mutable State'],
    consequences: ['Projects switch contexts cleanly without leaking plugins or data', 'Core engines remain independently testable'],
  },
  {
    id: 'ADR-004',
    title: 'Capability-Based Composition Over Plugin Inheritance',
    status: 'accepted',
    sections: [7, 13],
    context: 'Inheritance hierarchies tightly couple extensions and hinder independent versioning and rollback.',
    decision: 'Build independent standard plugins communicating through capability interfaces, with Master Plugins acting purely as umbrella compositions.',
    rejectedAlternatives: ['Plugin Inheritance'],
    consequences: ['Atomic install/rollback per plugin', 'Least-privilege permission enforcement per declared capability'],
  },
  {
    id: 'ADR-005',
    title: 'Declarative Theme Engine Separated from Business Logic',
    status: 'accepted',
    sections: [8, 15],
    context: 'Applications must switch layouts, design tokens, and surface shells without duplicating or losing domain functionality.',
    decision: 'Treat Themes as headless, metadata- and rules-driven Application Composition Engines rendered client-side with accessibility-first design tokens.',
    rejectedAlternatives: ['Server-Side Rendering', 'Hybrid Rendering', 'Business Logic Inside Themes'],
    consequences: ['Hot-swappable frontend and Control Plane themes', 'Consistent project-scoped redirects and presentation rules'],
  },
  {
    id: 'ADR-006',
    title: 'API-First REST, Typed Contracts & Events Over GraphQL/gRPC',
    status: 'accepted',
    sections: [11, 24],
    context: 'Self-hosted web deployments and open extensions need universally supported, debuggable integration standards.',
    decision: 'Standardize on REST APIs, typed TypeScript service contracts, event-driven pub-sub hooks, and webhooks.',
    rejectedAlternatives: ['GraphQL', 'gRPC', 'Federated Integration'],
    consequences: ['Zero extra schema/proxy runtime overhead', 'High interoperability across browsers, CLI, and external systems'],
  },
  {
    id: 'ADR-007',
    title: 'Project-Isolated Relational Data & Storage Adapters',
    status: 'accepted',
    sections: [12, 23],
    context: 'Each project must independently own, back up, verify, and restore its application data without risking sibling projects.',
    decision: 'Enforce domain-owned, project-isolated relational databases and object storage behind standardized database adapters.',
    rejectedAlternatives: ['Document Database Architecture', 'Polyglot Persistence'],
    consequences: ['Independent immutable project snapshots and restore checks', 'Strict tenant and project isolation guarantees'],
  },
  {
    id: 'ADR-008',
    title: 'Local-First Self-Hosted Infrastructure & User Resource Ownership',
    status: 'accepted',
    sections: [14, 20, 25],
    context: 'Users must retain full control over generated source code, dependencies, data, and deployment targets without cloud lock-in.',
    decision: 'Execute projects inside project-scoped native runtimes with portable infrastructure adapters, resource quotas, and user-controlled storage.',
    rejectedAlternatives: ['Cloud-Only Infrastructure', 'Edge Computing', 'Multi-Region Replication', 'GitOps'],
    consequences: ['Predictable self-hosted portability', 'Generated source code stays strictly inside each isolated project'],
  },
];

/**
 * Generates a real Software Bill of Materials (SBOM) & license inventory directly
 * from the inert framework packages catalog (MAP v2.0.0 Section 27).
 */
export function buildMapSbomReport(): MapSbomReport {
  const licenseCounts = new Map<string, number>();
  let missingLicenseCount = 0;
  let checksumCount = 0;
  let canonicalCount = 0;
  let compatibilityAliasCount = 0;
  let thirdPartyCount = 0;

  const components: MapSbomComponent[] = FRAMEWORK_PACKAGES_CATALOG.map((pkg) => {
    const cleanLicense = (pkg.license ?? '').trim();
    if (!cleanLicense || cleanLicense.toUpperCase() === 'UNSPECIFIED') {
      missingLicenseCount += 1;
    } else {
      licenseCounts.set(cleanLicense, (licenseCounts.get(cleanLicense) ?? 0) + 1);
    }

    if (pkg.checksum && pkg.checksum.trim().length > 0) {
      checksumCount += 1;
    }

    if (pkg.aliasStatus === 'canonical') canonicalCount += 1;
    else if (pkg.aliasStatus === 'compatibility-alias') compatibilityAliasCount += 1;
    else thirdPartyCount += 1;

    return {
      id: pkg.id,
      name: pkg.npmName,
      canonicalName: pkg.canonicalNpmName,
      version: pkg.version,
      license: cleanLicense || 'UNSPECIFIED',
      category: pkg.categoryLabel,
      scope: pkg.scope,
      aliasStatus: pkg.aliasStatus,
      checksum: pkg.checksum,
      requiredDepsCount: pkg.requiredDeps.length,
      sdkApiVersion: pkg.sdkApiVersion,
    };
  });

  const licenseBreakdown = Array.from(licenseCounts.entries())
    .map(([license, count]) => ({ license, count }))
    .sort((a, b) => b.count - a.count || a.license.localeCompare(b.license));

  const totalComponents = components.length;
  const checksumCoveragePercent =
    totalComponents === 0 ? 100 : Math.round((checksumCount / totalComponents) * 100);

  return {
    format: 'Valdevra-MAP-SBOM/1.0',
    specVersion: VALDEVRA_MAP_IDENTITY.version,
    generatedAt: new Date().toISOString(),
    totalComponents,
    licensedComponents: totalComponents - missingLicenseCount,
    missingLicenseCount,
    checksumCoveragePercent,
    canonicalCount,
    compatibilityAliasCount,
    thirdPartyCount,
    licenseBreakdown,
    components,
  };
}

/**
 * Builds a live Compatibility Matrix & Extension Certification report across
 * every architectural layer (MAP v2.0.0 Sections 6 & 22).
 */
export function buildMapCompatibilityReport(snapshot: KernelSnapshot): MapCompatibilityReport {
  const coreIds = snapshot.corePluginCatalogIds ?? [];
  const pluginIds = snapshot.pluginCatalogIds ?? [];
  const themeIds = snapshot.themeCatalogIds ?? [];
  const dashThemeIds = snapshot.dashboardThemeCatalogIds ?? [];
  const quarantinedSet = new Set(snapshot.quarantinedPluginIds ?? []);

  const coreQuarantined = coreIds.filter((id) => quarantinedSet.has(id)).length;
  const pluginQuarantined = pluginIds.filter((id) => quarantinedSet.has(id)).length;

  const layers: MapCompatibilityLayerRow[] = [
    {
      id: 'layer-core',
      layer: 'Core Engine Modules',
      totalArtifacts: coreIds.length,
      certifiedCount: coreIds.length - coreQuarantined,
      quarantinedCount: coreQuarantined,
      sdkTarget: `v${API_VERSION}`,
      status: coreQuarantined === 0 ? 'certified' : 'warning',
      route: cmsRoutes.studioCatalog(),
    },
    {
      id: 'layer-plugins',
      layer: 'Standard Plugins',
      totalArtifacts: pluginIds.length,
      certifiedCount: pluginIds.length - pluginQuarantined,
      quarantinedCount: pluginQuarantined,
      sdkTarget: `v${API_VERSION}`,
      status: pluginQuarantined === 0 ? 'certified' : 'warning',
      route: cmsRoutes.catalog('plugins'),
    },
    {
      id: 'layer-masters',
      layer: 'Master Plugin Suites',
      totalArtifacts: MASTER_PLUGIN_CATALOG.length,
      certifiedCount: MASTER_PLUGIN_CATALOG.length,
      quarantinedCount: 0,
      sdkTarget: `v${API_VERSION}`,
      status: 'certified',
      route: cmsRoutes.catalog('master-plugins'),
    },
    {
      id: 'layer-packages',
      layer: 'Framework Packages',
      totalArtifacts: FRAMEWORK_PACKAGES_CATALOG.length,
      certifiedCount: FRAMEWORK_PACKAGES_CATALOG.length,
      quarantinedCount: 0,
      sdkTarget: `v${API_VERSION}`,
      status: 'certified',
      route: cmsRoutes.catalog('framework-packages'),
    },
    {
      id: 'layer-themes',
      layer: 'Frontend Composition Themes',
      totalArtifacts: themeIds.length,
      certifiedCount: themeIds.length,
      quarantinedCount: 0,
      sdkTarget: `v${API_VERSION}`,
      status: 'certified',
      route: cmsRoutes.catalog('themes'),
    },
    {
      id: 'layer-dash-themes',
      layer: 'Control Plane Dashboard Themes',
      totalArtifacts: dashThemeIds.length,
      certifiedCount: dashThemeIds.length,
      quarantinedCount: 0,
      sdkTarget: `v${API_VERSION}`,
      status: 'certified',
      route: cmsRoutes.dashboardThemes(),
    },
  ];

  const sdkGroups = new Map<string, string[]>();
  for (const pkg of FRAMEWORK_PACKAGES_CATALOG) {
    const key = (pkg.sdkApiVersion || String(API_VERSION)).trim();
    const list = sdkGroups.get(key) ?? [];
    list.push(pkg.canonicalNpmName);
    sdkGroups.set(key, list);
  }

  const sdkMatrix: MapSdkCompatibilityEntry[] = Array.from(sdkGroups.entries())
    .map(([sdkApiVersion, names]) => ({
      sdkApiVersion,
      packageCount: names.length,
      matchesPlatformSdk: sdkApiVersion === String(API_VERSION) || sdkApiVersion.startsWith(`${String(API_VERSION).split('.')[0]}.`),
      examplePackages: names.slice(0, 4),
    }))
    .sort((a, b) => b.packageCount - a.packageCount);

  const totalArtifacts = layers.reduce((acc, l) => acc + l.totalArtifacts, 0);
  const totalCertified = layers.reduce((acc, l) => acc + l.certifiedCount, 0);
  const totalQuarantined = layers.reduce((acc, l) => acc + l.quarantinedCount, 0);

  return {
    platformSdkVersion: String(API_VERSION),
    specVersion: VALDEVRA_MAP_IDENTITY.version,
    evaluatedAt: new Date().toISOString(),
    totalArtifacts,
    totalCertified,
    totalQuarantined,
    layers,
    sdkMatrix,
  };
}

/**
 * Evaluates live Valdevra MAP v2.0.0 architecture fitness functions against the
 * current kernel snapshot to surface boundary, isolation, catalog, and contract compliance.
 */
export function evaluateMapFitnessChecks(snapshot: KernelSnapshot): MapFitnessReport {
  const projects = snapshot.projects ?? [];
  const coreIdSet = new Set(snapshot.corePluginCatalogIds ?? []);
  const projectCatalogIdSet = new Set(snapshot.pluginCatalogIds ?? []);
  const sbom = buildMapSbomReport();

  // 1. Studio Core vs Project Catalog separation
  const coreCatalogLeaks = Array.from(coreIdSet).filter((id) => projectCatalogIdSet.has(id));
  const coreInProjectBuckets: string[] = [];
  for (const project of projects) {
    const bucket = snapshot.projectData?.[project.id];
    if (!bucket) continue;
    for (const pid of bucket.enabledPlugins ?? []) {
      if (coreIdSet.has(pid)) {
        coreInProjectBuckets.push(`${project.slug}:${pid}`);
      }
    }
  }

  // 2. Root project protection
  const rootProjects = projects.filter((p) => p.isRootProject || p.id === snapshot.rootProjectId);

  // 3. Project isolation buckets present
  const isolatedProjectCount = projects.filter((p) => Boolean(snapshot.projectData?.[p.id])).length;

  // 4. Domain uniqueness check
  const domainOwners = new Map<string, string>();
  const duplicateDomains: string[] = [];
  for (const project of projects) {
    for (const dom of project.domains ?? []) {
      const key = dom.hostname.trim().toLowerCase();
      if (!key) continue;
      const existing = domainOwners.get(key);
      if (existing && existing !== project.id) {
        duplicateDomains.push(key);
      } else {
        domainOwners.set(key, project.id);
      }
    }
  }

  // 5. Quarantined / crashed extensions check
  const quarantinedCount = (snapshot.quarantinedPluginIds ?? []).length;

  // 6. Theme composition separation
  const frontendThemeCount = (snapshot.themeCatalogIds ?? []).length;
  const dashboardThemeCount = (snapshot.dashboardThemeCatalogIds ?? []).length;

  // 7. RBAC / safe mode / audit trail readiness
  const auditCount = (snapshot.projectAuditLog ?? []).length;

  const checks: MapFitnessCheckResult[] = [
    {
      id: 'core-catalog-separation',
      section: 4,
      title: 'Studio Core vs Project Catalog Separation',
      category: 'catalog',
      status: coreCatalogLeaks.length === 0 ? 'pass' : 'fail',
      detail:
        coreCatalogLeaks.length === 0
          ? 'No Studio Core extensions appear inside the Project Catalog registry.'
          : `Detected ${coreCatalogLeaks.length} core ID(s) exposed in Project Catalog: ${coreCatalogLeaks.join(', ')}.`,
      metric: `${coreIdSet.size} core · ${projectCatalogIdSet.size} project`,
      actionLabel: 'Open Studio Catalog',
      actionHref: cmsRoutes.studioCatalog(),
    },
    {
      id: 'project-core-isolation',
      section: 28,
      title: 'Zero Core Leakage into Project Buckets',
      category: 'boundaries',
      status: coreInProjectBuckets.length === 0 ? 'pass' : 'fail',
      detail:
        coreInProjectBuckets.length === 0
          ? 'All isolated project workspaces strictly exclude Studio Core runtime modules.'
          : `Detected core modules enabled inside project buckets: ${coreInProjectBuckets.join(', ')}.`,
      metric: `${coreInProjectBuckets.length} leaks`,
      actionLabel: 'Inspect Projects',
      actionHref: cmsRoutes.projects(),
    },
    {
      id: 'isolated-project-buckets',
      section: 9,
      title: 'Independent Project Storage Boundaries',
      category: 'isolation',
      status: projects.length === 0 || isolatedProjectCount === projects.length ? 'pass' : 'warn',
      detail:
        projects.length === 0
          ? 'No projects registered yet.'
          : isolatedProjectCount === projects.length
            ? 'Every registered project maintains an isolated data and configuration bucket.'
            : `${projects.length - isolatedProjectCount} project(s) do not have an initialized isolation bucket.`,
      metric: `${isolatedProjectCount} / ${projects.length}`,
      actionLabel: 'Manage Projects',
      actionHref: cmsRoutes.projects(),
    },
    {
      id: 'root-project-boundary',
      section: 32,
      title: 'Protected Root Project Ownership',
      category: 'boundaries',
      status: rootProjects.length === 1 ? 'pass' : 'warn',
      detail:
        rootProjects.length === 1
          ? `Root domain is owned exclusively by "${rootProjects[0].name}" with protected lifecycle rules.`
          : `Expected exactly 1 active root project owner, found ${rootProjects.length}.`,
      metric: `${rootProjects.length} root owner`,
      actionLabel: 'Open Domains',
      actionHref: cmsRoutes.domains(),
    },
    {
      id: 'unique-domain-routing',
      section: 14,
      title: 'Exclusive Domain & Routing Isolation',
      category: 'isolation',
      status: duplicateDomains.length === 0 ? 'pass' : 'fail',
      detail:
        duplicateDomains.length === 0
          ? 'Each hostname maps to at most one isolated project runtime.'
          : `Duplicate hostname bindings found: ${Array.from(new Set(duplicateDomains)).join(', ')}.`,
      metric: `${duplicateDomains.length} conflicts`,
      actionLabel: 'Open Domains',
      actionHref: cmsRoutes.domains(),
    },
    {
      id: 'extension-quarantine-health',
      section: 13,
      title: 'Extension Sandbox & Quarantine Health',
      category: 'security',
      status: quarantinedCount === 0 ? 'pass' : 'warn',
      detail:
        quarantinedCount === 0
          ? 'Zero extensions are quarantined; all active plugins pass runtime boundary checks.'
          : `${quarantinedCount} extension(s) are quarantined due to runtime or contract issues.`,
      metric: `${quarantinedCount} quarantined`,
      actionLabel: 'Open Health',
      actionHref: cmsRoutes.health(),
    },
    {
      id: 'theme-engine-separation',
      section: 8,
      title: 'Declarative Theme Engine Surface Separation',
      category: 'contracts',
      status: frontendThemeCount > 0 && dashboardThemeCount > 0 ? 'pass' : 'warn',
      detail:
        frontendThemeCount > 0 && dashboardThemeCount > 0
          ? 'Frontend composition themes and Control Plane dashboard shells are registered independently.'
          : 'One or more theme composition surfaces has zero registered themes.',
      metric: `${frontendThemeCount} frontend · ${dashboardThemeCount} admin`,
      actionLabel: 'Open Theme Catalog',
      actionHref: cmsRoutes.catalog('themes'),
    },
    {
      id: 'governance-audit-trail',
      section: 19,
      title: 'Control Plane Audit & Observability Readiness',
      category: 'security',
      status: snapshot.booted ? 'pass' : 'warn',
      detail: snapshot.booted
        ? `Kernel booted cleanly with ${auditCount} recorded project governance audit event(s).`
        : 'Kernel bootstrap has not finished reporting operational health.',
      metric: `${auditCount} events`,
      actionLabel: 'Open Observability',
      actionHref: cmsRoutes.health(),
    },
    {
      id: 'sbom-license-coverage',
      section: 27,
      title: 'SBOM & Package License Metadata Coverage',
      category: 'contracts',
      status: sbom.missingLicenseCount === 0 ? 'pass' : 'warn',
      detail:
        sbom.missingLicenseCount === 0
          ? `All ${sbom.totalComponents} cataloged packages declare license metadata for compliance validation.`
          : `${sbom.missingLicenseCount} package(s) are missing explicit license metadata.`,
      metric: `${sbom.licensedComponents} / ${sbom.totalComponents}`,
      actionLabel: 'Open Package Catalog',
      actionHref: cmsRoutes.catalog('framework-packages'),
    },
    {
      id: 'package-integrity-checksums',
      section: 31,
      title: 'Artifact Checksum & Scope Integrity',
      category: 'catalog',
      status: sbom.checksumCoveragePercent === 100 ? 'pass' : 'warn',
      detail:
        sbom.checksumCoveragePercent === 100
          ? `100% artifact checksum coverage (${sbom.canonicalCount} canonical · ${sbom.compatibilityAliasCount} alias).`
          : `Checksum coverage is ${sbom.checksumCoveragePercent}%; verify missing package integrity digests.`,
      metric: `${sbom.checksumCoveragePercent}% verified`,
      actionLabel: 'Open Package Catalog',
      actionHref: cmsRoutes.catalog('framework-packages'),
    },
    (() => {
      const licenseCompat = evaluateLicenseCompatibility(sbom);
      return {
        id: 'license-compatibility-status',
        section: 27,
        title: 'License Compatibility Compliance',
        category: 'contracts' as const,
        status:
          licenseCompat.status === 'compatible'
            ? ('pass' as const)
            : licenseCompat.status === 'review-required'
              ? ('warn' as const)
              : ('fail' as const),
        detail:
          licenseCompat.status === 'compatible'
            ? `All ${licenseCompat.totalComponents} packages use permissive licenses compatible with self-hosted distribution.`
            : `${licenseCompat.findings.length} license finding(s) flagged (${licenseCompat.status}).`,
        metric: `${licenseCompat.classificationCounts.permissive} permissive`,
        actionLabel: 'Open SBOM & Licenses',
        actionHref: cmsRoutes.architecture(),
      };
    })(),
    (() => {
      const depGraph = analyzePackageDependencyGraph();
      return {
        id: 'dependency-graph-integrity',
        section: 31,
        title: 'Package Dependency Graph Integrity',
        category: 'catalog' as const,
        status:
          depGraph.cycleCount > 0
            ? ('fail' as const)
            : depGraph.unresolvedCount > 0
              ? ('warn' as const)
              : ('pass' as const),
        detail:
          depGraph.cycleCount > 0
            ? `Detected ${depGraph.cycleCount} circular dependency cycle(s) inside the catalog graph.`
            : depGraph.unresolvedCount > 0
              ? `${depGraph.unresolvedCount} unresolved required dependency reference(s) detected.`
              : `Acyclic graph across ${depGraph.totalNodes} packages and ${depGraph.totalEdges} internal edges (max depth ${depGraph.maxDepth}).`,
        metric: `${depGraph.cycleCount} cycles · ${depGraph.unresolvedCount} missing`,
        actionLabel: 'Open Compatibility',
        actionHref: cmsRoutes.architecture(),
      };
    })(),
  ];

  const passed = checks.filter((c) => c.status === 'pass').length;
  const warnings = checks.filter((c) => c.status === 'warn').length;
  const failed = checks.filter((c) => c.status === 'fail').length;
  const scorePercent =
    checks.length === 0 ? 100 : Math.round(((passed + warnings * 0.5) / checks.length) * 100);

  return {
    specVersion: VALDEVRA_MAP_IDENTITY.version,
    evaluatedAt: new Date().toISOString(),
    totalChecks: checks.length,
    passed,
    warnings,
    failed,
    scorePercent,
    checks,
  };
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Deterministically computes the Valdevra MAP v2.0.0 lockfile integrity digest
 * from the canonical project composition and lockfile entries.
 */
export function computeProjectLockfileDigest(payload: {
  projectId: string;
  activeThemeId: string | null;
  activeDashboardThemeId: string | null;
  lockfile: readonly ProjectMapLockfileEntry[];
}): string {
  const digestInput = JSON.stringify({
    projectId: payload.projectId,
    activeThemeId: payload.activeThemeId,
    activeDashboardThemeId: payload.activeDashboardThemeId,
    lockfile: payload.lockfile,
  });
  return fnv1aHex(digestInput);
}

/**
 * Generates a portable, deterministic Valdevra MAP v2.0.0 project manifest and
 * extension lockfile snapshot for an isolated project (Sections 9, 16, 31 & 32).
 */
export function buildProjectMapManifest(
  snapshot: KernelSnapshot,
  projectId: string
): ProjectMapManifest | null {
  const project = (snapshot.projects ?? []).find((p) => p.id === projectId);
  if (!project) return null;

  const bucket = snapshot.projectData?.[projectId];
  const coreIdSet = new Set(snapshot.corePluginCatalogIds ?? []);
  const installedPlugins = Array.from(new Set(bucket?.installedPlugins ?? [])).sort();
  const enabledPluginSet = new Set(bucket?.enabledPlugins ?? []);
  const settingsMap = bucket?.pluginSettings ?? {};
  const storageMap = bucket?.pluginStorage ?? {};

  const lockfile: ProjectMapLockfileEntry[] = installedPlugins.map((id) => ({
    id,
    scope: 'project',
    enabled: enabledPluginSet.has(id),
    configured: Object.prototype.hasOwnProperty.call(settingsMap, id),
    hasStorage: Object.prototype.hasOwnProperty.call(storageMap, id),
  }));

  const leakedCorePluginIds = Array.from(enabledPluginSet).filter((id) => coreIdSet.has(id)).sort();
  const installedThemeIds = Array.from(new Set(bucket?.installedThemes ?? [])).sort();

  const lockfileDigest = computeProjectLockfileDigest({
    projectId: project.id,
    activeThemeId: bucket?.activeThemeId ?? null,
    activeDashboardThemeId: bucket?.activeDashboardThemeId ?? null,
    lockfile,
  });

  return {
    $schema: 'https://valdevra.dev/schemas/map-project-manifest-v2.json',
    format: 'Valdevra-MAP-Project/2.0',
    specVersion: VALDEVRA_MAP_IDENTITY.version,
    platform: VALDEVRA_MAP_IDENTITY.name,
    sdkApiVersion: String(API_VERSION),
    project: {
      id: project.id,
      name: project.name,
      slug: project.slug,
      status: project.status,
      isRootProject: Boolean(project.isRootProject),
      domainStrategy: project.domainStrategy ?? 'subdomain',
      domains: (project.domains ?? []).map((d) => ({
        hostname: d.hostname,
        isPrimary: Boolean(d.isPrimary),
        verified: Boolean(d.verified),
      })),
    },
    composition: {
      activeThemeId: bucket?.activeThemeId ?? null,
      installedThemeIds,
      activeDashboardThemeId: bucket?.activeDashboardThemeId ?? null,
    },
    extensions: {
      lockfileDigest,
      installedCount: lockfile.length,
      enabledCount: lockfile.filter((l) => l.enabled).length,
      lockfile,
    },
    isolation: {
      boundaryStatus: leakedCorePluginIds.length === 0 ? 'isolated' : 'violation',
      coreLeakCount: leakedCorePluginIds.length,
      leakedCorePluginIds,
    },
    counts: {
      entries: bucket?.entries?.length ?? 0,
      media: bucket?.media?.length ?? 0,
      menus: bucket?.menus?.length ?? 0,
    },
  };
}

/**
 * Strictly validates a raw JSON string or object against the Valdevra MAP v2.0.0
 * Project Manifest contract (Sections 6, 9, 16, 31 & 32).
 */
export function validateProjectMapManifest(
  input: string | Record<string, unknown>,
  knownCorePluginIds: readonly string[] = []
): MapManifestValidationResult {
  const issues: MapManifestValidationIssue[] = [];
  let data: Record<string, unknown>;

  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) {
      return {
        valid: false,
        errorCount: 1,
        warningCount: 0,
        checkedFormat: null,
        checkedProjectId: null,
        digestStatus: 'unavailable',
        expectedDigest: null,
        actualDigest: null,
        issues: [
          {
            severity: 'error',
            field: '$',
            code: 'EMPTY_INPUT',
            message: 'Manifest JSON input is empty.',
          },
        ],
      };
    }
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {
          valid: false,
          errorCount: 1,
          warningCount: 0,
          checkedFormat: null,
          checkedProjectId: null,
          digestStatus: 'unavailable',
          expectedDigest: null,
          actualDigest: null,
          issues: [
            {
              severity: 'error',
              field: '$',
              code: 'INVALID_ROOT_TYPE',
              message: 'Manifest root must be a JSON object.',
            },
          ],
        };
      }
      data = parsed as Record<string, unknown>;
    } catch (err) {
      return {
        valid: false,
        errorCount: 1,
        warningCount: 0,
        checkedFormat: null,
        checkedProjectId: null,
        digestStatus: 'unavailable',
        expectedDigest: null,
        actualDigest: null,
        issues: [
          {
            severity: 'error',
            field: '$',
            code: 'JSON_PARSE_ERROR',
            message: err instanceof Error ? err.message : 'Invalid JSON syntax.',
          },
        ],
      };
    }
  } else {
    data = input;
  }

  const unsafeKeyPath = findUnsafePrototypeKey(data);
  if (unsafeKeyPath) {
    return {
      valid: false,
      errorCount: 1,
      warningCount: 0,
      checkedFormat: typeof data.format === 'string' ? data.format : null,
      checkedProjectId: null,
      digestStatus: 'unavailable',
      expectedDigest: null,
      actualDigest: null,
      issues: [
        {
          severity: 'error',
          field: unsafeKeyPath,
          code: 'UNSAFE_KEY',
          message: `Disallowed prototype-pollution key detected at "${unsafeKeyPath}".`,
        },
      ],
    };
  }

  const format = typeof data.format === 'string' ? data.format : null;
  if (format !== 'Valdevra-MAP-Project/2.0') {
    issues.push({
      severity: 'error',
      field: 'format',
      code: 'UNSUPPORTED_FORMAT',
      message: `Expected format "Valdevra-MAP-Project/2.0", received "${format ?? 'missing'}".`,
    });
  }

  if (data.specVersion !== VALDEVRA_MAP_IDENTITY.version) {
    issues.push({
      severity: 'warning',
      field: 'specVersion',
      code: 'SPEC_VERSION_MISMATCH',
      message: `Manifest targets specVersion "${String(data.specVersion ?? 'missing')}"; current platform spec is "${VALDEVRA_MAP_IDENTITY.version}".`,
    });
  }

  const project =
    data.project && typeof data.project === 'object' && !Array.isArray(data.project)
      ? (data.project as Record<string, unknown>)
      : null;
  const projectId = project && typeof project.id === 'string' ? project.id.trim() : null;

  if (!project) {
    issues.push({
      severity: 'error',
      field: 'project',
      code: 'MISSING_PROJECT',
      message: 'Required "project" object is missing.',
    });
  } else {
    if (!projectId) {
      issues.push({
        severity: 'error',
        field: 'project.id',
        code: 'MISSING_PROJECT_ID',
        message: 'project.id must be a non-empty string.',
      });
    }
    if (typeof project.slug !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(project.slug)) {
      issues.push({
        severity: 'error',
        field: 'project.slug',
        code: 'INVALID_PROJECT_SLUG',
        message: 'project.slug must be lowercase alphanumeric kebab-case.',
      });
    }
    if (typeof project.name !== 'string' || project.name.trim().length === 0) {
      issues.push({
        severity: 'error',
        field: 'project.name',
        code: 'MISSING_PROJECT_NAME',
        message: 'project.name must be a non-empty string.',
      });
    }
    if (!Array.isArray(project.domains)) {
      issues.push({
        severity: 'warning',
        field: 'project.domains',
        code: 'MISSING_DOMAINS',
        message: 'project.domains should be an array of domain bindings.',
      });
    } else {
      const seenHostnames = new Set<string>();
      project.domains.forEach((dom, idx) => {
        if (!dom || typeof dom !== 'object' || Array.isArray(dom)) return;
        const hostname = typeof (dom as Record<string, unknown>).hostname === 'string'
          ? ((dom as Record<string, unknown>).hostname as string).trim().toLowerCase()
          : '';
        if (!hostname) {
          issues.push({
            severity: 'warning',
            field: `project.domains[${idx}].hostname`,
            code: 'EMPTY_DOMAIN_HOSTNAME',
            message: 'Domain binding is missing a hostname.',
          });
          return;
        }
        if (seenHostnames.has(hostname)) {
          issues.push({
            severity: 'error',
            field: `project.domains[${idx}].hostname`,
            code: 'DUPLICATE_DOMAIN_BINDING',
            message: `Duplicate hostname "${hostname}" declared inside project.domains.`,
          });
        }
        seenHostnames.add(hostname);
      });
    }
  }

  const composition =
    data.composition && typeof data.composition === 'object' && !Array.isArray(data.composition)
      ? (data.composition as Record<string, unknown>)
      : null;
  if (!composition) {
    issues.push({
      severity: 'error',
      field: 'composition',
      code: 'MISSING_COMPOSITION',
      message: 'Required "composition" block describing theme layers is missing.',
    });
  } else if (typeof composition.activeThemeId !== 'string' && composition.activeThemeId !== null) {
    issues.push({
      severity: 'error',
      field: 'composition.activeThemeId',
      code: 'INVALID_THEME_ID',
      message: 'composition.activeThemeId must be a string or null.',
    });
  }

  const coreSet = new Set(knownCorePluginIds);
  const extensions =
    data.extensions && typeof data.extensions === 'object' && !Array.isArray(data.extensions)
      ? (data.extensions as Record<string, unknown>)
      : null;

  let digestStatus: MapManifestValidationResult['digestStatus'] = 'unavailable';
  let expectedDigest: string | null = null;
  let actualDigest: string | null = null;

  if (!extensions) {
    issues.push({
      severity: 'error',
      field: 'extensions',
      code: 'MISSING_EXTENSIONS',
      message: 'Required "extensions" lockfile section is missing.',
    });
  } else {
    const rawDigest = typeof extensions.lockfileDigest === 'string' ? extensions.lockfileDigest : null;
    actualDigest = rawDigest;
    const digestFormatValid = Boolean(rawDigest && /^fnv1a-[0-9a-f]{8}$/.test(rawDigest));
    if (!digestFormatValid) {
      digestStatus = 'invalid-format';
      issues.push({
        severity: 'warning',
        field: 'extensions.lockfileDigest',
        code: 'INVALID_LOCKFILE_DIGEST',
        message: 'extensions.lockfileDigest is missing or does not match expected fnv1a-<hex8> format.',
      });
    }

    if (!Array.isArray(extensions.lockfile)) {
      issues.push({
        severity: 'error',
        field: 'extensions.lockfile',
        code: 'MISSING_LOCKFILE_ARRAY',
        message: 'extensions.lockfile must be an array.',
      });
    } else {
      const seenIds = new Set<string>();
      const validLockEntries: ProjectMapLockfileEntry[] = [];
      let enabledEntryCount = 0;

      extensions.lockfile.forEach((entry, idx) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          issues.push({
            severity: 'error',
            field: `extensions.lockfile[${idx}]`,
            code: 'INVALID_LOCKFILE_ENTRY',
            message: 'Each lockfile entry must be an object.',
          });
          return;
        }
        const rec = entry as Record<string, unknown>;
        const id = typeof rec.id === 'string' ? rec.id.trim() : '';
        if (!id) {
          issues.push({
            severity: 'error',
            field: `extensions.lockfile[${idx}].id`,
            code: 'MISSING_EXTENSION_ID',
            message: 'Lockfile entry is missing a valid extension id.',
          });
          return;
        }
        if (seenIds.has(id)) {
          issues.push({
            severity: 'error',
            field: `extensions.lockfile[${idx}].id`,
            code: 'DUPLICATE_LOCKFILE_ENTRY',
            message: `Duplicate extension "${id}" in project lockfile.`,
          });
        }
        seenIds.add(id);
        if (rec.scope !== 'project') {
          issues.push({
            severity: 'error',
            field: `extensions.lockfile[${idx}].scope`,
            code: 'INVALID_EXTENSION_SCOPE',
            message: `Extension "${id}" must declare scope "project" (found "${String(rec.scope)}").`,
          });
        }
        if (coreSet.has(id)) {
          issues.push({
            severity: 'error',
            field: `extensions.lockfile[${idx}].id`,
            code: 'CORE_LEAK_VIOLATION',
            message: `Studio Core module "${id}" cannot be installed inside a project lockfile.`,
          });
        }
        const enabled = Boolean(rec.enabled);
        if (enabled) enabledEntryCount += 1;
        validLockEntries.push({
          id,
          scope: 'project',
          enabled,
          configured: Boolean(rec.configured),
          hasStorage: Boolean(rec.hasStorage),
        });
      });

      if (typeof extensions.installedCount === 'number' && extensions.installedCount !== extensions.lockfile.length) {
        issues.push({
          severity: 'warning',
          field: 'extensions.installedCount',
          code: 'INSTALLED_COUNT_MISMATCH',
          message: `installedCount (${extensions.installedCount}) does not match lockfile length (${extensions.lockfile.length}).`,
        });
      }

      if (typeof extensions.enabledCount === 'number' && extensions.enabledCount !== enabledEntryCount) {
        issues.push({
          severity: 'warning',
          field: 'extensions.enabledCount',
          code: 'ENABLED_COUNT_MISMATCH',
          message: `enabledCount (${extensions.enabledCount}) does not match enabled lockfile entries (${enabledEntryCount}).`,
        });
      }

      if (projectId && composition && digestFormatValid) {
        const activeThemeId = typeof composition.activeThemeId === 'string' ? composition.activeThemeId : null;
        const activeDashboardThemeId =
          typeof composition.activeDashboardThemeId === 'string' ? composition.activeDashboardThemeId : null;
        expectedDigest = computeProjectLockfileDigest({
          projectId,
          activeThemeId,
          activeDashboardThemeId,
          lockfile: validLockEntries,
        });
        if (expectedDigest === rawDigest) {
          digestStatus = 'verified';
        } else {
          digestStatus = 'mismatch';
          issues.push({
            severity: 'error',
            field: 'extensions.lockfileDigest',
            code: 'LOCKFILE_DIGEST_MISMATCH',
            message: `Digest mismatch: manifest declares "${rawDigest}", expected "${expectedDigest}". The lockfile or composition may have drifted or been tampered with.`,
          });
        }
      }
    }
  }

  const isolation =
    data.isolation && typeof data.isolation === 'object' && !Array.isArray(data.isolation)
      ? (data.isolation as Record<string, unknown>)
      : null;
  if (!isolation) {
    issues.push({
      severity: 'error',
      field: 'isolation',
      code: 'MISSING_ISOLATION',
      message: 'Required "isolation" boundary declaration is missing.',
    });
  } else if (isolation.boundaryStatus === 'violation' || (typeof isolation.coreLeakCount === 'number' && isolation.coreLeakCount > 0)) {
    issues.push({
      severity: 'error',
      field: 'isolation.boundaryStatus',
      code: 'ISOLATION_VIOLATION',
      message: 'Manifest reports an active core-leak isolation violation.',
    });
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    valid: errorCount === 0,
    errorCount,
    warningCount,
    checkedFormat: format,
    checkedProjectId: projectId,
    digestStatus,
    expectedDigest,
    actualDigest,
    issues,
  };
}

/**
 * Generates and strictly validates manifests for every project in the kernel snapshot,
 * providing a fleet-wide contract and lockfile integrity audit (Sections 6, 22, 31 & 32).
 */
export function validateAllProjectManifests(snapshot: KernelSnapshot): ProjectManifestFleetAudit {
  const coreIds = snapshot.corePluginCatalogIds ?? [];
  const projects = snapshot.projects ?? [];
  const rows: ProjectManifestAuditRow[] = [];

  for (const project of projects) {
    const manifest = buildProjectMapManifest(snapshot, project.id);
    if (!manifest) continue;
    const result = validateProjectMapManifest(manifest as unknown as Record<string, unknown>, coreIds);
    rows.push({
      projectId: project.id,
      name: project.name,
      slug: project.slug,
      isRootProject: Boolean(project.isRootProject),
      lockfileDigest: manifest.extensions.lockfileDigest,
      installedCount: manifest.extensions.installedCount,
      enabledCount: manifest.extensions.enabledCount,
      boundaryStatus: manifest.isolation.boundaryStatus,
      valid: result.valid,
      errorCount: result.errorCount,
      warningCount: result.warningCount,
      digestStatus: result.digestStatus,
    });
  }

  return {
    specVersion: VALDEVRA_MAP_IDENTITY.version,
    evaluatedAt: new Date().toISOString(),
    totalProjects: rows.length,
    validProjects: rows.filter((r) => r.valid).length,
    invalidProjects: rows.filter((r) => !r.valid).length,
    isolatedProjects: rows.filter((r) => r.boundaryStatus === 'isolated').length,
    verifiedDigests: rows.filter((r) => r.digestStatus === 'verified').length,
    rows,
  };
}

const UNSAFE_PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively scans an unknown parsed JSON structure for prototype-pollution
 * keys (`__proto__`, `constructor`, `prototype`) using own property names.
 */
export function findUnsafePrototypeKey(
  value: unknown,
  path = '$',
  depth = 0,
  maxDepth = 16
): string | null {
  if (depth > maxDepth || value === null || typeof value !== 'object') {
    return null;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const hit = findUnsafePrototypeKey(value[i], `${path}[${i}]`, depth + 1, maxDepth);
      if (hit) return hit;
    }
    return null;
  }
  const rec = value as Record<string, unknown>;
  for (const key of Object.getOwnPropertyNames(rec)) {
    if (UNSAFE_PROTOTYPE_KEYS.has(key)) {
      return `${path}.${key}`;
    }
    const hit = findUnsafePrototypeKey(rec[key], `${path}.${key}`, depth + 1, maxDepth);
    if (hit) return hit;
  }
  return null;
}

export function hasUnsafePrototypeKey(value: unknown, maxDepth = 16): boolean {
  return findUnsafePrototypeKey(value, '$', 0, maxDepth) !== null;
}

/**
 * Returns the canonical JSON Schema Draft 2020-12 contract for
 * `Valdevra-MAP-Project/2.0` project manifests (Section 6).
 */
export function buildProjectMapManifestJsonSchema(): Record<string, unknown> {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://valdevra.dev/schemas/map-project-manifest-v2.json',
    title: 'Valdevra MAP Project Manifest v2.0.0',
    description:
      'Machine-readable contract for isolated Valdevra MAP v2.0.0 project composition, extension lockfile integrity, and boundary declarations.',
    type: 'object',
    additionalProperties: false,
    required: ['format', 'specVersion', 'project', 'composition', 'extensions', 'isolation'],
    properties: {
      $schema: { type: 'string', format: 'uri' },
      format: { const: 'Valdevra-MAP-Project/2.0' },
      specVersion: { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+$' },
      platform: { type: 'string' },
      sdkApiVersion: { type: 'string' },
      project: {
        type: 'object',
        required: ['id', 'name', 'slug'],
        properties: {
          id: { type: 'string', minLength: 1 },
          name: { type: 'string', minLength: 1 },
          slug: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]*$' },
          status: { type: 'string' },
          isRootProject: { type: 'boolean' },
          domainStrategy: { type: 'string' },
          domains: {
            type: 'array',
            items: {
              type: 'object',
              required: ['hostname'],
              properties: {
                hostname: { type: 'string', minLength: 1 },
                isPrimary: { type: 'boolean' },
                verified: { type: 'boolean' },
              },
            },
          },
        },
      },
      composition: {
        type: 'object',
        required: ['activeThemeId'],
        properties: {
          activeThemeId: { type: ['string', 'null'] },
          installedThemeIds: { type: 'array', items: { type: 'string' } },
          activeDashboardThemeId: { type: ['string', 'null'] },
        },
      },
      extensions: {
        type: 'object',
        required: ['lockfileDigest', 'lockfile'],
        properties: {
          lockfileDigest: { type: 'string', pattern: '^fnv1a-[0-9a-f]{8}$' },
          installedCount: { type: 'integer', minimum: 0 },
          enabledCount: { type: 'integer', minimum: 0 },
          lockfile: {
            type: 'array',
            items: {
              type: 'object',
              required: ['id', 'scope', 'enabled', 'configured', 'hasStorage'],
              properties: {
                id: { type: 'string', minLength: 1 },
                scope: { const: 'project' },
                enabled: { type: 'boolean' },
                configured: { type: 'boolean' },
                hasStorage: { type: 'boolean' },
              },
            },
          },
        },
      },
      isolation: {
        type: 'object',
        required: ['boundaryStatus', 'coreLeakCount', 'leakedCorePluginIds'],
        properties: {
          boundaryStatus: { enum: ['isolated', 'violation'] },
          coreLeakCount: { type: 'integer', minimum: 0 },
          leakedCorePluginIds: { type: 'array', items: { type: 'string' } },
        },
      },
      counts: {
        type: 'object',
        properties: {
          entries: { type: 'integer', minimum: 0 },
          media: { type: 'integer', minimum: 0 },
          menus: { type: 'integer', minimum: 0 },
        },
      },
    },
  };
}

export function classifySpdxLicense(rawLicense: string): MapLicenseClassification {
  const normalized = rawLicense.trim().toUpperCase();
  if (!normalized || normalized === 'UNSPECIFIED' || normalized === 'UNKNOWN') {
    return 'unspecified';
  }
  if (
    /^(MIT|ISC|0BSD|BSD-2-CLAUSE|BSD-3-CLAUSE|APACHE-2\.0|UNLICENSE|CC0-1\.0|ZLIB|BLUEOAK-1\.0\.0|WTFPL)$/.test(
      normalized
    ) ||
    normalized.startsWith('BSD-')
  ) {
    return 'permissive';
  }
  if (
    normalized.startsWith('LGPL-') ||
    normalized === 'MPL-2.0' ||
    normalized.startsWith('EPL-') ||
    normalized === 'CDDL-1.0'
  ) {
    return 'weak-copyleft';
  }
  if (
    normalized.startsWith('GPL-') ||
    normalized.startsWith('AGPL-') ||
    normalized.startsWith('SSPL-') ||
    normalized === 'GPL' ||
    normalized === 'AGPL'
  ) {
    return 'strong-copyleft';
  }
  return 'proprietary-or-custom';
}

/**
 * Classifies licenses inside a Valdevra MAP SBOM report and flags potential
 * copyleft conflicts or unspecified license metadata (Section 27).
 */
export function evaluateLicenseCompatibility(
  sbom: MapSbomReport
): MapLicenseCompatibilityReport {
  const classificationCounts: Record<MapLicenseClassification, number> = {
    permissive: 0,
    'weak-copyleft': 0,
    'strong-copyleft': 0,
    'proprietary-or-custom': 0,
    unspecified: 0,
  };

  const licenseMap = new Map<string, { count: number; samples: string[] }>();
  for (const comp of sbom.components) {
    const label = (comp.license ?? '').trim() || 'UNSPECIFIED';
    const current = licenseMap.get(label) ?? { count: 0, samples: [] };
    current.count += 1;
    if (current.samples.length < 4) {
      current.samples.push(comp.canonicalName || comp.name);
    }
    licenseMap.set(label, current);
  }

  const entries: MapLicenseCompatibilityEntry[] = [];
  const findings: MapLicenseCompatibilityFinding[] = [];

  for (const [license, info] of licenseMap.entries()) {
    const classification = classifySpdxLicense(license);
    classificationCounts[classification] += info.count;

    const compatibleWithPlatform = classification === 'permissive';
    const note =
      classification === 'permissive'
        ? 'Compatible with isolated project distribution and self-hosted deployments.'
        : classification === 'weak-copyleft'
          ? 'Review dynamic linking / modification notice obligations before distribution.'
          : classification === 'strong-copyleft'
            ? 'Strong copyleft obligation may conflict with permissive or private project distribution.'
            : classification === 'unspecified'
              ? 'Missing license metadata prevents automated compliance clearance.'
              : 'Custom or proprietary license terms require manual legal review.';

    entries.push({
      license,
      count: info.count,
      classification,
      compatibleWithPlatform,
      note,
    });

    if (classification === 'strong-copyleft' || classification === 'unspecified') {
      findings.push({
        severity: 'conflict',
        license,
        classification,
        affectedCount: info.count,
        samplePackages: info.samples,
        message: note,
      });
    } else if (classification === 'weak-copyleft' || classification === 'proprietary-or-custom') {
      findings.push({
        severity: 'review',
        license,
        classification,
        affectedCount: info.count,
        samplePackages: info.samples,
        message: note,
      });
    }
  }

  entries.sort((a, b) => b.count - a.count || a.license.localeCompare(b.license));
  findings.sort((a, b) => (a.severity === b.severity ? b.affectedCount - a.affectedCount : a.severity === 'conflict' ? -1 : 1));

  const hasConflict = findings.some((f) => f.severity === 'conflict');
  const hasReview = findings.some((f) => f.severity === 'review');

  return {
    specVersion: VALDEVRA_MAP_IDENTITY.version,
    evaluatedAt: new Date().toISOString(),
    status: hasConflict ? 'conflict' : hasReview ? 'review-required' : 'compatible',
    totalComponents: sbom.totalComponents,
    classificationCounts,
    entries,
    findings,
  };
}

/**
 * Surfaces formal deprecation/migration policy rules together with every live
 * `compatibility-alias` package registered in the framework catalog (Section 22).
 */
export function buildDeprecationMigrationReport(): MapDeprecationMigrationReport {
  const entries: MapDeprecationEntry[] = FRAMEWORK_PACKAGES_CATALOG.filter(
    (pkg) => pkg.aliasStatus === 'compatibility-alias'
  ).map((pkg) => ({
    id: pkg.id,
    legacyName: pkg.npmName,
    canonicalName: pkg.canonicalNpmName,
    version: pkg.version,
    category: pkg.categoryLabel,
    status: 'compatibility-alias',
    action: 'migrate-import',
    guidance: `Replace "${pkg.npmName}" references with canonical "${pkg.canonicalNpmName}" before the next major SDK cycle.`,
  }));

  const policies: MapDeprecationPolicyRule[] = [
    {
      id: 'semver-window',
      title: 'Major-Version Deprecation Window',
      rule: 'No breaking contract removal is permitted inside minor or patch releases; deprecated APIs remain available for at least one full major cycle.',
    },
    {
      id: 'alias-policy',
      title: 'Compatibility Alias Resolution',
      rule: 'Legacy workspace aliases resolve exclusively to canonical @valdevra/* packages and are forbidden for new extension manifests.',
    },
    {
      id: 'advance-notice',
      title: 'Migration Guidance & Notice',
      rule: 'Every deprecated entry must declare its canonical replacement target and remain visible in the Governance Compatibility registry.',
    },
  ];

  return {
    specVersion: VALDEVRA_MAP_IDENTITY.version,
    evaluatedAt: new Date().toISOString(),
    totalAliases: entries.length,
    policies,
    entries,
  };
}

export interface DependencyGraphNodeInput {
  readonly npmName: string;
  readonly canonicalNpmName?: string;
  readonly requiredDeps: readonly string[];
}

/**
 * Analyzes the framework package dependency graph for circular dependencies,
 * unresolved required references, max traversal depth, and fan-in hotspots (Section 31).
 */
export function analyzePackageDependencyGraph(
  packages: readonly DependencyGraphNodeInput[] = FRAMEWORK_PACKAGES_CATALOG
): MapDependencyGraphReport {
  const aliasToNode = new Map<string, string>();
  const adj = new Map<string, string[]>();
  const fanIn = new Map<string, number>();

  for (const pkg of packages) {
    const key = pkg.npmName;
    aliasToNode.set(pkg.npmName, key);
    if (pkg.canonicalNpmName) {
      aliasToNode.set(pkg.canonicalNpmName, key);
    }
    adj.set(key, []);
    fanIn.set(key, 0);
  }

  const unresolvedRefs: MapDependencyUnresolvedRef[] = [];
  let totalEdges = 0;

  for (const pkg of packages) {
    const targets: string[] = [];
    const seen = new Set<string>();
    for (const dep of pkg.requiredDeps) {
      const resolved = aliasToNode.get(dep);
      if (!resolved) {
        unresolvedRefs.push({ packageName: pkg.npmName, missingDep: dep });
        continue;
      }
      if (seen.has(resolved)) continue;
      seen.add(resolved);
      targets.push(resolved);
      fanIn.set(resolved, (fanIn.get(resolved) ?? 0) + 1);
      totalEdges += 1;
    }
    adj.set(pkg.npmName, targets);
  }

  // DFS cycle detection + memoized depth computation
  const color = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=done
  const stack: string[] = [];
  const cycles: string[][] = [];
  const seenCycleKeys = new Set<string>();
  const depthMemo = new Map<string, number>();

  const dfs = (node: string): number => {
    const state = color.get(node) ?? 0;
    if (state === 2) return depthMemo.get(node) ?? 0;
    if (state === 1) {
      const idx = stack.indexOf(node);
      if (idx >= 0) {
        const cyclePath = [...stack.slice(idx), node];
        const minRot = cyclePath
          .slice(0, -1)
          .slice()
          .sort()
          .join('|');
        if (!seenCycleKeys.has(minRot) && cycles.length < 20) {
          seenCycleKeys.add(minRot);
          cycles.push(cyclePath);
        }
      }
      return 0;
    }
    color.set(node, 1);
    stack.push(node);
    let maxChildDepth = 0;
    for (const next of adj.get(node) ?? []) {
      const childDepth = dfs(next) + 1;
      if (childDepth > maxChildDepth) maxChildDepth = childDepth;
    }
    stack.pop();
    color.set(node, 2);
    depthMemo.set(node, maxChildDepth);
    return maxChildDepth;
  };

  let maxDepth = 0;
  let rootPackages = 0;
  for (const pkg of packages) {
    if ((adj.get(pkg.npmName)?.length ?? 0) === 0) {
      rootPackages += 1;
    }
    const d = dfs(pkg.npmName);
    if (d > maxDepth) maxDepth = d;
  }

  const topHotspots: MapDependencyHotspot[] = packages
    .map((pkg) => ({
      name: pkg.canonicalNpmName || pkg.npmName,
      fanIn: fanIn.get(pkg.npmName) ?? 0,
      fanOut: adj.get(pkg.npmName)?.length ?? 0,
    }))
    .filter((h) => h.fanIn > 0)
    .sort((a, b) => b.fanIn - a.fanIn || a.name.localeCompare(b.name))
    .slice(0, 8);

  const status: MapDependencyGraphReport['status'] =
    cycles.length > 0
      ? 'cycle-detected'
      : unresolvedRefs.length > 0
        ? 'warning'
        : 'healthy';

  return {
    specVersion: VALDEVRA_MAP_IDENTITY.version,
    evaluatedAt: new Date().toISOString(),
    status,
    totalNodes: packages.length,
    totalEdges,
    rootPackages,
    maxDepth,
    cycleCount: cycles.length,
    cycles,
    unresolvedCount: unresolvedRefs.length,
    unresolvedRefs: unresolvedRefs.slice(0, 25),
    topHotspots,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Computes structured composition, domain, lockfile, and isolation drift
 * between a baseline project manifest and a candidate manifest (Sections 6 & 31).
 */
export function diffProjectMapManifests(
  baseline: ProjectMapManifest | Record<string, unknown>,
  candidate: ProjectMapManifest | Record<string, unknown>
): MapManifestDiffReport {
  const entries: MapManifestDiffEntry[] = [];
  const base = baseline as Record<string, unknown>;
  const cand = candidate as Record<string, unknown>;

  if (base.specVersion !== cand.specVersion) {
    entries.push({
      kind: 'changed',
      field: 'specVersion',
      section: 'metadata',
      baselineValue: String(base.specVersion ?? 'missing'),
      candidateValue: String(cand.specVersion ?? 'missing'),
      message: `Specification version changed from "${String(base.specVersion ?? 'missing')}" to "${String(cand.specVersion ?? 'missing')}".`,
    });
  }

  const baseProj = asRecord(base.project);
  const candProj = asRecord(cand.project);
  for (const key of ['slug', 'name', 'status', 'domainStrategy'] as const) {
    if (baseProj?.[key] !== candProj?.[key]) {
      entries.push({
        kind: 'changed',
        field: `project.${key}`,
        section: 'project',
        baselineValue: String(baseProj?.[key] ?? 'missing'),
        candidateValue: String(candProj?.[key] ?? 'missing'),
        message: `project.${key} changed from "${String(baseProj?.[key] ?? 'missing')}" to "${String(candProj?.[key] ?? 'missing')}".`,
      });
    }
  }

  const baseDomains = Array.isArray(baseProj?.domains)
    ? new Set(
        baseProj.domains
          .map((d) => asRecord(d)?.hostname)
          .filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
          .map((h) => h.trim().toLowerCase())
      )
    : new Set<string>();
  const candDomains = Array.isArray(candProj?.domains)
    ? new Set(
        candProj.domains
          .map((d) => asRecord(d)?.hostname)
          .filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
          .map((h) => h.trim().toLowerCase())
      )
    : new Set<string>();
  for (const host of Array.from(candDomains).sort()) {
    if (!baseDomains.has(host)) {
      entries.push({
        kind: 'added',
        field: 'project.domains',
        section: 'project',
        baselineValue: '—',
        candidateValue: host,
        message: `Domain binding "${host}" added.`,
      });
    }
  }
  for (const host of Array.from(baseDomains).sort()) {
    if (!candDomains.has(host)) {
      entries.push({
        kind: 'removed',
        field: 'project.domains',
        section: 'project',
        baselineValue: host,
        candidateValue: '—',
        message: `Domain binding "${host}" removed.`,
      });
    }
  }

  const baseComp = asRecord(base.composition);
  const candComp = asRecord(cand.composition);
  for (const key of ['activeThemeId', 'activeDashboardThemeId'] as const) {
    if (baseComp?.[key] !== candComp?.[key]) {
      entries.push({
        kind: 'changed',
        field: `composition.${key}`,
        section: 'composition',
        baselineValue: String(baseComp?.[key] ?? 'null'),
        candidateValue: String(candComp?.[key] ?? 'null'),
        message: `composition.${key} changed from "${String(baseComp?.[key] ?? 'null')}" to "${String(candComp?.[key] ?? 'null')}".`,
      });
    }
  }

  const baseExt = asRecord(base.extensions);
  const candExt = asRecord(cand.extensions);
  const baselineDigest =
    typeof baseExt?.lockfileDigest === 'string' ? baseExt.lockfileDigest : null;
  const candidateDigest =
    typeof candExt?.lockfileDigest === 'string' ? candExt.lockfileDigest : null;
  const digestChanged = baselineDigest !== candidateDigest;
  if (digestChanged) {
    entries.push({
      kind: 'changed',
      field: 'extensions.lockfileDigest',
      section: 'extensions',
      baselineValue: baselineDigest ?? 'missing',
      candidateValue: candidateDigest ?? 'missing',
      message: `Lockfile digest shifted from "${baselineDigest ?? 'missing'}" to "${candidateDigest ?? 'missing'}".`,
    });
  }

  const baseLock = new Map<string, Record<string, unknown>>();
  if (Array.isArray(baseExt?.lockfile)) {
    for (const item of baseExt.lockfile) {
      const rec = asRecord(item);
      if (rec && typeof rec.id === 'string') baseLock.set(rec.id, rec);
    }
  }
  const candLock = new Map<string, Record<string, unknown>>();
  if (Array.isArray(candExt?.lockfile)) {
    for (const item of candExt.lockfile) {
      const rec = asRecord(item);
      if (rec && typeof rec.id === 'string') candLock.set(rec.id, rec);
    }
  }

  const addedExtensions: string[] = [];
  const removedExtensions: string[] = [];
  const changedExtensions: string[] = [];

  for (const id of Array.from(candLock.keys()).sort()) {
    const c = candLock.get(id)!;
    const b = baseLock.get(id);
    if (!b) {
      addedExtensions.push(id);
      entries.push({
        kind: 'added',
        field: `extensions.lockfile.${id}`,
        section: 'extensions',
        baselineValue: '—',
        candidateValue: c.enabled ? 'enabled' : 'installed',
        message: `Extension "${id}" added (${c.enabled ? 'enabled' : 'disabled'}).`,
      });
      continue;
    }
    const diffs: string[] = [];
    for (const flag of ['scope', 'enabled', 'configured', 'hasStorage'] as const) {
      if (b[flag] !== c[flag]) {
        diffs.push(`${flag}: ${String(b[flag])} → ${String(c[flag])}`);
      }
    }
    if (diffs.length > 0) {
      changedExtensions.push(id);
      entries.push({
        kind: 'changed',
        field: `extensions.lockfile.${id}`,
        section: 'extensions',
        baselineValue: `enabled=${String(b.enabled)}`,
        candidateValue: `enabled=${String(c.enabled)}`,
        message: `Extension "${id}" changed (${diffs.join(', ')}).`,
      });
    }
  }
  for (const id of Array.from(baseLock.keys()).sort()) {
    if (!candLock.has(id)) {
      removedExtensions.push(id);
      entries.push({
        kind: 'removed',
        field: `extensions.lockfile.${id}`,
        section: 'extensions',
        baselineValue: baseLock.get(id)?.enabled ? 'enabled' : 'installed',
        candidateValue: '—',
        message: `Extension "${id}" removed from project lockfile.`,
      });
    }
  }

  const baseIso = asRecord(base.isolation);
  const candIso = asRecord(cand.isolation);
  if (baseIso?.boundaryStatus !== candIso?.boundaryStatus) {
    entries.push({
      kind: 'changed',
      field: 'isolation.boundaryStatus',
      section: 'isolation',
      baselineValue: String(baseIso?.boundaryStatus ?? 'missing'),
      candidateValue: String(candIso?.boundaryStatus ?? 'missing'),
      message: `Isolation status changed from "${String(baseIso?.boundaryStatus ?? 'missing')}" to "${String(candIso?.boundaryStatus ?? 'missing')}".`,
    });
  }

  return {
    hasDrift: entries.length > 0,
    digestChanged,
    baselineDigest,
    candidateDigest,
    addedExtensions,
    removedExtensions,
    changedExtensions,
    entries,
  };
}




