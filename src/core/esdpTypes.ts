/**
 * Valdevra Studio Pro — Enterprise Software Development Platform (ESDP)
 * Core domain contracts, 12-state project lifecycle machine, governance evaluators,
 * technology classification, and secret-free integration validators.
 *
 * Architectural principle:
 * Studio manages Projects. Projects own and execute their software. Catalog administers resource distribution.
 */

export const ESDP_PLATFORM_IDENTITY = {
  productName: 'Valdevra Studio Pro',
  classification: 'Enterprise Software Development Platform (ESDP)',
  architecturalRole: 'Enterprise Development Control Plane',
  apiVersion: 'v1',
  principle: 'Studio manages Projects. Projects own and execute their software. Catalog administers resource distribution.',
  domains: [
    {
      id: 'studio',
      name: 'Valdevra Studio',
      role: 'Central administration, lifecycle orchestration, governance, auditing, workflows, monitoring, and reconstruction control plane.',
    },
    {
      id: 'projects',
      name: 'Independent Projects',
      role: 'Technology-agnostic software products that own their source code, configuration, JSON, dependencies, installed resources, databases, backups, and history.',
    },
    {
      id: 'catalog',
      name: 'Central Catalog',
      role: 'Studio-administered registry and copy-on-install distribution system. Never executes project plugins or shares mutable project runtime state.',
    },
  ],
} as const;

export const PROJECT_LIFECYCLE_STATES = [
  'created',
  'initializing',
  'active',
  'development',
  'building',
  'testing',
  'ready_for_release',
  'released',
  'maintenance',
  'archived',
  'recovery',
  'failed',
] as const;

export type ProjectLifecycleState = (typeof PROJECT_LIFECYCLE_STATES)[number];

export const PROJECT_LIFECYCLE_LABELS: Record<ProjectLifecycleState, string> = {
  created: 'Created',
  initializing: 'Initializing',
  active: 'Active',
  development: 'Development',
  building: 'Building',
  testing: 'Testing',
  ready_for_release: 'Ready for release',
  released: 'Released',
  maintenance: 'Maintenance',
  archived: 'Archived',
  recovery: 'Recovery',
  failed: 'Failed',
};

export const ALLOWED_LIFECYCLE_TRANSITIONS: Readonly<
  Record<ProjectLifecycleState, readonly ProjectLifecycleState[]>
> = {
  created: ['initializing', 'archived', 'failed'],
  initializing: ['active', 'development', 'failed', 'recovery'],
  active: ['development', 'building', 'testing', 'maintenance', 'archived', 'recovery', 'failed'],
  development: ['building', 'testing', 'active', 'maintenance', 'archived', 'recovery', 'failed'],
  building: ['testing', 'ready_for_release', 'development', 'failed', 'recovery'],
  testing: ['ready_for_release', 'development', 'building', 'failed', 'recovery'],
  ready_for_release: ['released', 'testing', 'development', 'maintenance', 'failed'],
  released: ['maintenance', 'development', 'active', 'archived', 'recovery', 'failed'],
  maintenance: ['active', 'development', 'building', 'testing', 'archived', 'recovery'],
  archived: ['recovery', 'active'],
  recovery: ['active', 'development', 'maintenance', 'archived', 'failed'],
  failed: ['recovery', 'initializing', 'development', 'archived'],
};

export function isValidLifecycleState(value: unknown): value is ProjectLifecycleState {
  return (
    typeof value === 'string' &&
    (PROJECT_LIFECYCLE_STATES as readonly string[]).includes(value)
  );
}

export function validateLifecycleTransition(
  from: ProjectLifecycleState,
  to: ProjectLifecycleState
): { ok: true } | { ok: false; code: 'NO_OP_TRANSITION' | 'INVALID_TRANSITION'; error: string } {
  if (from === to) {
    return {
      ok: false,
      code: 'NO_OP_TRANSITION',
      error: `Project is already in lifecycle state "${PROJECT_LIFECYCLE_LABELS[to]}".`,
    };
  }
  const allowed = ALLOWED_LIFECYCLE_TRANSITIONS[from] ?? [];
  if (!allowed.includes(to)) {
    return {
      ok: false,
      code: 'INVALID_TRANSITION',
      error: `Transition from "${PROJECT_LIFECYCLE_LABELS[from]}" to "${PROJECT_LIFECYCLE_LABELS[to]}" is not permitted.`,
    };
  }
  return { ok: true };
}

