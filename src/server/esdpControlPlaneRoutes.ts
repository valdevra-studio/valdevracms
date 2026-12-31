/**
 * Enterprise Software Development Platform (ESDP) Control Plane Routes (`/api/studio/v1/*`).
 *
 * Enforces:
 * - Strict 401-before-404 authentication on every endpoint
 * - Server-side project ownership & RBAC checks (never trusts client projectId or role)
 * - Three-domain separation (Studio Core, Independent Projects, Central Catalog)
 * - Secret-free integration metadata registry (rejects literal credential fields)
 * - AI Engineering authorization & governance ledger (never fabricates LLM completions)
 * - Independent Project Duplication (new ID, isolated metadata & workspace copy, zero copied secrets)
 * - Atomic JSON persistence with `onProjectDeleted` cascade purge
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type Request, type Response } from 'express';
import type {
  CreateProjectInput,
  ProjectPermission,
  ValdevraProject,
} from '../../packages/cms/projects/src/types.ts';
import {
  ESDP_PLATFORM_IDENTITY,
  PROJECT_LIFECYCLE_LABELS,
  PROJECT_LIFECYCLE_STATES,
  WORKFLOW_STAGE_BLUEPRINTS,
  WORKFLOW_TEMPLATES,
  containsForbiddenSecretField,
  detectTechnologyClassification,
  evaluateGovernanceRule,
  isValidLifecycleState,
  validateAiOperationScope,
  validateEndpointHost,
  validateLifecycleTransition,
  type AiOperationLifecycleState,
  type EsdpAiOperationRecord,
  type EsdpAuditRecord,
  type EsdpBackupOverviewItem,
  type EsdpDependencyEntry,
  type EsdpGovernancePolicy,
  type EsdpIntegrationRecord,
  type EsdpIsolationFinding,
  type EsdpMonitoringSnapshot,
  type EsdpProjectDependencyInventory,
  type EsdpProjectExportBundle,
  type EsdpProjectIsolationReport,
  type EsdpProjectRegistryMeta,
  type EsdpSecurityPosture,
  type EsdpWorkflowRun,
  type GovernancePolicyScope,
  type GovernanceRuleType,
  type IntegrationProviderKind,
  type ProjectLifecycleState,
  type WorkflowTemplateId,
} from '../core/esdpTypes.ts';
import { hasUnsafeObjectKey, safeParseJsonObject } from '../core/projectSourceValidation.ts';
import type { StudioAuthService } from './studioAuth.ts';
import type { ProjectSourceStorageBridge } from './projectSourceRoutes.ts';
import { createStudioCoreKernel, type StudioCoreKernel } from './studioCoreKernel.ts';

const SAFE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/;
const DEFAULT_DATA_DIR = path.resolve(process.cwd(), '.valdevra-data', 'esdp');
const MAX_AUDIT_RECORDS = 1000;
const MAX_WORKFLOW_RUNS = 500;
const MAX_AI_OPS = 500;

export interface EsdpControlPlaneOptions {
  /** Pass `null` for in-memory isolated tests. */
  dataDir?: string | null;
  repoRoot?: string;
  authService: StudioAuthService;
  getProjects: () => ValdevraProject[];
  createProject?: (
    input: CreateProjectInput
  ) =>
    | { ok: true; project: ValdevraProject }
    | { ok: false; error: string };
  authorizeProjectPermission: (
    req: Request,
    res: Response,
    projectId: string,
    permission: ProjectPermission,
    authOptions?: { allowInactive?: boolean }
  ) => { ok: true; actorId: string } | { ok: false };
  storageBridge?: ProjectSourceStorageBridge;
  studioCore?: StudioCoreKernel;
  logger?: {
    info: (msg: string, meta?: Record<string, unknown>) => void;
    warn: (msg: string, meta?: Record<string, unknown>) => void;
  };
}

interface PersistedEsdpState {
  version: 1;
  registry: Record<string, EsdpProjectRegistryMeta>;
  workflows: EsdpWorkflowRun[];
  policies: EsdpGovernancePolicy[];
  audit: EsdpAuditRecord[];
  integrations: EsdpIntegrationRecord[];
  aiOperations: EsdpAiOperationRecord[];
}

const DEFAULT_POLICIES: EsdpGovernancePolicy[] = [
  {
    id: 'pol-release-approval',
    name: 'Require Release Approval Gate',
    description: 'Requires explicit approval when advancing a release workflow or promoting to Released lifecycle.',
    scope: 'organization',
    ruleType: 'require_release_approval',
    enabled: true,
    enforcement: 'audit',
    updatedBy: 'system',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'pol-backup-before-install',
    name: 'Backup Before Catalog Install',
    description: 'Requires a safety snapshot inside the target project prior to copy-on-install operations.',
    scope: 'catalog',
    ruleType: 'require_backup_before_install',
    enabled: true,
    enforcement: 'enforce',
    updatedBy: 'system',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'pol-no-global-exec',
    name: 'Block Global Project Plugin Execution',
    description: 'Prevents Catalog resources or project plugins from executing inside the shared Studio runtime.',
    scope: 'catalog',
    ruleType: 'block_untrusted_resource_exec',
    enabled: true,
    enforcement: 'enforce',
    updatedBy: 'system',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'pol-secret-isolation',
    name: 'Project Secret Boundary Isolation',
    description: 'Blocks storing plaintext secrets in integration metadata and scopes project secrets with project AAD.',
    scope: 'organization',
    ruleType: 'enforce_project_secret_isolation',
    enabled: true,
    enforcement: 'enforce',
    updatedBy: 'system',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'pol-ai-explicit-scope',
    name: 'Require Explicit Project Scope for AI Operations',
    description: 'Every AI engineering request must declare target projectId and relative read/write paths.',
    scope: 'organization',
    ruleType: 'require_ai_explicit_scope',
    enabled: true,
    enforcement: 'enforce',
    updatedBy: 'system',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const VALID_INTEGRATION_KINDS = new Set<IntegrationProviderKind>([
  'git',
  'ci_cd',
  'build',
  'deployment',
  'monitoring',
  'notifications',
  'storage',
  'ai_provider',
  'external_api',
]);

const VALID_GOVERNANCE_SCOPES = new Set<GovernancePolicyScope>([
  'organization',
  'project',
  'catalog',
  'resource',
]);

const VALID_RULE_TYPES = new Set<GovernanceRuleType>([
  'require_release_approval',
  'require_backup_before_install',
  'block_untrusted_resource_exec',
  'enforce_project_secret_isolation',
  'require_ai_explicit_scope',
  'custom',
]);

const VALID_AI_TASK_TYPES = new Set<EsdpAiOperationRecord['taskType']>([
  'architecture_analysis',
  'source_analysis',
  'code_generation',
  'refactoring',
  'dependency_analysis',
  'test_generation',
  'documentation',
  'security_analysis',
  'source_reconstruction',
]);

const VALID_AI_STATUS_TRANSITIONS: Readonly<Record<AiOperationLifecycleState, readonly AiOperationLifecycleState[]>> = {
  planned: ['authorized', 'rejected'],
  authorized: ['completed', 'rejected', 'rolled_back'],
  completed: ['rolled_back'],
  rejected: [],
  rolled_back: [],
};

function sanitizeText(raw: unknown, maxLen: number): string {
  return typeof raw === 'string' ? raw.trim().slice(0, maxLen) : '';
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function loadState(filePath: string): PersistedEsdpState | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedEsdpState>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      version: 1,
      registry: isObjectRecord(parsed.registry) ? (parsed.registry as Record<string, EsdpProjectRegistryMeta>) : {},
      workflows: Array.isArray(parsed.workflows) ? parsed.workflows : [],
      policies: Array.isArray(parsed.policies) && parsed.policies.length > 0 ? parsed.policies : [...DEFAULT_POLICIES],
      audit: Array.isArray(parsed.audit) ? parsed.audit : [],
      integrations: Array.isArray(parsed.integrations) ? parsed.integrations : [],
      aiOperations: Array.isArray(parsed.aiOperations) ? parsed.aiOperations : [],
    };
  } catch {
    return null;
  }
}

function saveStateAtomic(filePath: string, state: PersistedEsdpState): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

function mapLegacyStatusToLifecycle(status: ValdevraProject['status']): ProjectLifecycleState {
  if (status === 'initializing') return 'initializing';
  if (status === 'archived') return 'archived';
  if (status === 'paused') return 'maintenance';
  return 'active';
}

function extractPackageDependencies(pkg: Record<string, unknown> | null): EsdpDependencyEntry[] {
  if (!pkg) return [];
  const sections: EsdpDependencyEntry['section'][] = [
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
  ];
  const entries: EsdpDependencyEntry[] = [];
  for (const section of sections) {
    const raw = pkg[section];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    for (const [name, spec] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof spec === 'string') {
        entries.push({ name, specifier: spec, section });
      }
    }
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name));
}

function copyDirFilesSafe(
  srcDir: string,
  destDir: string,
  maxFiles = 400,
  maxTotalBytes = 16 * 1024 * 1024
): { fileCount: number; totalBytes: number } {
  let fileCount = 0;
  let totalBytes = 0;
  if (!fs.existsSync(srcDir)) return { fileCount, totalBytes };
  const resolvedSrc = path.resolve(srcDir);
  const resolvedDest = path.resolve(destDir);

  const walk = (curSrc: string, curDest: string) => {
    if (fileCount >= maxFiles || totalBytes >= maxTotalBytes) return;
    let dirents: fs.Dirent[];
    try {
      const st = fs.lstatSync(curSrc);
      if (st.isSymbolicLink() || !st.isDirectory()) return;
      dirents = fs.readdirSync(curSrc, { withFileTypes: true });
    } catch {
      return;
    }
    fs.mkdirSync(curDest, { recursive: true, mode: 0o700 });
    for (const dirent of dirents) {
      if (fileCount >= maxFiles || totalBytes >= maxTotalBytes) return;
      if (dirent.isSymbolicLink()) continue;
      if (dirent.name === 'node_modules' || dirent.name === '.git' || dirent.name === '.valdevra-data') continue;
      const nextSrc = path.resolve(curSrc, dirent.name);
      const nextDest = path.resolve(curDest, dirent.name);
      if (!nextSrc.startsWith(resolvedSrc + path.sep) || !nextDest.startsWith(resolvedDest + path.sep)) {
        continue;
      }
      if (dirent.isDirectory()) {
        walk(nextSrc, nextDest);
      } else if (dirent.isFile()) {
        const st = fs.lstatSync(nextSrc);
        if (st.isSymbolicLink() || totalBytes + st.size > maxTotalBytes) continue;
        fs.copyFileSync(nextSrc, nextDest);
        fileCount += 1;
        totalBytes += st.size;
      }
    }
  };

  walk(resolvedSrc, resolvedDest);
  return { fileCount, totalBytes };
}

