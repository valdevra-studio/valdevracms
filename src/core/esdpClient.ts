/**
 * Typed frontend client for the Valdevra Studio Pro ESDP Control Plane (`/api/studio/v1/*`).
 */
import type { ValdevraProject } from '@valdevra-cms/projects';
import { getStudioAuthHeaders } from './studioAuthClient';
import type {
  AiOperationLifecycleState,
  EsdpAiOperationRecord,
  EsdpAuditRecord,
  EsdpBackupOverviewItem,
  EsdpGovernancePolicy,
  EsdpIntegrationRecord,
  EsdpMonitoringSnapshot,
  EsdpProjectDependencyInventory,
  EsdpProjectExportBundle,
  EsdpProjectIsolationReport,
  EsdpProjectRegistryMeta,
  EsdpSecurityPosture,
  EsdpWorkflowRun,
  GovernancePolicyScope,
  GovernanceRuleType,
  IntegrationProviderKind,
  ProjectLifecycleState,
  StudioEvent,
  StudioModuleSnapshot,
  WorkflowTemplateId,
} from './esdpTypes';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...getStudioAuthHeaders(),
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message =
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    const err = new Error(message) as Error & { status?: number; code?: string };
    err.status = res.status;
    if (typeof data.code === 'string') err.code = data.code;
    throw err;
  }
  return data as T;
}

export interface EsdpPlatformResponse {
  ok: true;
  platform: {
    productName: string;
    classification: string;
    architecturalRole: string;
    apiVersion: string;
    principle: string;
    domains: ReadonlyArray<{ id: string; name: string; role: string }>;
  };
  lifecycleStates: Array<{ id: ProjectLifecycleState; label: string }>;
  workflowTemplates: WorkflowTemplateId[];
  honestBoundaries: {
    isolationMode: string;
    osSandboxActive: boolean;
    persistenceMode: string;
    aiExecutionMode: string;
    externalIntegrationsMode: string;
  };
}

export interface EsdpEnrichedProject {
  project: ValdevraProject;
  registry: EsdpProjectRegistryMeta;
}

export function fetchEsdpPlatform(): Promise<EsdpPlatformResponse> {
  return requestJson<EsdpPlatformResponse>('/api/studio/v1/platform');
}

export function fetchEsdpModules(): Promise<{
  ok: true;
  total: number;
  runningCount: number;
  modules: StudioModuleSnapshot[];
  recentEvents: StudioEvent[];
}> {
  return requestJson('/api/studio/v1/modules');
}

export function fetchEsdpMonitoring(): Promise<{
  ok: true;
  snapshot: EsdpMonitoringSnapshot;
}> {
  return requestJson('/api/studio/v1/monitoring');
}

export function fetchEsdpProjects(): Promise<{
  ok: true;
  total: number;
  projects: EsdpEnrichedProject[];
}> {
  return requestJson('/api/studio/v1/projects');
}

export function fetchEsdpProjectRegistry(projectId: string): Promise<{
  ok: true;
  project: ValdevraProject;
  registry: EsdpProjectRegistryMeta;
}> {
  return requestJson(`/api/studio/v1/projects/${encodeURIComponent(projectId)}/registry`);
}