export type TechnologyCategory =
  | 'typescript-node'
  | 'react-vite'
  | 'valdevra-js'
  | 'valdevra-cms'
  | 'python'
  | 'go'
  | 'rust'
  | 'static-web'
  | 'polyglot'
  | 'generic';

export interface ProjectTechnologyClassification {
  category: TechnologyCategory;
  label: string;
  runtime?: string;
  frameworks: string[];
  detectedFrom: string[];
}

export function detectTechnologyClassification(
  filePaths: readonly string[],
  packageJson?: Record<string, unknown> | null
): ProjectTechnologyClassification {
  const lower = new Set(filePaths.map((p) => p.toLowerCase()));
  const deps: Record<string, unknown> = {
    ...(packageJson && typeof packageJson.dependencies === 'object' && packageJson.dependencies
      ? (packageJson.dependencies as Record<string, unknown>)
      : {}),
    ...(packageJson && typeof packageJson.devDependencies === 'object' && packageJson.devDependencies
      ? (packageJson.devDependencies as Record<string, unknown>)
      : {}),
  };
  const depKeys = Object.keys(deps).map((k) => k.toLowerCase());
  const detectedFrom: string[] = [];
  const frameworks: string[] = [];

  if (lower.has('package.json')) detectedFrom.push('package.json');
  if (lower.has('tsconfig.json')) detectedFrom.push('tsconfig.json');
  if (lower.has('requirements.txt') || lower.has('pyproject.toml')) detectedFrom.push('python manifest');
  if (lower.has('go.mod')) detectedFrom.push('go.mod');
  if (lower.has('cargo.toml')) detectedFrom.push('Cargo.toml');

  const hasValdevraCms =
    depKeys.some((k) => k.startsWith('@cmsvaldevra/') || k.startsWith('@valdevra-cms/'));
  const hasValdevraJs = depKeys.some((k) => k.includes('valdevra.js') || k === '@valdevra/core');
  const hasReact = depKeys.includes('react');
  const hasVite = depKeys.includes('vite');
  const hasPython = lower.has('requirements.txt') || lower.has('pyproject.toml') || filePaths.some((p) => p.endsWith('.py'));
  const hasGo = lower.has('go.mod') || filePaths.some((p) => p.endsWith('.go'));
  const hasRust = lower.has('cargo.toml') || filePaths.some((p) => p.endsWith('.rs'));
  const hasNode = lower.has('package.json') || lower.has('tsconfig.json');

  if (hasReact) frameworks.push('React');
  if (hasVite) frameworks.push('Vite');
  if (hasValdevraJs) frameworks.push('Valdevra.js');
  if (hasValdevraCms) frameworks.push('ValdevraCMS');
  if (depKeys.includes('express')) frameworks.push('Express');
  if (depKeys.includes('next')) frameworks.push('Next.js');
  if (depKeys.includes('tailwindcss')) frameworks.push('Tailwind CSS');

  const langCount = [hasNode, hasPython, hasGo, hasRust].filter(Boolean).length;
  if (langCount >= 2) {
    return { category: 'polyglot', label: 'Polyglot / Multi-Runtime', frameworks, detectedFrom };
  }
  if (hasValdevraCms) {
    return { category: 'valdevra-cms', label: 'ValdevraCMS Project', runtime: 'Node.js', frameworks, detectedFrom };
  }
  if (hasValdevraJs) {
    return { category: 'valdevra-js', label: 'Valdevra.js Application', runtime: 'Node.js', frameworks, detectedFrom };
  }
  if (hasReact && hasVite) {
    return { category: 'react-vite', label: 'React + Vite Application', runtime: 'Node.js / Browser', frameworks, detectedFrom };
  }
  if (hasNode) {
    return { category: 'typescript-node', label: 'Node.js / TypeScript Service', runtime: 'Node.js', frameworks, detectedFrom };
  }
  if (hasPython) {
    return { category: 'python', label: 'Python Project', runtime: 'Python', frameworks, detectedFrom };
  }
  if (hasGo) {
    return { category: 'go', label: 'Go Service', runtime: 'Go', frameworks, detectedFrom };
  }
  if (hasRust) {
    return { category: 'rust', label: 'Rust Project', runtime: 'Rust', frameworks, detectedFrom };
  }
  if (lower.has('index.html')) {
    return { category: 'static-web', label: 'Static Web Project', runtime: 'Browser', frameworks: ['HTML/CSS/JS'], detectedFrom: ['index.html'] };
  }
  return { category: 'generic', label: 'Technology-Agnostic Project', frameworks: [], detectedFrom };
}