function listWorkspaceRelativeFiles(workspaceDir: string, maxFiles = 250): string[] {
  const out: string[] = [];
  if (!fs.existsSync(workspaceDir)) return out;
  const resolvedBase = path.resolve(workspaceDir);
  const walk = (dir: string) => {
    if (out.length >= maxFiles) return;
    let dirents: fs.Dirent[];
    try {
      const st = fs.lstatSync(dir);
      if (st.isSymbolicLink() || !st.isDirectory()) return;
      dirents = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const d of dirents) {
      if (out.length >= maxFiles) return;
      if (d.isSymbolicLink() || d.name === 'node_modules' || d.name === '.git') continue;
      const full = path.resolve(dir, d.name);
      if (!full.startsWith(resolvedBase + path.sep)) continue;
      if (d.isDirectory()) {
        walk(full);
      } else if (d.isFile()) {
        out.push(path.relative(resolvedBase, full).split(path.sep).join('/'));
      }
    }
  };
  walk(resolvedBase);
  return out;
}

export function mountEsdpControlPlaneRoutes(app: Express, options: EsdpControlPlaneOptions) {
  const repoRoot = path.resolve(options.repoRoot ?? process.cwd());
  const dataDir = options.dataDir === null ? null : (options.dataDir ?? DEFAULT_DATA_DIR);
  const stateFile = dataDir ? path.join(dataDir, 'control-plane-state.json') : null;
  const jsonBody = express.json({ limit: '512kb' });

  const studioCore = options.studioCore ?? createStudioCoreKernel({ logger: options.logger });

  // Register core ESDP control-plane modules (idempotent check if caller passed pre-populated kernel)
  const existingIds = new Set(studioCore.getModuleSnapshots().map((m) => m.id));
  const registerIfMissing = (def: Parameters<StudioCoreKernel['registerModule']>[0]) => {
    if (!existingIds.has(def.id)) studioCore.registerModule(def);
  };
  registerIfMissing({
    id: 'studio-core',
    name: 'Studio Core Kernel',
    domain: 'studio',
    version: '1.0.0',
    owner: 'Valdevra Studio',
    description: 'Module lifecycle registry, dependency DAG resolver, DI container, and scoped event bus.',
    requiredRole: 'authenticated',
  });
  registerIfMissing({
    id: 'project-registry',
    name: 'Project Registry & Lifecycle Manager',
    domain: 'studio',
    version: '1.0.0',
    owner: 'Valdevra Studio',
    description: 'Immutable project identity, 12-state lifecycle machine, technology classification, and independent duplication.',
    dependencies: ['studio-core'],
    requiredRole: 'authenticated',
  });
  registerIfMissing({
    id: 'project-isolation',
    name: 'Project Isolation Guard',
    domain: 'studio',
    version: '1.0.0',
    owner: 'Valdevra Studio',
    description: '401-before-404 authentication, per-project RBAC, symlink blocking, and path confinement (logical Node.js boundary).',
    dependencies: ['studio-core', 'project-registry'],
    requiredRole: 'authenticated',
  });
  registerIfMissing({
    id: 'catalog-governance',
    name: 'Catalog Distribution Manager',
    domain: 'catalog',
    version: '1.0.0',
    owner: 'Central Catalog',
    description: 'Read-only Studio Catalog and copy-on-install Project Catalog with SHA-256 verification and zero shared mutable runtime.',
    dependencies: ['studio-core', 'project-isolation'],
    requiredRole: 'authenticated',
  });
  registerIfMissing({
    id: 'workflow-engine',
    name: 'Workflow Orchestration Engine',
    domain: 'studio',
    version: '1.0.0',
    owner: 'Valdevra Studio',
    description: 'Project-scoped multi-stage workflow orchestration with approval gates, retry, and cancel controls.',
    dependencies: ['project-registry', 'project-isolation'],
    requiredRole: 'project-member',
  });
  registerIfMissing({
    id: 'governance-audit',
    name: 'Enterprise Governance & Audit',
    domain: 'studio',
    version: '1.0.0',
    owner: 'Valdevra Studio',
    description: 'Organization, project, catalog, and resource policies plus append-only scoped audit trail.',
    dependencies: ['studio-core', 'project-isolation'],
    requiredRole: 'authenticated',
  });
  registerIfMissing({
    id: 'source-reconstruction',
    name: 'Source Reconstruction Engine',
    domain: 'studio',
    version: '1.0.0',
    owner: 'Valdevra Studio',
    description: 'Read-only source-to-IR inspection, security rule analysis, and project-scoped reconstruction orchestration.',
    dependencies: ['project-isolation'],
    requiredRole: 'project-member',
  });
  registerIfMissing({
    id: 'ai-governance',
    name: 'AI Engineering Governance Ledger',
    domain: 'studio',
    version: '1.0.0',
    owner: 'Valdevra Studio',
    description: 'Enforces explicit project scope, actor authorization, write boundaries, and rollback tracking for AI operations.',
    dependencies: ['governance-audit', 'project-isolation'],
    requiredRole: 'project-member',
  });
  registerIfMissing({
    id: 'integrations-registry',
    name: 'Integration Management Registry',
    domain: 'studio',
    version: '1.0.0',
    owner: 'Valdevra Studio',
    description: 'Secret-free configuration metadata, permission scopes, project bindings, and revocation for external providers.',
    dependencies: ['governance-audit'],
    requiredRole: 'authenticated',
  });

  void studioCore.bootstrap();

  const loaded = stateFile ? loadState(stateFile) : null;
  const registryMap = new Map<string, EsdpProjectRegistryMeta>(Object.entries(loaded?.registry ?? {}));
  let workflows: EsdpWorkflowRun[] = [...(loaded?.workflows ?? [])];
  let policies: EsdpGovernancePolicy[] = loaded?.policies ? [...loaded.policies] : [...DEFAULT_POLICIES];
  let auditLog: EsdpAuditRecord[] = [...(loaded?.audit ?? [])];
  let integrations: EsdpIntegrationRecord[] = [...(loaded?.integrations ?? [])];
  let aiOperations: EsdpAiOperationRecord[] = [...(loaded?.aiOperations ?? [])];

  const persistNow = () => {
    if (!stateFile) return;
    try {
      saveStateAtomic(stateFile, {
        version: 1,
        registry: Object.fromEntries(registryMap.entries()),
        workflows,
        policies,
        audit: auditLog,
        integrations,
        aiOperations,
      });
    } catch (err) {
      options.logger?.warn('Failed to persist ESDP control plane state', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const recordAudit = (entry: Omit<EsdpAuditRecord, 'id' | 'timestamp'>): EsdpAuditRecord => {
    const rec: EsdpAuditRecord = {
      id: `aud-${crypto.randomBytes(8).toString('hex')}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    auditLog = [rec, ...auditLog].slice(0, MAX_AUDIT_RECORDS);
    persistNow();
    return rec;
  };

  const inspectProjectTechnology = (projectId: string) => {
    if (!options.storageBridge) {
      return detectTechnologyClassification([], null);
    }
    const dirs = options.storageBridge.resolveProjectDirs(projectId);
    if (!dirs || !fs.existsSync(dirs.workspace)) {
      return detectTechnologyClassification([], null);
    }
    const files = listWorkspaceRelativeFiles(dirs.workspace);
    let pkg: Record<string, unknown> | null = null;
    const pkgPath = path.join(dirs.workspace, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const st = fs.lstatSync(pkgPath);
        if (!st.isSymbolicLink() && st.isFile() && st.size <= 512 * 1024) {
          const parsed = safeParseJsonObject(fs.readFileSync(pkgPath, 'utf8'));
          pkg = parsed.ok ? parsed.data : null;
        }
      } catch {
        pkg = null;
      }
    }
    return detectTechnologyClassification(files, pkg);
  };

  const getOrInitRegistryMeta = (project: ValdevraProject): EsdpProjectRegistryMeta => {
    const existing = registryMap.get(project.id);
    if (existing) {
      return existing;
    }
    const now = new Date().toISOString();
    const initialState = mapLegacyStatusToLifecycle(project.status);
    const meta: EsdpProjectRegistryMeta = {
      projectId: project.id,
      lifecycleState: initialState,
      version: '0.1.0',
      technology: inspectProjectTechnology(project.id),
      isolationLevel: 'logical-app-boundary',
      lastTransitionAt: project.createdAt || now,
      lastTransitionBy: project.ownerId || 'system',
      transitionHistory: [
        {
          from: 'created',
          to: initialState,
          actorId: project.ownerId || 'system',
          reason: 'Initialized in ESDP Project Registry.',
          timestamp: project.createdAt || now,
        },
      ],
      updatedAt: now,
    };
    registryMap.set(project.id, meta);
    return meta;
  };

  const requireAuth = (req: Request, res: Response) => {
    const actor = options.authService.resolveRequestActor(req);
    if (!actor) {
      res.status(401).json({
        code: 'AUTH_REQUIRED',
        error: 'Studio authentication required. Sign in to continue.',
      });
      return null;
    }
    return actor;
  };

  const canReadProject = (req: Request, projectId: string): boolean => {
    const actor = options.authService.resolveRequestActor(req);
    if (!actor) return false;
    if (actor.isSuperAdmin) return true;
    // Check via authorizeProjectPermission using a silent dummy response
    let allowed = true;
    const dummyRes = {
      status: () => dummyRes,
      json: () => {
        allowed = false;
        return dummyRes;
      },
    } as unknown as Response;
    const res = options.authorizeProjectPermission(req, dummyRes, projectId, 'projects:read', {
      allowInactive: true,
    });
    return res.ok && allowed;
  };

  const requireProjectAuth = (
    req: Request,
    res: Response,
    projectId: string,
    permission: ProjectPermission,
    authOptions?: { allowInactive?: boolean }
  ): { project: ValdevraProject; actorId: string; isSuperAdmin: boolean } | null => {
    const actor = requireAuth(req, res);
    if (!actor) return null;
    if (!SAFE_ID_RE.test(projectId)) {
      res.status(400).json({ code: 'INVALID_PROJECT_ID', error: 'Invalid project identifier.' });
      return null;
    }
    const project = options.getProjects().find((p) => p.id === projectId);
    if (!project) {
      res.status(404).json({ code: 'PROJECT_NOT_FOUND', error: `Project "${projectId}" was not found.` });
      return null;
    }
    const auth = options.authorizeProjectPermission(req, res, projectId, permission, authOptions);
    if (!auth.ok) return null;
    return { project, actorId: auth.actorId, isSuperAdmin: actor.isSuperAdmin };
  };

  const getVisibleProjectIds = (req: Request): Set<string> => {
    const all = options.getProjects();
    const actor = options.authService.resolveRequestActor(req);
    if (!actor) return new Set();
    if (actor.isSuperAdmin) return new Set(all.map((p) => p.id));
    return new Set(all.filter((p) => canReadProject(req, p.id)).map((p) => p.id));
  };

  // =========================================================================
  // 1. Platform Manifest, Studio Core Modules, Health & Monitoring
  // =========================================================================

  app.get('/api/studio/v1/platform', (req: Request, res: Response) => {
    if (!requireAuth(req, res)) return;
    res.json({
      ok: true,
      platform: ESDP_PLATFORM_IDENTITY,
      lifecycleStates: PROJECT_LIFECYCLE_STATES.map((id) => ({
        id,
        label: PROJECT_LIFECYCLE_LABELS[id],
      })),
      workflowTemplates: [...WORKFLOW_TEMPLATES],
      honestBoundaries: {
        isolationMode: 'single-process-logical-isolation',
        osSandboxActive: false,
        persistenceMode: dataDir ? 'atomic-json-disk' : 'memory',
        aiExecutionMode: 'governance-ledger-only',
        externalIntegrationsMode: 'metadata-registry-unconfigured-credentials',
      },
    });
  });

  app.get('/api/studio/v1/modules', (req: Request, res: Response) => {
    if (!requireAuth(req, res)) return;
    const modules = studioCore.getModuleSnapshots();
    res.json({
      ok: true,
      total: modules.length,
      runningCount: modules.filter((m) => m.state === 'running').length,
      modules,
      recentEvents: studioCore.getRecentEvents({ limit: 20 }),
    });
  });

  const buildMonitoringSnapshot = (visibleProjects: ValdevraProject[], visibleIds: Set<string>): EsdpMonitoringSnapshot => {
    const byLifecycleState = Object.fromEntries(
      PROJECT_LIFECYCLE_STATES.map((s) => [s, 0])
    ) as Record<ProjectLifecycleState, number>;
    let healthyCount = 0;
    let warningCount = 0;
    let degradedCount = 0;

    for (const proj of visibleProjects) {
      const meta = getOrInitRegistryMeta(proj);
      byLifecycleState[meta.lifecycleState] = (byLifecycleState[meta.lifecycleState] ?? 0) + 1;
      if (proj.health === 'healthy') healthyCount += 1;
      else if (proj.health === 'warning') warningCount += 1;
      else degradedCount += 1;
    }

    const visibleWorkflows = workflows.filter((w) => visibleIds.has(w.projectId));
    const visibleIntegrations = integrations.filter(
      (i) => i.scope === 'studio' || (i.projectId && visibleIds.has(i.projectId))
    );
    const visibleAuditCount = auditLog.filter(
      (a) => !a.projectId || visibleIds.has(a.projectId)
    ).length;

    return {
      checkedAt: new Date().toISOString(),
      uptimeSec: studioCore.getUptimeSec(),
      platform: {
        productName: ESDP_PLATFORM_IDENTITY.productName,
        classification: ESDP_PLATFORM_IDENTITY.classification,
        apiVersion: ESDP_PLATFORM_IDENTITY.apiVersion,
        isolationMode: 'single-process-logical-isolation',
        osSandboxActive: false,
      },
      modules: studioCore.getModuleSnapshots(),
      projects: {
        total: visibleProjects.length,
        byLifecycleState,
        healthyCount,
        warningCount,
        degradedCount,
      },
      workflows: {
        total: visibleWorkflows.length,
        running: visibleWorkflows.filter((w) => w.status === 'running' || w.status === 'queued').length,
        awaitingApproval: visibleWorkflows.filter((w) => w.status === 'awaiting_approval').length,
        completed: visibleWorkflows.filter((w) => w.status === 'completed').length,
        failed: visibleWorkflows.filter((w) => w.status === 'failed').length,
      },
      governance: {
        totalPolicies: policies.length,
        enforcedPolicies: policies.filter((p) => p.enabled && p.enforcement === 'enforce').length,
        auditEventCount: visibleAuditCount,
      },
      integrations: {
        total: visibleIntegrations.length,
        unconfiguredCredentials: visibleIntegrations.filter((i) => i.status === 'unconfigured_credentials').length,
        revoked: visibleIntegrations.filter((i) => i.status === 'revoked').length,
      },
      honestNotices: [
        'Isolation uses server-side 401-before-404 authentication, per-project RBAC, symlink blocking, and path confinement inside a single Node.js process. OS container/cgroup sandboxing requires external deployment infrastructure.',
        'External Git, CI/CD, cloud deployment, and AI provider integrations store secret-free metadata only until external credentials and webhooks are provisioned.',
        'AI Engineering operations operate as an authorized governance, planning, and rollback ledger (zero fabricated LLM outputs).',
      ],
    };
  };

  app.get('/api/studio/v1/health', (req: Request, res: Response) => {
    if (!requireAuth(req, res)) return;
    const modules = studioCore.getModuleSnapshots();
    const unhealthy = modules.filter((m) => m.health.status === 'failed' || m.health.status === 'degraded');
    res.json({
      ok: unhealthy.length === 0,
      status: unhealthy.length === 0 ? 'healthy' : 'degraded',
      uptimeSec: studioCore.getUptimeSec(),
      modulesTotal: modules.length,
      modulesHealthy: modules.filter((m) => m.health.status === 'healthy').length,
      isolationMode: 'single-process-logical-isolation',
      osSandboxActive: false,
      checkedAt: new Date().toISOString(),
    });
  });

  app.get('/api/studio/v1/monitoring', (req: Request, res: Response) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const allProjects = options.getProjects();
    const visibleIds = getVisibleProjectIds(req);
    const visibleProjects = allProjects.filter((p) => visibleIds.has(p.id));
    res.json({
      ok: true,
      snapshot: buildMonitoringSnapshot(visibleProjects, visibleIds),
    });
  });

  // =========================================================================
  // 2. Enriched Project Registry, 12-State Lifecycle & Independent Duplication
  // =========================================================================

  app.get('/api/studio/v1/projects', (req: Request, res: Response) => {
    if (!requireAuth(req, res)) return;
    const visibleIds = getVisibleProjectIds(req);
    const items = options
      .getProjects()
      .filter((p) => visibleIds.has(p.id))
      .map((project) => ({
        project,
        registry: getOrInitRegistryMeta(project),
      }));
    res.json({ ok: true, total: items.length, projects: items });
  });

  app.get('/api/studio/v1/projects/:projectId/registry', (req: Request, res: Response) => {
    const ctx = requireProjectAuth(req, res, String(req.params.projectId ?? ''), 'projects:read', {
      allowInactive: true,
    });
    if (!ctx) return;
    const meta = getOrInitRegistryMeta(ctx.project);
    const refreshedTech = inspectProjectTechnology(ctx.project.id);
    const updated: EsdpProjectRegistryMeta = {
      ...meta,
      technology: refreshedTech.category !== 'generic' ? refreshedTech : meta.technology,
    };
    registryMap.set(ctx.project.id, updated);
    res.json({ ok: true, project: ctx.project, registry: updated });
  });

  app.patch('/api/studio/v1/projects/:projectId/registry', jsonBody, (req: Request, res: Response) => {
    const ctx = requireProjectAuth(req, res, String(req.params.projectId ?? ''), 'projects:settings:write', {
      allowInactive: true,
    });
    if (!ctx) return;
    if (!isObjectRecord(req.body) || hasUnsafeObjectKey(req.body)) {
      res.status(400).json({ error: 'Invalid JSON payload.' });
      return;
    }
    const meta = getOrInitRegistryMeta(ctx.project);
    const nextVersion = sanitizeText(req.body.version, 40) || meta.version;
    const repoUrlRaw = req.body.repositoryUrl !== undefined ? sanitizeText(req.body.repositoryUrl, 300) : meta.repositoryUrl;
    if (repoUrlRaw) {
      const check = validateEndpointHost(repoUrlRaw);
      if (!check.ok) {
        res.status(400).json({ code: 'INVALID_REPO_URL', error: check.error });
        return;
      }
    }
    const nextBranch =
      req.body.defaultBranch !== undefined ? sanitizeText(req.body.defaultBranch, 120) : meta.defaultBranch;
    const updated: EsdpProjectRegistryMeta = {
      ...meta,
      version: nextVersion,
      repositoryUrl: repoUrlRaw || undefined,
      defaultBranch: nextBranch || undefined,
      updatedAt: new Date().toISOString(),
    };
    registryMap.set(ctx.project.id, updated);
    persistNow();
    recordAudit({
      actorId: ctx.actorId,
      domain: 'projects',
      action: 'project.registry.updated',
      projectId: ctx.project.id,
      outcome: 'succeeded',
      summary: `Updated ESDP registry metadata for "${ctx.project.name}" (v${updated.version}).`,
    });
    res.json({ ok: true, registry: updated });
  });

  app.post('/api/studio/v1/projects/:projectId/lifecycle', jsonBody, (req: Request, res: Response) => {
    const ctx = requireProjectAuth(req, res, String(req.params.projectId ?? ''), 'projects:settings:write', {
      allowInactive: true,
    });
    if (!ctx) return;
    if (!isObjectRecord(req.body)) {
      res.status(400).json({ error: 'Invalid request body.' });
      return;
    }
    const targetState = req.body.nextState;
    if (!isValidLifecycleState(targetState)) {
      res.status(400).json({
        code: 'INVALID_STATE',
        error: `Invalid lifecycle state. Allowed states: ${PROJECT_LIFECYCLE_STATES.join(', ')}.`,
      });
      return;
    }
    const reason = sanitizeText(req.body.reason, 240) || 'Lifecycle transition requested.';
    const approved = Boolean(req.body.approved);
    const meta = getOrInitRegistryMeta(ctx.project);

    const check = validateLifecycleTransition(meta.lifecycleState, targetState);
    if (!check.ok) {
      recordAudit({
        actorId: ctx.actorId,
        domain: 'projects',
        action: 'project.lifecycle.transition_rejected',
        projectId: ctx.project.id,
        outcome: 'denied',
        summary: `Rejected transition ${meta.lifecycleState} -> ${targetState} on "${ctx.project.name}".`,
        details: check.error,
      });
      res.status(409).json({ code: check.code, error: check.error });
      return;
    }

    if (targetState === 'released') {
      const gov = evaluateGovernanceRule(policies, 'require_release_approval', ctx.project.id);
      if (gov.enforced && !approved) {
        recordAudit({
          actorId: ctx.actorId,
          domain: 'governance',
          action: 'project.lifecycle.approval_required',
          projectId: ctx.project.id,
          outcome: 'denied',
          summary: `Blocked release promotion for "${ctx.project.name}" pending explicit approval.`,
        });
        res.status(409).json({
          code: 'APPROVAL_REQUIRED',
          error: 'Governance policy requires explicit approval (approved: true) before promoting to Released.',
        });
        return;
      }
    }

    const now = new Date().toISOString();
    const updated: EsdpProjectRegistryMeta = {
      ...meta,
      lifecycleState: targetState,
      lastTransitionAt: now,
      lastTransitionBy: ctx.actorId,
      transitionHistory: [
        {
          from: meta.lifecycleState,
          to: targetState,
          actorId: ctx.actorId,
          reason,
          timestamp: now,
        },
        ...meta.transitionHistory,
      ].slice(0, 100),
      updatedAt: now,
    };
    registryMap.set(ctx.project.id, updated);

    studioCore.emitEvent({
      type: 'project.lifecycle.changed',
      scope: 'project',
      projectId: ctx.project.id,
      actorId: ctx.actorId,
      payload: { from: meta.lifecycleState, to: targetState, reason },
    });

    recordAudit({
      actorId: ctx.actorId,
      domain: 'projects',
      action: 'project.lifecycle.transition',
      projectId: ctx.project.id,
      outcome: 'succeeded',
      summary: `Transitioned "${ctx.project.name}" from ${PROJECT_LIFECYCLE_LABELS[meta.lifecycleState]} to ${PROJECT_LIFECYCLE_LABELS[targetState]}.`,
      details: reason,
    });

    res.json({ ok: true, projectId: ctx.project.id, registry: updated });
  });

  app.post('/api/studio/v1/projects/:projectId/duplicate', jsonBody, (req: Request, res: Response) => {
    const sourceCtx = requireProjectAuth(req, res, String(req.params.projectId ?? ''), 'projects:read', {
      allowInactive: true,
    });
    if (!sourceCtx) return;
    if (!sourceCtx.isSuperAdmin) {
      res.status(403).json({
        code: 'FORBIDDEN',
        error: 'Only Studio superadmins can duplicate projects into new isolated identities.',
      });
      return;
    }
    if (!options.createProject) {
      res.status(501).json({
        code: 'DUPLICATION_UNAVAILABLE',
        error: 'Project creation bridge is not wired in this runtime.',
      });
      return;
    }
    if (!isObjectRecord(req.body)) {
      res.status(400).json({ error: 'Invalid request body.' });
      return;
    }
    const newName = sanitizeText(req.body.name, 120) || `${sourceCtx.project.name} Copy`;
    const fallbackSlug = `${sourceCtx.project.slug}-copy-${crypto.randomBytes(2).toString('hex')}`
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .slice(0, 64);
    const newSlug = sanitizeText(req.body.slug, 64).toLowerCase() || fallbackSlug;

    const created = options.createProject({
      name: newName,
      slug: newSlug,
      description: sourceCtx.project.description,
      icon: sourceCtx.project.icon,
      category: sourceCtx.project.category,
      ownerId: sourceCtx.actorId,
      blueprintId: sourceCtx.project.blueprintId,
      domainStrategy: 'path',
      isolationStrategy: sourceCtx.project.isolationStrategy,
      hostingProvider: sourceCtx.project.hostingProvider,
      dnsProvider: 'manual',
    });
    if (!created.ok) {
      res.status(400).json({ code: 'DUPLICATION_FAILED', error: created.error });
      return;
    }

    const newProject = created.project;
    let copiedFiles = 0;
    let copiedBytes = 0;

    if (options.storageBridge) {
      const srcDirs = options.storageBridge.resolveProjectDirs(sourceCtx.project.id);
      const destDirs = options.storageBridge.resolveProjectDirs(newProject.id);
      if (srcDirs && destDirs && fs.existsSync(srcDirs.workspace)) {
        const result = copyDirFilesSafe(srcDirs.workspace, destDirs.workspace);
        copiedFiles = result.fileCount;
        copiedBytes = result.totalBytes;
        // Clone installed-resources registry metadata without sharing mutable files
        const srcInstalled = options.storageBridge.readJsonSafe<unknown[]>(srcDirs.installedResourcesFile);
        if (Array.isArray(srcInstalled)) {
          options.storageBridge.writeJsonAtomic(
            destDirs.installedResourcesFile,
            JSON.parse(JSON.stringify(srcInstalled))
          );
        }
      }
    }

    const srcMeta = getOrInitRegistryMeta(sourceCtx.project);
    const now = new Date().toISOString();
    const duplicatedMeta: EsdpProjectRegistryMeta = {
      projectId: newProject.id,
      lifecycleState: 'created',
      version: srcMeta.version,
      technology: { ...srcMeta.technology, frameworks: [...srcMeta.technology.frameworks], detectedFrom: [...srcMeta.technology.detectedFrom] },
      duplicatedFromProjectId: sourceCtx.project.id,
      isolationLevel: 'logical-app-boundary',
      lastTransitionAt: now,
      lastTransitionBy: sourceCtx.actorId,
      transitionHistory: [
        {
          from: 'created',
          to: 'created',
          actorId: sourceCtx.actorId,
          reason: `Independently duplicated from "${sourceCtx.project.id}" (zero shared secrets or API keys).`,
          timestamp: now,
        },
      ],
      updatedAt: now,
    };
    registryMap.set(newProject.id, duplicatedMeta);

    studioCore.emitEvent({
      type: 'project.duplicated',
      scope: 'project',
      projectId: newProject.id,
      actorId: sourceCtx.actorId,
      payload: {
        sourceProjectId: sourceCtx.project.id,
        duplicatedProjectId: newProject.id,
        copiedFiles,
      },
    });

    recordAudit({
      actorId: sourceCtx.actorId,
      domain: 'projects',
      action: 'project.duplicated',
      projectId: newProject.id,
      outcome: 'succeeded',
      summary: `Duplicated "${sourceCtx.project.name}" into independent project "${newProject.name}" (${newProject.id}).`,
      details: `Copied ${copiedFiles} workspace file(s) (${copiedBytes} bytes). Secrets and API keys were NOT copied.`,
    });

    res.status(201).json({
      ok: true,
      sourceProjectId: sourceCtx.project.id,
      project: newProject,
      registry: duplicatedMeta,
      copiedFiles,
      copiedBytes,
      secretsCopied: false,
    });
  });

  // =========================================================================
  // 3. Separated Dependency Inventory (Studio vs Project vs Catalog)
  // =========================================================================

  app.get('/api/studio/v1/projects/:projectId/dependencies', (req: Request, res: Response) => {
    const ctx = requireProjectAuth(req, res, String(req.params.projectId ?? ''), 'projects:read', {
      allowInactive: true,
    });
    if (!ctx) return;

    let studioPkg: Record<string, unknown> | null = null;
    try {
      const studioPkgPath = path.join(repoRoot, 'package.json');
      if (fs.existsSync(studioPkgPath)) {
        const parsed = safeParseJsonObject(fs.readFileSync(studioPkgPath, 'utf8'));
        studioPkg = parsed.ok ? parsed.data : null;
      }
    } catch {
      studioPkg = null;
    }

    let projectPkg: Record<string, unknown> | null = null;
    let catalogResources: EsdpProjectDependencyInventory['catalog']['resources'] = [];

    if (options.storageBridge) {
      const dirs = options.storageBridge.resolveProjectDirs(ctx.project.id);
      if (dirs) {
        const projPkgPath = path.join(dirs.workspace, 'package.json');
        if (fs.existsSync(projPkgPath)) {
          try {
            const st = fs.lstatSync(projPkgPath);
            if (!st.isSymbolicLink() && st.isFile() && st.size <= 512 * 1024) {
              const parsed = safeParseJsonObject(fs.readFileSync(projPkgPath, 'utf8'));
              projectPkg = parsed.ok ? parsed.data : null;
            }
          } catch {
            projectPkg = null;
          }
        }
        const rawInstalled = options.storageBridge.readJsonSafe<
          Array<{ id: string; kind: string; name: string; installedPath: string; sha256: string }>
        >(dirs.installedResourcesFile);
        if (Array.isArray(rawInstalled)) {
          catalogResources = rawInstalled.map((r) => ({
            id: r.id,
            kind: r.kind,
            name: r.name,
            installedPath: r.installedPath,
            sha256: r.sha256,
            isolated: true,
          }));
        }
      }
    }

    const studioEntries = extractPackageDependencies(studioPkg);
    const projectEntries = extractPackageDependencies(projectPkg);
    const studioMap = new Map(studioEntries.map((e) => [e.name, e.specifier]));
    const conflicts: EsdpProjectDependencyInventory['conflicts'] = [];
    for (const pe of projectEntries) {
      const sSpec = studioMap.get(pe.name);
      if (sSpec && sSpec !== pe.specifier) {
        conflicts.push({
          name: pe.name,
          studioSpecifier: sSpec,
          projectSpecifier: pe.specifier,
          note: 'Version differs from Studio host; keep resolved strictly inside the project environment.',
        });
      }
    }

    const inventory: EsdpProjectDependencyInventory = {
      projectId: ctx.project.id,
      studio: {
        owner: 'studio',
        source: 'package.json',
        totalCount: studioEntries.length,
        entries: studioEntries,
      },
      project: {
        owner: 'project',
        source: `project-source/projects/${ctx.project.id}/workspace/package.json`,
        totalCount: projectEntries.length,
        hasManifest: Boolean(projectPkg),
        entries: projectEntries,
      },
      catalog: {
        owner: 'catalog-installed-copy',
        source: `project-source/projects/${ctx.project.id}/meta/installed-resources.json`,
        totalCount: catalogResources.length,
        resources: catalogResources,
      },
      conflicts,
      isolationNote:
        'Studio host dependencies are read-only reference metadata. Project dependencies and Catalog resource copies remain strictly owned by the target project.',
    };

    res.json({ ok: true, inventory });
  });

  // =========================================================================
  // 4. Workflow Orchestration Engine (Project-Scoped + Approval Gates)
  // =========================================================================

  app.get('/api/studio/v1/workflows', (req: Request, res: Response) => {
    if (!requireAuth(req, res)) return;
    const projectFilter = typeof req.query.projectId === 'string' ? req.query.projectId.trim() : '';
    const visibleIds = getVisibleProjectIds(req);
    if (projectFilter && !visibleIds.has(projectFilter)) {
      res.status(403).json({ code: 'FORBIDDEN', error: `Access denied for project "${projectFilter}".` });
      return;
    }
    const items = workflows.filter((w) => {
      if (!visibleIds.has(w.projectId)) return false;
      if (projectFilter && w.projectId !== projectFilter) return false;
      return true;
    });
    res.json({ ok: true, total: items.length, templates: [...WORKFLOW_TEMPLATES], workflows: items });
  });

  app.post('/api/studio/v1/workflows', jsonBody, (req: Request, res: Response) => {
    if (!isObjectRecord(req.body)) {
      res.status(400).json({ error: 'Invalid request body.' });
      return;
    }
    const projectId = sanitizeText(req.body.projectId, 96);
    const ctx = requireProjectAuth(req, res, projectId, 'projects:write');
    if (!ctx) return;
    const rawTemplate = sanitizeText(req.body.templateId, 60) as WorkflowTemplateId;
    if (!(WORKFLOW_TEMPLATES as readonly string[]).includes(rawTemplate)) {
      res.status(400).json({
        code: 'INVALID_TEMPLATE',
        error: `Unsupported workflow template "${rawTemplate}".`,
      });
      return;
    }
    const blueprint = WORKFLOW_STAGE_BLUEPRINTS[rawTemplate];
    const now = new Date().toISOString();
    const title = sanitizeText(req.body.title, 120) || rawTemplate.replace(/_/g, ' ');
    const stages: EsdpWorkflowRun['stages'] = blueprint.map((st, idx) => ({
      id: `stage-${idx + 1}`,
      name: st.name,
      status: idx === 0 ? 'running' : 'pending',
      requiresApproval: Boolean(st.requiresApproval),
      updatedAt: now,
    }));

    const run: EsdpWorkflowRun = {
      id: `wf-${crypto.randomBytes(6).toString('hex')}`,
      projectId: ctx.project.id,
      templateId: rawTemplate,
      title,
      status: 'running',
      triggeredBy: ctx.actorId,
      stages,
      logs: [{ timestamp: now, level: 'info', message: `Workflow "${title}" started by ${ctx.actorId}.` }],
      createdAt: now,
      updatedAt: now,
    };
    workflows = [run, ...workflows].slice(0, MAX_WORKFLOW_RUNS);
    persistNow();

    studioCore.emitEvent({
      type: 'workflow.created',
      scope: 'project',
      projectId: ctx.project.id,
      actorId: ctx.actorId,
      payload: { workflowId: run.id, templateId: rawTemplate },
    });
    recordAudit({
      actorId: ctx.actorId,
      domain: 'workflows',
      action: 'workflow.created',
      projectId: ctx.project.id,
      outcome: 'succeeded',
      summary: `Started workflow "${run.title}" on project "${ctx.project.name}".`,
    });
    res.status(201).json({ ok: true, workflow: run });
  });

  app.post('/api/studio/v1/workflows/:runId/advance', jsonBody, (req: Request, res: Response) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const runId = sanitizeText(req.params.runId, 64);
    const run = workflows.find((w) => w.id === runId);
    if (!run) {
      res.status(404).json({ code: 'WORKFLOW_NOT_FOUND', error: 'Workflow run not found.' });
      return;
    }
    const ctx = requireProjectAuth(req, res, run.projectId, 'projects:write', { allowInactive: true });
    if (!ctx) return;
    if (!isObjectRecord(req.body)) {
      res.status(400).json({ error: 'Invalid request body.' });
      return;
    }
    const action = sanitizeText(req.body.action, 24);
    const note = sanitizeText(req.body.note, 240);
    const now = new Date().toISOString();

    if (action === 'cancel') {
      run.status = 'cancelled';
      run.logs.push({ timestamp: now, level: 'warn', message: `Cancelled by ${ctx.actorId}${note ? `: ${note}` : ''}.` });
      run.updatedAt = now;
    } else if (action === 'fail') {
      const activeIdx = run.stages.findIndex((s) => s.status === 'running' || s.status === 'awaiting_approval');
      if (activeIdx >= 0) {
        run.stages[activeIdx].status = 'failed';
        run.stages[activeIdx].detail = note || 'Marked failed';
        run.stages[activeIdx].updatedAt = now;
      }
      run.status = 'failed';
      run.logs.push({ timestamp: now, level: 'error', message: `Failed by ${ctx.actorId}${note ? `: ${note}` : ''}.` });
      run.updatedAt = now;
    } else if (action === 'retry') {
      if (run.status !== 'failed' && run.status !== 'cancelled') {
        res.status(409).json({ error: 'Only failed or cancelled workflows can be retried.' });
        return;
      }
      const failedIdx = Math.max(0, run.stages.findIndex((s) => s.status === 'failed'));
      for (let i = failedIdx; i < run.stages.length; i += 1) {
        run.stages[i].status = i === failedIdx ? 'running' : 'pending';
        run.stages[i].updatedAt = now;
      }
      run.status = 'running';
      run.logs.push({ timestamp: now, level: 'info', message: `Retried from stage ${failedIdx + 1} by ${ctx.actorId}.` });
      run.updatedAt = now;
    } else if (action === 'approve' || action === 'advance') {
      const activeIdx = run.stages.findIndex((s) => s.status === 'running' || s.status === 'awaiting_approval');
      if (activeIdx < 0) {
        res.status(409).json({ error: 'Workflow has no active stage to advance.' });
        return;
      }
      const stage = run.stages[activeIdx];
      if (stage.status === 'awaiting_approval' && action !== 'approve') {
        res.status(409).json({
          code: 'APPROVAL_REQUIRED',
          error: `Stage "${stage.name}" requires explicit approval (action: "approve").`,
        });
        return;
      }
      if (stage.requiresApproval && action === 'advance' && !stage.approvedAt) {
        stage.status = 'awaiting_approval';
        stage.updatedAt = now;
        run.status = 'awaiting_approval';
        run.logs.push({ timestamp: now, level: 'info', message: `Paused at approval gate "${stage.name}".` });
        run.updatedAt = now;
      } else {
        if (stage.requiresApproval) {
          stage.approvedBy = ctx.actorId;
          stage.approvedAt = now;
        }
        stage.status = 'completed';
        stage.detail = note || stage.detail;
        stage.updatedAt = now;
        run.logs.push({
          timestamp: now,
          level: 'info',
          message: `Completed stage "${stage.name}" (${ctx.actorId}).`,
        });
        const nextStage = run.stages[activeIdx + 1];
        if (nextStage) {
          nextStage.status = nextStage.requiresApproval ? 'awaiting_approval' : 'running';
          nextStage.updatedAt = now;
          run.status = nextStage.requiresApproval ? 'awaiting_approval' : 'running';
        } else {
          run.status = 'completed';
          run.logs.push({ timestamp: now, level: 'info', message: 'Workflow completed all stages.' });
        }
        run.updatedAt = now;
      }
    } else {
      res.status(400).json({ error: 'Action must be one of: advance, approve, fail, cancel, retry.' });
      return;
    }

    persistNow();
    recordAudit({
      actorId: ctx.actorId,
      domain: 'workflows',
      action: `workflow.${action}`,
      projectId: run.projectId,
      outcome: 'succeeded',
      summary: `Workflow "${run.title}" -> ${run.status} (${action}).`,
      details: note || undefined,
    });
    res.json({ ok: true, workflow: run });
  });

  // =========================================================================
  // 5. Enterprise Governance Policies & Central Scoped Audit Log
  // =========================================================================

  app.get('/api/studio/v1/governance/policies', (req: Request, res: Response) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const visibleIds = getVisibleProjectIds(req);
    const items = actor.isSuperAdmin
      ? policies
      : policies.filter((p) => p.scope !== 'project' || (p.projectId && visibleIds.has(p.projectId)));
    res.json({ ok: true, total: items.length, policies: items });
  });

  app.post('/api/studio/v1/governance/policies', jsonBody, (req: Request, res: Response) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (!actor.isSuperAdmin) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Only Studio superadmins can create governance policies.' });
      return;
    }
    if (!isObjectRecord(req.body) || hasUnsafeObjectKey(req.body)) {
      res.status(400).json({ error: 'Invalid JSON payload.' });
      return;
    }
    const name = sanitizeText(req.body.name, 120);
    const description = sanitizeText(req.body.description, 400);
    const scope = sanitizeText(req.body.scope, 24) as GovernancePolicyScope;
    const ruleType = sanitizeText(req.body.ruleType, 48) as GovernanceRuleType;
    const enforcement = req.body.enforcement === 'audit' ? 'audit' : 'enforce';
    const projectId = req.body.projectId ? sanitizeText(req.body.projectId, 96) : undefined;
    if (name.length < 3 || !VALID_GOVERNANCE_SCOPES.has(scope) || !VALID_RULE_TYPES.has(ruleType)) {
      res.status(400).json({ error: 'Valid name, scope, and ruleType are required.' });
      return;
    }
    if (scope === 'project' && (!projectId || !options.getProjects().some((p) => p.id === projectId))) {
      res.status(400).json({ error: 'Project-scoped policies require a valid existing projectId.' });
      return;
    }
    const policy: EsdpGovernancePolicy = {
      id: `pol-${crypto.randomBytes(6).toString('hex')}`,
      name,
      description,
      scope,
      ...(scope === 'project' ? { projectId } : {}),
      ruleType,
      enabled: req.body.enabled !== false,
      enforcement,
      updatedBy: actor.id,
      updatedAt: new Date().toISOString(),
    };
    policies = [policy, ...policies];
    persistNow();
    recordAudit({
      actorId: actor.id,
      domain: 'governance',
      action: 'policy.created',
      projectId: policy.projectId,
      outcome: 'succeeded',
      summary: `Created governance policy "${policy.name}" (${policy.scope}, ${policy.enforcement}).`,
    });
    res.status(201).json({ ok: true, policy });
  });

  app.patch('/api/studio/v1/governance/policies/:policyId', jsonBody, (req: Request, res: Response) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (!actor.isSuperAdmin) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Only Studio superadmins can update governance policies.' });
      return;
    }
    const policyId = sanitizeText(req.params.policyId, 64);
    const existing = policies.find((p) => p.id === policyId);
    if (!existing) {
      res.status(404).json({ error: 'Governance policy not found.' });
      return;
    }
    const updated: EsdpGovernancePolicy = {
      ...existing,
      enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : existing.enabled,
      enforcement:
        req.body?.enforcement === 'enforce' || req.body?.enforcement === 'audit'
          ? req.body.enforcement
          : existing.enforcement,
      description:
        typeof req.body?.description === 'string'
          ? sanitizeText(req.body.description, 400)
          : existing.description,
      updatedBy: actor.id,
      updatedAt: new Date().toISOString(),
    };
    policies = policies.map((p) => (p.id === policyId ? updated : p));
    persistNow();
    recordAudit({
      actorId: actor.id,
      domain: 'governance',
      action: 'policy.updated',
      projectId: updated.projectId,
      outcome: 'succeeded',
      summary: `Updated policy "${updated.name}" (enabled=${updated.enabled}, ${updated.enforcement}).`,
    });
    res.json({ ok: true, policy: updated });
  });

  app.delete('/api/studio/v1/governance/policies/:policyId', (req: Request, res: Response) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (!actor.isSuperAdmin) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Only Studio superadmins can delete governance policies.' });
      return;
    }
    const policyId = sanitizeText(req.params.policyId, 64);
    const existing = policies.find((p) => p.id === policyId);
    if (!existing) {
      res.status(404).json({ error: 'Governance policy not found.' });
      return;
    }
    policies = policies.filter((p) => p.id !== policyId);
    persistNow();
    recordAudit({
      actorId: actor.id,
      domain: 'governance',
      action: 'policy.deleted',
      projectId: existing.projectId,
      outcome: 'succeeded',
      summary: `Deleted governance policy "${existing.name}".`,
    });
    res.json({ ok: true, deletedPolicyId: policyId });
  });

  app.get('/api/studio/v1/audit', (req: Request, res: Response) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const projectFilter = typeof req.query.projectId === 'string' ? req.query.projectId.trim() : '';
    const domainFilter = typeof req.query.domain === 'string' ? req.query.domain.trim() : '';
    const actorFilter = typeof req.query.actorId === 'string' ? req.query.actorId.trim() : '';
    const limit = Math.min(Math.max(1, Number(req.query.limit) || 100), 250);
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const visibleIds = getVisibleProjectIds(req);

    if (projectFilter && !actor.isSuperAdmin && !visibleIds.has(projectFilter)) {
      res.status(403).json({ code: 'FORBIDDEN', error: `Access denied for project "${projectFilter}" audit trail.` });
      return;
    }

    const filtered = auditLog.filter((ev) => {
      if (!actor.isSuperAdmin) {
        if (!ev.projectId || !visibleIds.has(ev.projectId)) return false;
      }
      if (projectFilter && ev.projectId !== projectFilter) return false;
      if (domainFilter && ev.domain !== domainFilter) return false;
      if (actorFilter && ev.actorId !== actorFilter) return false;
      return true;
    });

    res.json({
      ok: true,
      total: filtered.length,
      limit,
      offset,
      records: filtered.slice(offset, offset + limit),
    });
  });

  // =========================================================================
  // 6. Controlled Secret-Free Integration Registry
  // =========================================================================

  app.get('/api/studio/v1/integrations', (req: Request, res: Response) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const visibleIds = getVisibleProjectIds(req);
    const projectFilter = typeof req.query.projectId === 'string' ? req.query.projectId.trim() : '';
    if (projectFilter && !actor.isSuperAdmin && !visibleIds.has(projectFilter)) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Access denied for project integrations.' });
      return;
    }
    const items = integrations.filter((i) => {
      if (!actor.isSuperAdmin && i.scope === 'project' && (!i.projectId || !visibleIds.has(i.projectId))) {
        return false;
      }
      if (projectFilter && i.projectId !== projectFilter) return false;
      return true;
    });
    res.json({ ok: true, total: items.length, integrations: items });
  });

  app.post('/api/studio/v1/integrations', jsonBody, (req: Request, res: Response) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (!isObjectRecord(req.body) || hasUnsafeObjectKey(req.body)) {
      res.status(400).json({ error: 'Invalid JSON payload.' });
      return;
    }
    const secretHit = containsForbiddenSecretField(req.body);
    if (secretHit) {
      res.status(400).json({
        code: 'SECRET_FIELD_FORBIDDEN',
        error: `Plaintext credential field "${secretHit}" is rejected. Reference a server environment variable name via "secretEnvVarRef" instead.`,
      });
      return;
    }
    const scope = req.body.scope === 'project' ? 'project' : 'studio';
    const projectId = scope === 'project' ? sanitizeText(req.body.projectId, 96) : undefined;
    if (scope === 'studio' && !actor.isSuperAdmin) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Only Studio superadmins can register Studio-level integrations.' });
      return;
    }
    if (scope === 'project') {
      const ctx = requireProjectAuth(req, res, projectId ?? '', 'projects:settings:write');
      if (!ctx) return;
    }
    const name = sanitizeText(req.body.name, 120);
    const kind = sanitizeText(req.body.kind, 32) as IntegrationProviderKind;
    const provider = sanitizeText(req.body.provider, 80);
    if (name.length < 2 || !VALID_INTEGRATION_KINDS.has(kind) || provider.length < 2) {
      res.status(400).json({ error: 'Valid name, kind, and provider are required.' });
      return;
    }
    const hostCheck = validateEndpointHost(
      typeof req.body.endpointHost === 'string' ? req.body.endpointHost : undefined
    );
    if (!hostCheck.ok) {
      res.status(400).json({ error: hostCheck.error });
      return;
    }
    const envRef = sanitizeText(req.body.secretEnvVarRef, 80).toUpperCase();
    if (envRef && !/^[A-Z][A-Z0-9_]{1,79}$/.test(envRef)) {
      res.status(400).json({ error: 'secretEnvVarRef must be an uppercase environment variable name.' });
      return;
    }
    const permissionScopes = Array.isArray(req.body.permissionScopes)
      ? req.body.permissionScopes
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .map((s) => s.trim().slice(0, 64))
          .slice(0, 20)
      : [];
    const now = new Date().toISOString();
    const record: EsdpIntegrationRecord = {
      id: `int-${crypto.randomBytes(6).toString('hex')}`,
      name,
      kind,
      provider,
      endpointHost: hostCheck.host,
      scope,
      ...(scope === 'project' ? { projectId } : {}),
      permissionScopes,
      status: 'unconfigured_credentials',
      secretEnvVarRef: envRef || undefined,
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now,
    };
    integrations = [record, ...integrations];
    persistNow();
    recordAudit({
      actorId: actor.id,
      domain: 'integrations',
      action: 'integration.registered',
      projectId: record.projectId,
      outcome: 'succeeded',
      summary: `Registered ${record.kind} integration "${record.name}" (${record.provider}, secret-free metadata).`,
    });
    res.status(201).json({ ok: true, integration: record });
  });

  app.post('/api/studio/v1/integrations/:id/revoke', (req: Request, res: Response) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const id = sanitizeText(req.params.id, 64);
    const existing = integrations.find((i) => i.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Integration not found.' });
      return;
    }
    if (existing.scope === 'studio' && !actor.isSuperAdmin) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Only Studio superadmins can revoke Studio integrations.' });
      return;
    }
    if (existing.scope === 'project' && existing.projectId) {
      const ctx = requireProjectAuth(req, res, existing.projectId, 'projects:settings:write', { allowInactive: true });
      if (!ctx) return;
    }
    const now = new Date().toISOString();
    existing.status = 'revoked';
    existing.revokedAt = now;
    existing.revokedBy = actor.id;
    existing.updatedAt = now;
    persistNow();
    recordAudit({
      actorId: actor.id,
      domain: 'integrations',
      action: 'integration.revoked',
      projectId: existing.projectId,
      outcome: 'succeeded',
      summary: `Revoked integration "${existing.name}".`,
    });
    res.json({ ok: true, integration: existing });
  });

  app.delete('/api/studio/v1/integrations/:id', (req: Request, res: Response) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const id = sanitizeText(req.params.id, 64);
    const existing = integrations.find((i) => i.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Integration not found.' });
      return;
    }
    if (existing.scope === 'studio' && !actor.isSuperAdmin) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Only Studio superadmins can delete Studio integrations.' });
      return;
    }
    if (existing.scope === 'project' && existing.projectId) {
      const ctx = requireProjectAuth(req, res, existing.projectId, 'projects:settings:write', { allowInactive: true });
      if (!ctx) return;
    }
    integrations = integrations.filter((i) => i.id !== id);
    persistNow();
    recordAudit({
      actorId: actor.id,
      domain: 'integrations',
      action: 'integration.deleted',
      projectId: existing.projectId,
      outcome: 'succeeded',
      summary: `Removed integration "${existing.name}".`,
    });
    res.json({ ok: true, deletedId: id });
  });

  // =========================================================================
  // 7. AI Engineering Authorization & Governance Ledger (Zero Fake LLM Calls)
  // =========================================================================

  app.get('/api/studio/v1/ai-operations', (req: Request, res: Response) => {
    if (!requireAuth(req, res)) return;
    const projectFilter = typeof req.query.projectId === 'string' ? req.query.projectId.trim() : '';
    const visibleIds = getVisibleProjectIds(req);
    if (projectFilter && !visibleIds.has(projectFilter)) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Access denied for project AI operations.' });
      return;
    }
    const items = aiOperations.filter((op) => {
      if (!visibleIds.has(op.projectId)) return false;
      if (projectFilter && op.projectId !== projectFilter) return false;
      return true;
    });
    res.json({
      ok: true,
      executionMode: 'governance-ledger-only',
      total: items.length,
      operations: items,
    });
  });

  app.post('/api/studio/v1/ai-operations', jsonBody, (req: Request, res: Response) => {
    if (!isObjectRecord(req.body)) {
      res.status(400).json({ error: 'Invalid request body.' });
      return;
    }
    const projectId = sanitizeText(req.body.projectId, 96);
    const ctx = requireProjectAuth(req, res, projectId, 'projects:write');
    if (!ctx) return;
    const taskType = sanitizeText(req.body.taskType, 40) as EsdpAiOperationRecord['taskType'];
    if (!VALID_AI_TASK_TYPES.has(taskType)) {
      res.status(400).json({ error: 'Invalid AI operation taskType.' });
      return;
    }
    const scopeCheck = validateAiOperationScope({
      projectId: ctx.project.id,
      readScope: req.body.readScope,
      writeScope: req.body.writeScope,
      taskTitle: req.body.taskTitle,
    });
    if (!scopeCheck.ok) {
      res.status(400).json({ code: 'INVALID_AI_SCOPE', error: scopeCheck.error });
      return;
    }
    const now = new Date().toISOString();
    const record: EsdpAiOperationRecord = {
      id: `aiop-${crypto.randomBytes(6).toString('hex')}`,
      projectId: ctx.project.id,
      actorId: ctx.actorId,
      taskTitle: scopeCheck.taskTitle,
      taskType,
      readScope: scopeCheck.readScope,
      writeScope: scopeCheck.writeScope,
      planSummary: sanitizeText(req.body.planSummary, 1000) || 'Pending explicit engineering plan.',
      status: 'planned',
      executionMode: 'governance-ledger-only',
      rollbackRef: sanitizeText(req.body.rollbackRef, 120) || undefined,
      createdAt: now,
      updatedAt: now,
    };
    aiOperations = [record, ...aiOperations].slice(0, MAX_AI_OPS);
    persistNow();
    recordAudit({
      actorId: ctx.actorId,
      domain: 'ai-engineering',
      action: 'ai.operation.planned',
      projectId: record.projectId,
      outcome: 'allowed',
      summary: `Planned AI engineering operation "${record.taskTitle}" on project "${ctx.project.name}".`,
    });
    res.status(201).json({ ok: true, operation: record });
  });

  app.post('/api/studio/v1/ai-operations/:opId/status', jsonBody, (req: Request, res: Response) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const opId = sanitizeText(req.params.opId, 64);
    const op = aiOperations.find((item) => item.id === opId);
    if (!op) {
      res.status(404).json({ error: 'AI operation record not found.' });
      return;
    }
    const ctx = requireProjectAuth(req, res, op.projectId, 'projects:write', { allowInactive: true });
    if (!ctx) return;
    const nextStatus = sanitizeText(req.body?.status, 24) as AiOperationLifecycleState;
    const allowed = VALID_AI_STATUS_TRANSITIONS[op.status] ?? [];
    if (!allowed.includes(nextStatus)) {
      res.status(409).json({
        code: 'INVALID_AI_TRANSITION',
        error: `Cannot move AI operation from "${op.status}" to "${nextStatus}".`,
      });
      return;
    }
    op.status = nextStatus;
    if (typeof req.body?.verificationNote === 'string') {
      op.verificationNote = sanitizeText(req.body.verificationNote, 400);
    }
    if (typeof req.body?.rollbackRef === 'string') {
      op.rollbackRef = sanitizeText(req.body.rollbackRef, 120);
    }
    op.updatedAt = new Date().toISOString();
    persistNow();
    recordAudit({
      actorId: ctx.actorId,
      domain: 'ai-engineering',
      action: `ai.operation.${nextStatus}`,
      projectId: op.projectId,
      outcome: 'succeeded',
      summary: `AI operation "${op.taskTitle}" transitioned to ${nextStatus}.`,
    });
    res.json({ ok: true, operation: op });
  });

  // =========================================================================
  // 8. Live Project Isolation Verification, Security Posture, Backups & Export
  // =========================================================================

  const SENSITIVE_WORKSPACE_FILE_RE = /^(?:\.env(?!\.example$)(?:\..+)?|.*\.(?:pem|key|p12|pfx|keystore)|id_rsa|id_ed25519)$/i;
  const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;
  const MAX_ISOLATION_SCAN_ENTRIES = 2000;

  const verifyProjectIsolation = (project: ValdevraProject): EsdpProjectIsolationReport => {
    const checkedAt = new Date().toISOString();
    const findings: EsdpIsolationFinding[] = [];
    let workspaceExists = false;
    let workspaceConfined = true;
    let scannedFiles = 0;
    let symlinksFound = 0;
    let sensitiveFilesFound = 0;
    let catalogCopiesCount = 0;
    let catalogIntegrityValid = true;

    if (options.storageBridge) {
      const dirs = options.storageBridge.resolveProjectDirs(project.id);
      if (!dirs) {
        workspaceConfined = false;
        findings.push({
          code: 'PATH_OUTSIDE_ROOT',
          severity: 'critical',
          path: project.id,
          message: 'Project directory could not be resolved safely inside projects root.',
        });
      } else {
        const expectedParent = path.resolve(options.storageBridge.projectsRoot) + path.sep;
        const resolvedRoot = path.resolve(dirs.root);
        const resolvedWorkspace = path.resolve(dirs.workspace);
        if (!resolvedRoot.startsWith(expectedParent) || !resolvedWorkspace.startsWith(resolvedRoot + path.sep)) {
          workspaceConfined = false;
          findings.push({
            code: 'PATH_OUTSIDE_ROOT',
            severity: 'critical',
            path: project.id,
            message: 'Resolved project workspace escapes the confined projects root boundary.',
          });
        } else if (fs.existsSync(dirs.workspace)) {
          workspaceExists = true;
          const queue: string[] = [dirs.workspace];
          let seenEntries = 0;
          const otherProjectIds = options
            .getProjects()
            .filter((p) => p.id !== project.id)
            .map((p) => p.id);

          while (queue.length > 0 && seenEntries < MAX_ISOLATION_SCAN_ENTRIES) {
            const currentDir = queue.shift()!;
            let dirEntries: fs.Dirent[] = [];
            try {
              dirEntries = fs.readdirSync(currentDir, { withFileTypes: true });
            } catch {
              continue;
            }
            for (const entry of dirEntries) {
              if (seenEntries >= MAX_ISOLATION_SCAN_ENTRIES) break;
              seenEntries += 1;
              const fullPath = path.join(currentDir, entry.name);
              const relPath = path.relative(dirs.workspace, fullPath).replace(/\\/g, '/');
              let st: fs.Stats;
              try {
                st = fs.lstatSync(fullPath);
              } catch {
                continue;
              }
              if (st.isSymbolicLink()) {
                symlinksFound += 1;
                findings.push({
                  code: 'SYMLINK_DETECTED',
                  severity: 'critical',
                  path: relPath,
                  message: 'Symbolic link inside project workspace breaks confinement guarantees.',
                });
                continue;
              }
              if (st.isDirectory()) {
                if (entry.name !== 'node_modules' && entry.name !== '.git') {
                  queue.push(fullPath);
                }
                continue;
              }
              if (!st.isFile()) continue;
              scannedFiles += 1;

              if (SENSITIVE_WORKSPACE_FILE_RE.test(entry.name)) {
                sensitiveFilesFound += 1;
                findings.push({
                  code: 'SENSITIVE_FILE_DETECTED',
                  severity: 'warning',
                  path: relPath,
                  message: 'Sensitive credential/key filename detected inside project workspace.',
                });
              }

              if (otherProjectIds.length > 0 && st.size <= 128 * 1024 && /\.(?:[cm]?[jt]sx?|json|ya?ml|toml|env|md)$/i.test(entry.name)) {
                try {
                  const text = fs.readFileSync(fullPath, 'utf8');
                  for (const otherId of otherProjectIds) {
                    if (otherId.length >= 4 && text.includes(`projects/${otherId}/`)) {
                      findings.push({
                        code: 'CROSS_PROJECT_REFERENCE',
                        severity: 'warning',
                        path: relPath,
                        message: `References another project path ("projects/${otherId}/").`,
                      });
                      break;
                    }
                  }
                } catch {
                  // Ignore unreadable file
                }
              }
            }
          }
        }

        const rawInstalled = options.storageBridge.readJsonSafe<
          Array<{ id?: string; kind?: string; name?: string; installedPath?: string; sha256?: string; isolated?: boolean }>
        >(dirs.installedResourcesFile);
        if (Array.isArray(rawInstalled)) {
          catalogCopiesCount = rawInstalled.length;
          for (const rec of rawInstalled) {
            const validDigest = typeof rec.sha256 === 'string' && SHA256_HEX_RE.test(rec.sha256);
            const validIsolation = rec.isolated === true;
            const validPath =
              typeof rec.installedPath === 'string' &&
              !rec.installedPath.includes('..') &&
              !rec.installedPath.startsWith('/');
            if (!validDigest || !validIsolation || !validPath) {
              catalogIntegrityValid = false;
              findings.push({
                code: 'CATALOG_RECORD_INVALID',
                severity: 'critical',
                path: typeof rec.installedPath === 'string' ? rec.installedPath : String(rec.id ?? 'unknown'),
                message: 'Installed Catalog copy record is missing valid SHA-256 digest, isolation marker, or confined path.',
              });
            }
          }
        }
      }
    }

    const hasCritical = findings.some((f) => f.severity === 'critical');
    const hasWarning = findings.some((f) => f.severity === 'warning');
    return {
      projectId: project.id,
      projectName: project.name,
      checkedAt,
      status: hasCritical ? 'failed' : hasWarning ? 'warning' : 'verified',
      isolationMode: 'single-process-logical-isolation',
      osSandboxActive: false,
      workspaceExists,
      workspaceConfined,
      scannedFiles,
      symlinksFound,
      sensitiveFilesFound,
      catalogCopiesCount,
      catalogIntegrityValid,
      findings,
    };
  };

  app.get('/api/studio/v1/isolation/report', (req: Request, res: Response) => {
    if (!requireAuth(req, res)) return;
    const visibleIds = getVisibleProjectIds(req);
    const reports = options
      .getProjects()
      .filter((p) => visibleIds.has(p.id))
      .map((p) => verifyProjectIsolation(p));
    res.json({
      ok: true,
      isolationMode: 'single-process-logical-isolation',
      osSandboxActive: false,
      total: reports.length,
      reports,
    });
  });

  app.post('/api/studio/v1/projects/:projectId/isolation/verify', (req: Request, res: Response) => {
    const ctx = requireProjectAuth(req, res, String(req.params.projectId ?? ''), 'projects:read', {
      allowInactive: true,
    });
    if (!ctx) return;
    const report = verifyProjectIsolation(ctx.project);
    studioCore.emitEvent({
      type: 'project.isolation.verified',
      scope: 'project',
      projectId: ctx.project.id,
      actorId: ctx.actorId,
      payload: {
        status: report.status,
        findingsCount: report.findings.length,
        symlinksFound: report.symlinksFound,
      },
    });
    recordAudit({
      actorId: ctx.actorId,
      domain: 'projects',
      action: 'project.isolation.verified',
      projectId: ctx.project.id,
      outcome: report.status === 'failed' ? 'failed' : 'succeeded',
      summary: `Isolation verification on "${ctx.project.name}": ${report.status} (${report.findings.length} finding(s)).`,
    });
    res.json({ ok: true, report });
  });

  app.get('/api/studio/v1/security/posture', (req: Request, res: Response) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const visibleIds = getVisibleProjectIds(req);
    const visibleProjects = options.getProjects().filter((p) => visibleIds.has(p.id));
    const isolationReports = visibleProjects.map((p) => verifyProjectIsolation(p));
    const visibleIntegrations = integrations.filter(
      (i) => (actor.isSuperAdmin && i.scope === 'studio') || (i.projectId && visibleIds.has(i.projectId))
    );
    const visibleAudit = auditLog.filter(
      (ev) => actor.isSuperAdmin || (ev.projectId && visibleIds.has(ev.projectId))
    );
    const recentSecurityEvents = visibleAudit
      .filter((ev) => ev.outcome === 'denied' || ev.outcome === 'failed' || ev.domain === 'governance' || ev.action.includes('isolation'))
      .slice(0, 20);

    const posture: EsdpSecurityPosture = {
      checkedAt: new Date().toISOString(),
      isolationMode: 'single-process-logical-isolation',
      osSandboxActive: false,
      totals: {
        projectsChecked: isolationReports.length,
        projectsVerified: isolationReports.filter((r) => r.status === 'verified').length,
        projectsWithWarnings: isolationReports.filter((r) => r.status === 'warning').length,
        projectsFailed: isolationReports.filter((r) => r.status === 'failed').length,
        totalFindings: isolationReports.reduce((sum, r) => sum + r.findings.length, 0),
        enforcedPolicies: policies.filter((p) => p.enabled && p.enforcement === 'enforce').length,
        auditPolicies: policies.filter((p) => p.enabled && p.enforcement === 'audit').length,
        deniedAuditEvents: visibleAudit.filter((ev) => ev.outcome === 'denied').length,
        unconfiguredIntegrations: visibleIntegrations.filter((i) => i.status === 'unconfigured_credentials').length,
        revokedIntegrations: visibleIntegrations.filter((i) => i.status === 'revoked').length,
      },
      isolationReports,
      recentSecurityEvents,
      honestNotices: [
        'Isolation verification checks logical path confinement, symlink absence, sensitive filenames, cross-project path references, and Catalog SHA-256 metadata inside a single Node.js process.',
        'OS-level container/cgroup sandboxing for untrusted code execution requires external deployment infrastructure.',
        'Integration entries store secret-free metadata only; raw keys and tokens are rejected server-side.',
      ],
    };
    res.json({ ok: true, posture });
  });

  app.get('/api/studio/v1/backups/overview', (req: Request, res: Response) => {
    if (!requireAuth(req, res)) return;
    const visibleIds = getVisibleProjectIds(req);
    const items: EsdpBackupOverviewItem[] = [];
    if (options.storageBridge) {
      for (const proj of options.getProjects()) {
        if (!visibleIds.has(proj.id)) continue;
        const dirs = options.storageBridge.resolveProjectDirs(proj.id);
        if (!dirs) continue;
        const backupsDir = path.join(dirs.root, 'backups');
        if (!fs.existsSync(backupsDir)) continue;
        let files: string[] = [];
        try {
          files = fs.readdirSync(backupsDir).filter((f) => f.endsWith('.json'));
        } catch {
          continue;
        }
        for (const name of files) {
          const fp = path.join(backupsDir, name);
          try {
            const st = fs.lstatSync(fp);
            if (st.isSymbolicLink() || !st.isFile()) continue;
            const rec = options.storageBridge.readJsonSafe<{
              id?: string;
              projectId?: string;
              label?: string;
              reason?: string;
              actorId?: string;
              createdAt?: string;
              fileCount?: number;
              totalBytes?: number;
              sha256?: string;
            }>(fp);
            if (!rec || rec.projectId !== proj.id || !rec.id) continue;
            items.push({
              id: rec.id,
              projectId: proj.id,
              projectName: proj.name,
              label: rec.label ?? rec.id,
              reason: rec.reason ?? 'Snapshot',
              actorId: rec.actorId ?? 'system',
              createdAt: rec.createdAt ?? '',
              fileCount: typeof rec.fileCount === 'number' ? rec.fileCount : 0,
              totalBytes: typeof rec.totalBytes === 'number' ? rec.totalBytes : 0,
              sha256: typeof rec.sha256 === 'string' ? rec.sha256 : '',
              checksumPresent: typeof rec.sha256 === 'string' && SHA256_HEX_RE.test(rec.sha256),
            });
          } catch {
            // Skip invalid record
          }
        }
      }
    }
    items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    res.json({
      ok: true,
      total: items.length,
      backups: items,
      isolationNote:
        'Each backup belongs strictly to one project and can only be downloaded or restored inside that project context.',
    });
  });

  app.get('/api/studio/v1/projects/:projectId/export', (req: Request, res: Response) => {
    const ctx = requireProjectAuth(req, res, String(req.params.projectId ?? ''), 'projects:read', {
      allowInactive: true,
    });
    if (!ctx) return;

    const registry = getOrInitRegistryMeta(ctx.project);
    let installedCatalogResources: EsdpProjectExportBundle['installedCatalogResources'] = [];
    const fileInventory: EsdpProjectExportBundle['fileInventory'] = [];

    if (options.storageBridge) {
      const dirs = options.storageBridge.resolveProjectDirs(ctx.project.id);
      if (dirs) {
        const rawInstalled = options.storageBridge.readJsonSafe<
          Array<{ id: string; kind: string; name: string; installedPath: string; sha256: string }>
        >(dirs.installedResourcesFile);
        if (Array.isArray(rawInstalled)) {
          installedCatalogResources = rawInstalled.map((r) => ({
            id: r.id,
            kind: r.kind,
            name: r.name,
            installedPath: r.installedPath,
            sha256: r.sha256,
            isolated: true,
          }));
        }
        if (fs.existsSync(dirs.workspace)) {
          const queue: string[] = [dirs.workspace];
          let count = 0;
          while (queue.length > 0 && count < MAX_ISOLATION_SCAN_ENTRIES) {
            const current = queue.shift()!;
            let entries: fs.Dirent[] = [];
            try {
              entries = fs.readdirSync(current, { withFileTypes: true });
            } catch {
              continue;
            }
            for (const entry of entries) {
              if (count >= MAX_ISOLATION_SCAN_ENTRIES) break;
              const full = path.join(current, entry.name);
              const rel = path.relative(dirs.workspace, full).replace(/\\/g, '/');
              try {
                const st = fs.lstatSync(full);
                if (st.isSymbolicLink()) continue;
                if (st.isDirectory()) {
                  if (entry.name !== 'node_modules' && entry.name !== '.git') queue.push(full);
                  continue;
                }
                if (!st.isFile() || SENSITIVE_WORKSPACE_FILE_RE.test(entry.name)) continue;
                const hash =
                  st.size <= 2 * 1024 * 1024
                    ? crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex')
                    : 'skipped-large-file';
                fileInventory.push({ path: rel, sizeBytes: st.size, sha256: hash });
                count += 1;
              } catch {
                // Skip unreadable file
              }
            }
          }
        }
      }
    }

    const bundle: EsdpProjectExportBundle = {
      schemaVersion: 'esdp-export/1',
      exportedAt: new Date().toISOString(),
      exportedBy: ctx.actorId,
      secretsIncluded: false,
      project: {
        id: ctx.project.id,
        name: ctx.project.name,
        slug: ctx.project.slug,
        status: ctx.project.status,
        health: ctx.project.health,
        blueprintId: ctx.project.blueprintId,
        isolationStrategy: ctx.project.isolationStrategy,
        domainStrategy: ctx.project.domainStrategy,
        hostingProvider: ctx.project.hostingProvider,
        createdAt: ctx.project.createdAt,
        updatedAt: ctx.project.updatedAt,
      },
      registry,
      installedCatalogResources,
      workflows: workflows.filter((w) => w.projectId === ctx.project.id),
      aiOperations: aiOperations.filter((op) => op.projectId === ctx.project.id),
      integrations: integrations.filter((i) => i.scope === 'project' && i.projectId === ctx.project.id),
      fileInventory,
    };

    recordAudit({
      actorId: ctx.actorId,
      domain: 'projects',
      action: 'project.exported',
      projectId: ctx.project.id,
      outcome: 'succeeded',
      summary: `Exported safe ESDP manifest bundle for "${ctx.project.name}" (${fileInventory.length} file entries, zero secrets).`,
    });

    res.json({ ok: true, bundle });
  });

  const purgeProjectData = (projectId: string): boolean => {
    let removed = false;
    if (registryMap.delete(projectId)) removed = true;
    const prevWf = workflows.length;
    workflows = workflows.filter((w) => w.projectId !== projectId);
    if (workflows.length !== prevWf) removed = true;
    const prevAi = aiOperations.length;
    aiOperations = aiOperations.filter((op) => op.projectId !== projectId);
    if (aiOperations.length !== prevAi) removed = true;
    const prevInt = integrations.length;
    integrations = integrations.filter((i) => i.projectId !== projectId);
    if (integrations.length !== prevInt) removed = true;
    const prevPol = policies.length;
    policies = policies.filter((p) => p.projectId !== projectId);
    if (policies.length !== prevPol) removed = true;
    if (removed) persistNow();
    return removed;
  };

  return {
    studioCore,
    purgeProjectData,
    routes: [
      'GET /api/studio/v1/platform',
      'GET /api/studio/v1/modules',
      'GET /api/studio/v1/health',
      'GET /api/studio/v1/monitoring',
      'GET /api/studio/v1/projects',
      'GET /api/studio/v1/projects/:projectId/registry',
      'PATCH /api/studio/v1/projects/:projectId/registry',
      'POST /api/studio/v1/projects/:projectId/lifecycle',
      'POST /api/studio/v1/projects/:projectId/duplicate',
      'GET /api/studio/v1/projects/:projectId/dependencies',
      'POST /api/studio/v1/projects/:projectId/isolation/verify',
      'GET /api/studio/v1/projects/:projectId/export',
      'GET /api/studio/v1/isolation/report',
      'GET /api/studio/v1/security/posture',
      'GET /api/studio/v1/backups/overview',
      'GET /api/studio/v1/workflows',
      'POST /api/studio/v1/workflows',
      'POST /api/studio/v1/workflows/:runId/advance',
      'GET /api/studio/v1/governance/policies',
      'POST /api/studio/v1/governance/policies',
      'PATCH /api/studio/v1/governance/policies/:policyId',
      'DELETE /api/studio/v1/governance/policies/:policyId',
      'GET /api/studio/v1/audit',
      'GET /api/studio/v1/integrations',
      'POST /api/studio/v1/integrations',
      'POST /api/studio/v1/integrations/:id/revoke',
      'DELETE /api/studio/v1/integrations/:id',
      'GET /api/studio/v1/ai-operations',
      'POST /api/studio/v1/ai-operations',
      'POST /api/studio/v1/ai-operations/:opId/status',
    ],
  };
}