export function updateEsdpProjectRegistry(
  projectId: string,
  patch: Partial<{
    version: string;
    repositoryUrl: string;
    defaultBranch: string;
  }>
): Promise<{ ok: true; registry: EsdpProjectRegistryMeta }> {
  return requestJson(`/api/studio/v1/projects/${encodeURIComponent(projectId)}/registry`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function transitionEsdpProjectLifecycle(
  projectId: string,
  payload: {
    nextState: ProjectLifecycleState;
    reason?: string;
    approved?: boolean;
  }
): Promise<{ ok: true; projectId: string; registry: EsdpProjectRegistryMeta }> {
  return requestJson(`/api/studio/v1/projects/${encodeURIComponent(projectId)}/lifecycle`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function duplicateEsdpProject(
  projectId: string,
  payload: { name: string; slug: string; description?: string }
): Promise<{
  ok: true;
  sourceProjectId: string;
  project: ValdevraProject;
  registry: EsdpProjectRegistryMeta;
  copiedFiles: number;
  copiedBytes: number;
  secretsCopied: false;
}> {
  return requestJson(`/api/studio/v1/projects/${encodeURIComponent(projectId)}/duplicate`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchEsdpProjectDependencies(projectId: string): Promise<{
  ok: true;
  inventory: EsdpProjectDependencyInventory;
}> {
  return requestJson(`/api/studio/v1/projects/${encodeURIComponent(projectId)}/dependencies`);
}

export function fetchEsdpWorkflows(projectId?: string): Promise<{
  ok: true;
  total: number;
  templates: WorkflowTemplateId[];
  workflows: EsdpWorkflowRun[];
}> {
  const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
  return requestJson(`/api/studio/v1/workflows${qs}`);
}

export function createEsdpWorkflow(payload: {
  projectId: string;
  templateId: WorkflowTemplateId;
  title?: string;
}): Promise<{ ok: true; workflow: EsdpWorkflowRun }> {
  return requestJson('/api/studio/v1/workflows', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function advanceEsdpWorkflow(
  runId: string,
  payload: {
    action: 'advance' | 'approve' | 'fail' | 'cancel' | 'retry';
    note?: string;
  }
): Promise<{ ok: true; workflow: EsdpWorkflowRun }> {
  return requestJson(`/api/studio/v1/workflows/${encodeURIComponent(runId)}/advance`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchEsdpGovernancePolicies(): Promise<{
  ok: true;
  total: number;
  policies: EsdpGovernancePolicy[];
}> {
  return requestJson('/api/studio/v1/governance/policies');
}

export function createEsdpGovernancePolicy(payload: {
  name: string;
  description?: string;
  scope: GovernancePolicyScope;
  projectId?: string;
  ruleType: GovernanceRuleType;
  enforcement: 'audit' | 'enforce';
  enabled?: boolean;
}): Promise<{ ok: true; policy: EsdpGovernancePolicy }> {
  return requestJson('/api/studio/v1/governance/policies', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateEsdpGovernancePolicy(
  policyId: string,
  patch: Partial<{
    name: string;
    description: string;
    enabled: boolean;
    enforcement: 'audit' | 'enforce';
  }>
): Promise<{ ok: true; policy: EsdpGovernancePolicy }> {
  return requestJson(`/api/studio/v1/governance/policies/${encodeURIComponent(policyId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteEsdpGovernancePolicy(policyId: string): Promise<{
  ok: true;
  deletedPolicyId: string;
}> {
  return requestJson(`/api/studio/v1/governance/policies/${encodeURIComponent(policyId)}`, {
    method: 'DELETE',
  });
}

export function fetchEsdpAudit(params?: {
  projectId?: string;
  domain?: string;
  actorId?: string;
  limit?: number;
  offset?: number;
}): Promise<{
  ok: true;
  total: number;
  limit: number;
  offset: number;
  records: EsdpAuditRecord[];
}> {
  const sp = new URLSearchParams();
  if (params?.projectId) sp.set('projectId', params.projectId);
  if (params?.domain) sp.set('domain', params.domain);
  if (params?.actorId) sp.set('actorId', params.actorId);
  if (typeof params?.limit === 'number') sp.set('limit', String(params.limit));
  if (typeof params?.offset === 'number') sp.set('offset', String(params.offset));
  const qs = sp.toString();
  return requestJson(`/api/studio/v1/audit${qs ? `?${qs}` : ''}`);
}

export function fetchEsdpIntegrations(projectId?: string): Promise<{
  ok: true;
  total: number;
  integrations: EsdpIntegrationRecord[];
}> {
  const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
  return requestJson(`/api/studio/v1/integrations${qs}`);
}

export function createEsdpIntegration(payload: {
  name: string;
  kind: IntegrationProviderKind;
  provider: string;
  scope: 'studio' | 'project';
  projectId?: string;
  endpointHost?: string;
  secretEnvVarRef?: string;
  permissionScopes?: string[];
}): Promise<{ ok: true; integration: EsdpIntegrationRecord }> {
  return requestJson('/api/studio/v1/integrations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function revokeEsdpIntegration(id: string): Promise<{
  ok: true;
  integration: EsdpIntegrationRecord;
}> {
  return requestJson(`/api/studio/v1/integrations/${encodeURIComponent(id)}/revoke`, {
    method: 'POST',
  });
}

export function deleteEsdpIntegration(id: string): Promise<{
  ok: true;
  deletedId: string;
}> {
  return requestJson(`/api/studio/v1/integrations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function fetchEsdpAiOperations(projectId?: string): Promise<{
  ok: true;
  executionMode: string;
  total: number;
  operations: EsdpAiOperationRecord[];
}> {
  const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
  return requestJson(`/api/studio/v1/ai-operations${qs}`);
}

export function createEsdpAiOperation(payload: {
  projectId: string;
  taskTitle: string;
  taskType: EsdpAiOperationRecord['taskType'];
  readScope: string[];
  writeScope: string[];
  planSummary?: string;
  rollbackRef?: string;
}): Promise<{ ok: true; operation: EsdpAiOperationRecord }> {
  return requestJson('/api/studio/v1/ai-operations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function transitionEsdpAiOperation(
  opId: string,
  payload: {
    status: AiOperationLifecycleState;
    verificationNote?: string;
    rollbackRef?: string;
  }
): Promise<{ ok: true; operation: EsdpAiOperationRecord }> {
  return requestJson(`/api/studio/v1/ai-operations/${encodeURIComponent(opId)}/status`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchEsdpIsolationReport(): Promise<{
  ok: true;
  isolationMode: string;
  osSandboxActive: boolean;
  total: number;
  reports: EsdpProjectIsolationReport[];
}> {
  return requestJson('/api/studio/v1/isolation/report');
}

export function verifyEsdpProjectIsolation(projectId: string): Promise<{
  ok: true;
  report: EsdpProjectIsolationReport;
}> {
  return requestJson(`/api/studio/v1/projects/${encodeURIComponent(projectId)}/isolation/verify`, {
    method: 'POST',
  });
}

export function fetchEsdpSecurityPosture(): Promise<{
  ok: true;
  posture: EsdpSecurityPosture;
}> {
  return requestJson('/api/studio/v1/security/posture');
}

export function fetchEsdpBackupsOverview(): Promise<{
  ok: true;
  total: number;
  backups: EsdpBackupOverviewItem[];
  isolationNote: string;
}> {
  return requestJson('/api/studio/v1/backups/overview');
}

export function exportEsdpProject(projectId: string): Promise<{
  ok: true;
  bundle: EsdpProjectExportBundle;
}> {
  return requestJson(`/api/studio/v1/projects/${encodeURIComponent(projectId)}/export`);
}