export interface StudioModuleHealth {
  status: 'healthy' | 'degraded' | 'stopped' | 'failed';
  detail?: string;
  checkedAt: string;
}

export type StudioModuleLifecycleState =
  | 'registered'
  | 'initialized'
  | 'running'
  | 'stopped'
  | 'failed';

export interface StudioModuleSnapshot {
  id: string;
  name: string;
  domain: 'studio' | 'projects' | 'catalog';
  version: string;
  owner: string;
  description: string;
  dependencies: string[];
  requiredRole: 'authenticated' | 'project-member' | 'superadmin';
  state: StudioModuleLifecycleState;
  health: StudioModuleHealth;
}

export type StudioEventScope = 'studio' | 'project' | 'catalog';

export interface StudioEvent<TPayload = Record<string, unknown>> {
  id: string;
  type: string;
  scope: StudioEventScope;
  projectId?: string;
  actorId: string;
  timestamp: string;
  payload: Readonly<TPayload>;
}

export interface EsdpProjectRegistryMeta {
  projectId: string;
  lifecycleState: ProjectLifecycleState;
  version: string;
  repositoryUrl?: string;
  defaultBranch?: string;
  technology: ProjectTechnologyClassification;
  duplicatedFromProjectId?: string;
  isolationLevel: 'logical-app-boundary';
  lastTransitionAt: string;
  lastTransitionBy: string;
  transitionHistory: Array<{
    from: ProjectLifecycleState;
    to: ProjectLifecycleState;
    actorId: string;
    reason: string;
    timestamp: string;
  }>;
  updatedAt: string;
}

export const WORKFLOW_TEMPLATES = [
  'project_initialization',
  'source_import',
  'architecture_analysis',
  'dependency_validation',
  'resource_installation',
  'code_validation',
  'security_testing',
  'build',
  'release',
  'backup',
  'recovery',
] as const;

export type WorkflowTemplateId = (typeof WORKFLOW_TEMPLATES)[number];

export interface EsdpWorkflowStage {
  id: string;
  name: string;
  status: 'pending' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'skipped';
  requiresApproval: boolean;
  approvedBy?: string;
  approvedAt?: string;
  detail?: string;
  updatedAt: string;
}

export interface EsdpWorkflowRun {
  id: string;
  projectId: string;
  templateId: WorkflowTemplateId;
  title: string;
  status: 'queued' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled';
  triggeredBy: string;
  stages: EsdpWorkflowStage[];
  logs: Array<{ timestamp: string; level: 'info' | 'warn' | 'error'; message: string }>;
  createdAt: string;
  updatedAt: string;
}

export const WORKFLOW_STAGE_BLUEPRINTS: Readonly<
  Record<WorkflowTemplateId, ReadonlyArray<{ name: string; requiresApproval?: boolean }>>
> = {
  project_initialization: [
    { name: 'Validate project identity & ownership' },
    { name: 'Initialize isolated workspace boundaries' },
    { name: 'Record initial registry metadata' },
  ],
  source_import: [
    { name: 'Verify project authorization & backup readiness' },
    { name: 'Inspect imported source & security rules' },
    { name: 'Approve write plan', requiresApproval: true },
    { name: 'Record provenance & history' },
  ],
  architecture_analysis: [
    { name: 'Inventory project files & manifests' },
    { name: 'Detect technology stack & entry points' },
    { name: 'Generate project-scoped analysis summary' },
  ],
  dependency_validation: [
    { name: 'Separate Studio, Project, and Catalog manifests' },
    { name: 'Detect version conflicts & lifecycle scripts' },
    { name: 'Record validation outcome' },
  ],
  resource_installation: [
    { name: 'Verify Catalog provenance & SHA-256 digest' },
    { name: 'Create pre-install safety backup' },
    { name: 'Approve copy-on-install into target project', requiresApproval: true },
    { name: 'Update project-scoped installed resource registry' },
  ],
  code_validation: [
    { name: 'Validate syntax & path boundaries' },
    { name: 'Check forbidden secrets & unsafe patterns' },
    { name: 'Publish validation report' },
  ],
  security_testing: [
    { name: 'Audit secret exposure & dotfiles' },
    { name: 'Verify RBAC & cross-project isolation rules' },
    { name: 'Sign off security review', requiresApproval: true },
  ],
  build: [
    { name: 'Validate project configuration & dependencies' },
    { name: 'Verify isolated build target boundary' },
    { name: 'Record build outcome' },
  ],
  release: [
    { name: 'Verify tests & security checks completed' },
    { name: 'Approve release gate', requiresApproval: true },
    { name: 'Transition project lifecycle to Released' },
  ],
  backup: [
    { name: 'Snapshot project workspace & metadata' },
    { name: 'Compute SHA-256 integrity hash' },
    { name: 'Verify backup manifest' },
  ],
  recovery: [
    { name: 'Validate backup SHA-256 integrity' },
    { name: 'Approve isolated project restore', requiresApproval: true },
    { name: 'Verify restored project state' },
  ],
};

export type GovernancePolicyScope = 'organization' | 'project' | 'catalog' | 'resource';
export type GovernanceRuleType =
  | 'require_release_approval'
  | 'require_backup_before_install'
  | 'block_untrusted_resource_exec'
  | 'enforce_project_secret_isolation'
  | 'require_ai_explicit_scope'
  | 'custom';

export interface EsdpGovernancePolicy {
  id: string;
  name: string;
  description: string;
  scope: GovernancePolicyScope;
  projectId?: string;
  ruleType: GovernanceRuleType;
  enabled: boolean;
  enforcement: 'enforce' | 'audit';
  updatedBy: string;
  updatedAt: string;
}

export interface EsdpAuditRecord {
  id: string;
  timestamp: string;
  actorId: string;
  domain: 'studio' | 'projects' | 'catalog' | 'workflows' | 'governance' | 'integrations' | 'ai-engineering';
  action: string;
  projectId?: string;
  outcome: 'allowed' | 'denied' | 'succeeded' | 'failed';
  summary: string;
  details?: string;
}

export type IntegrationProviderKind =
  | 'git'
  | 'ci_cd'
  | 'build'
  | 'deployment'
  | 'monitoring'
  | 'notifications'
  | 'storage'
  | 'ai_provider'
  | 'external_api';

export interface EsdpIntegrationRecord {
  id: string;
  name: string;
  kind: IntegrationProviderKind;
  provider: string;
  endpointHost?: string;
  scope: 'studio' | 'project';
  projectId?: string;
  permissionScopes: string[];
  status: 'unconfigured_credentials' | 'revoked';
  secretEnvVarRef?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  revokedAt?: string;
  revokedBy?: string;
}

const FORBIDDEN_SECRET_FIELD_RE = /^(?:api[_-]?key|secret|token|password|passwd|private[_-]?key|access[_-]?key|client[_-]?secret|auth[_-]?header|bearer)$/i;

export function containsForbiddenSecretField(
  input: unknown,
  depth = 0
): string | null {
  if (depth > 8 || input === null || typeof input !== 'object') return null;
  if (Array.isArray(input)) {
    for (const item of input) {
      const hit = containsForbiddenSecretField(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_SECRET_FIELD_RE.test(key.trim())) {
      return key;
    }
    const nested = containsForbiddenSecretField(value, depth + 1);
    if (nested) return nested;
  }
  return null;
}

export function validateEndpointHost(raw: string | undefined): { ok: true; host?: string } | { ok: false; error: string } {
  if (!raw || !raw.trim()) return { ok: true, host: undefined };
  const trimmed = raw.trim();
  if (trimmed.length > 253 || /\s/.test(trimmed)) {
    return { ok: false, error: 'Endpoint host must be a valid hostname without whitespace.' };
  }
  try {
    const url = trimmed.includes('://') ? new URL(trimmed) : new URL(`https://${trimmed}`);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return { ok: false, error: 'Only http/https endpoint hosts are allowed.' };
    }
    return { ok: true, host: url.hostname.toLowerCase() };
  } catch {
    return { ok: false, error: 'Invalid endpoint host format.' };
  }
}

export type AiOperationLifecycleState =
  | 'planned'
  | 'authorized'
  | 'rejected'
  | 'completed'
  | 'rolled_back';

export interface EsdpAiOperationRecord {
  id: string;
  projectId: string;
  actorId: string;
  taskTitle: string;
  taskType:
    | 'architecture_analysis'
    | 'source_analysis'
    | 'code_generation'
    | 'refactoring'
    | 'dependency_analysis'
    | 'test_generation'
    | 'documentation'
    | 'security_analysis'
    | 'source_reconstruction';
  readScope: string[];
  writeScope: string[];
  planSummary: string;
  status: AiOperationLifecycleState;
  executionMode: 'governance-ledger-only';
  rollbackRef?: string;
  verificationNote?: string;
  createdAt: string;
  updatedAt: string;
}

export function validateAiOperationScope(input: {
  projectId: string;
  readScope: unknown;
  writeScope: unknown;
  taskTitle: unknown;
}): { ok: true; readScope: string[]; writeScope: string[]; taskTitle: string } | { ok: false; error: string } {
  if (!input.projectId || typeof input.projectId !== 'string') {
    return { ok: false, error: 'An explicit target projectId is required for every AI operation.' };
  }
  const taskTitle = typeof input.taskTitle === 'string' ? input.taskTitle.trim().slice(0, 140) : '';
  if (taskTitle.length < 3) {
    return { ok: false, error: 'A concise taskTitle (at least 3 characters) is required.' };
  }
  const normalizeScopeList = (raw: unknown): string[] | null => {
    if (!Array.isArray(raw)) return [];
    const cleaned: string[] = [];
    for (const item of raw.slice(0, 40)) {
      if (typeof item !== 'string') return null;
      const trimmed = item.trim();
      if (!trimmed) continue;
      if (
        trimmed.includes('..') ||
        trimmed.includes('\\') ||
        trimmed.includes('\0') ||
        trimmed.startsWith('/') ||
        /^[a-zA-Z]:/.test(trimmed)
      ) {
        return null;
      }
      cleaned.push(trimmed.slice(0, 180));
    }
    return cleaned;
  };

  const readScope = normalizeScopeList(input.readScope);
  const writeScope = normalizeScopeList(input.writeScope);
  if (readScope === null || writeScope === null) {
    return {
      ok: false,
      error: 'Scope entries must be safe project-relative paths without traversal (".."), absolute roots, or backslashes.',
    };
  }
  if (readScope.length === 0 && writeScope.length === 0) {
    return {
      ok: false,
      error: 'At least one explicit readScope or writeScope path must be declared.',
    };
  }
  return { ok: true, readScope, writeScope, taskTitle };
}

export function evaluateGovernanceRule(
  policies: readonly EsdpGovernancePolicy[],
  ruleType: GovernanceRuleType,
  projectId?: string
): { enforced: boolean; matchedPolicies: EsdpGovernancePolicy[] } {
  const matched = policies.filter((p) => {
    if (!p.enabled || p.ruleType !== ruleType) return false;
    if (p.scope === 'project') {
      return Boolean(projectId && p.projectId === projectId);
    }
    return true;
  });
  return {
    enforced: matched.some((p) => p.enforcement === 'enforce'),
    matchedPolicies: matched,
  };
}

export interface EsdpDependencyEntry {
  name: string;
  specifier: string;
  section: 'dependencies' | 'devDependencies' | 'peerDependencies' | 'optionalDependencies';
}

export interface EsdpProjectDependencyInventory {
  projectId: string;
  studio: {
    owner: 'studio';
    source: string;
    totalCount: number;
    entries: EsdpDependencyEntry[];
  };
  project: {
    owner: 'project';
    source: string;
    totalCount: number;
    hasManifest: boolean;
    entries: EsdpDependencyEntry[];
  };
  catalog: {
    owner: 'catalog-installed-copy';
    source: string;
    totalCount: number;
    resources: Array<{
      id: string;
      kind: string;
      name: string;
      installedPath: string;
      sha256: string;
      isolated: true;
    }>;
  };
  conflicts: Array<{
    name: string;
    studioSpecifier: string;
    projectSpecifier: string;
    note: string;
  }>;
  isolationNote: string;
}

export interface EsdpMonitoringSnapshot {
  checkedAt: string;
  uptimeSec: number;
  platform: {
    productName: string;
    classification: string;
    apiVersion: string;
    isolationMode: 'single-process-logical-isolation';
    osSandboxActive: false;
  };
  modules: StudioModuleSnapshot[];
  projects: {
    total: number;
    byLifecycleState: Record<ProjectLifecycleState, number>;
    healthyCount: number;
    warningCount: number;
    degradedCount: number;
  };
  workflows: {
    total: number;
    running: number;
    awaitingApproval: number;
    completed: number;
    failed: number;
  };
  governance: {
    totalPolicies: number;
    enforcedPolicies: number;
    auditEventCount: number;
  };
  integrations: {
    total: number;
    unconfiguredCredentials: number;
    revoked: number;
  };
  honestNotices: string[];
}

export interface EsdpIsolationFinding {
  code:
    | 'SYMLINK_DETECTED'
    | 'PATH_OUTSIDE_ROOT'
    | 'SENSITIVE_FILE_DETECTED'
    | 'CROSS_PROJECT_REFERENCE'
    | 'CATALOG_RECORD_INVALID';
  severity: 'warning' | 'critical';
  path: string;
  message: string;
}

export interface EsdpProjectIsolationReport {
  projectId: string;
  projectName: string;
  checkedAt: string;
  status: 'verified' | 'warning' | 'failed';
  isolationMode: 'single-process-logical-isolation';
  osSandboxActive: false;
  workspaceExists: boolean;
  workspaceConfined: boolean;
  scannedFiles: number;
  symlinksFound: number;
  sensitiveFilesFound: number;
  catalogCopiesCount: number;
  catalogIntegrityValid: boolean;
  findings: EsdpIsolationFinding[];
}

export interface EsdpSecurityPosture {
  checkedAt: string;
  isolationMode: 'single-process-logical-isolation';
  osSandboxActive: false;
  totals: {
    projectsChecked: number;
    projectsVerified: number;
    projectsWithWarnings: number;
    projectsFailed: number;
    totalFindings: number;
    enforcedPolicies: number;
    auditPolicies: number;
    deniedAuditEvents: number;
    unconfiguredIntegrations: number;
    revokedIntegrations: number;
  };
  isolationReports: EsdpProjectIsolationReport[];
  recentSecurityEvents: EsdpAuditRecord[];
  honestNotices: string[];
}

export interface EsdpBackupOverviewItem {
  id: string;
  projectId: string;
  projectName: string;
  label: string;
  reason: string;
  actorId: string;
  createdAt: string;
  fileCount: number;
  totalBytes: number;
  sha256: string;
  checksumPresent: boolean;
}

export interface EsdpProjectExportBundle {
  schemaVersion: 'esdp-export/1';
  exportedAt: string;
  exportedBy: string;
  secretsIncluded: false;
  project: {
    id: string;
    name: string;
    slug: string;
    status: string;
    health: string;
    blueprintId: string;
    isolationStrategy: string;
    domainStrategy: string;
    hostingProvider: string;
    createdAt: string;
    updatedAt: string;
  };
  registry: EsdpProjectRegistryMeta;
  installedCatalogResources: Array<{
    id: string;
    kind: string;
    name: string;
    installedPath: string;
    sha256: string;
    isolated: true;
  }>;
  workflows: EsdpWorkflowRun[];
  aiOperations: EsdpAiOperationRecord[];
  integrations: EsdpIntegrationRecord[];
  fileInventory: Array<{ path: string; sizeBytes: number; sha256: string }>;
}

