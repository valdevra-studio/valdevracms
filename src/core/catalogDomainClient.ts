/**
 * Typed client for the separated Valdevra Studio Catalog, Project Catalog,
 * copy-on-install transactions, and project-scoped installed resource inventory.
 */
import type { ProjectCatalogResourceKind } from './projectDomainPolicy';
import { getStudioAuthHeaders } from './studioAuthClient';

export interface StudioCoreModuleEntry {
  id: string;
  moduleGroup: 'core-module' | 'core-plugin';
  path: string;
  name: string;
  sizeBytes: number;
  sha256: string;
  lines: number;
  readOnly: true;
}

export interface StudioCorePluginEntry {
  id: string;
  name: string;
  path: string;
  fileCount: number;
  totalBytes: number;
  sha256: string;
  readOnly: true;
}

export interface StudioCatalogOverview {
  ok: true;
  domain: 'studio-catalog';
  readOnly: true;
  projectInstallable: false;
  coreModuleCount: number;
  corePluginCount: number;
  totalBytes: number;
  purityValid: boolean;
  violations: string[];
  coreModules: StudioCoreModuleEntry[];
  corePlugins: StudioCorePluginEntry[];
}

export interface StudioCatalogValidationReport {
  ok: true;
  domain: 'studio-catalog';
  purityValid: boolean;
  studioCoreCount: number;
  projectCatalogCount: number;
  projectCoreLeakCount: number;
  violations: string[];
  checkedAt: string;
}

export interface ProjectCatalogOverview {
  ok: true;
  domain: 'project-catalog';
  studioCoreCount: number;
  totalResources: number;
  totalBytes: number;
  countsByKind: Record<string, number>;
}

export interface ProjectCatalogResourceSummary {
  id: string;
  kind: ProjectCatalogResourceKind;
  name: string;
  domain: 'project-catalog';
  sourceType: 'directory' | 'single-file' | 'catalog-descriptor';
  sourcePath: string;
  installFolder: string;
  fileCount: number;
  totalBytes: number;
  version?: string;
  category?: string;
  description?: string;
}

export interface ProjectCatalogSourceDetail {
  ok: true;
  domain: 'project-catalog';
  kind: ProjectCatalogResourceKind;
  id: string;
  name: string;
  sourcePath: string;
  fileCount: number;
  totalBytes: number;
  files: Array<{ path: string; sizeBytes: number; sha256: string }>;
  preview: { path: string; content: string; truncated: boolean } | null;
}

export interface InstalledProjectResourceRecord {
  id: string;
  kind: ProjectCatalogResourceKind;
  name: string;
  sourcePath: string;
  installedPath: string;
  fileCount: number;
  totalBytes: number;
  sha256: string;
  installedAt: string;
  installedBy: string;
  backupId?: string;
  isolated: true;
}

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

export function fetchStudioCatalogOverview(): Promise<StudioCatalogOverview> {
  return requestJson<StudioCatalogOverview>('/api/studio/catalogs/studio/overview');
}

export function fetchStudioCatalogValidation(): Promise<StudioCatalogValidationReport> {
  return requestJson<StudioCatalogValidationReport>('/api/studio/catalogs/studio/validation');
}

export function fetchProjectCatalogOverview(): Promise<ProjectCatalogOverview> {
  return requestJson<ProjectCatalogOverview>('/api/studio/catalogs/project/overview');
}

export function fetchProjectCatalogResources(params?: {
  kind?: string;
  q?: string;
}): Promise<{ ok: true; domain: 'project-catalog'; total: number; resources: ProjectCatalogResourceSummary[] }> {
  const sp = new URLSearchParams();
  if (params?.kind) sp.set('kind', params.kind);
  if (params?.q) sp.set('q', params.q);
  const qs = sp.toString();
  return requestJson(`/api/studio/catalogs/project/resources${qs ? `?${qs}` : ''}`);
}

export function fetchProjectCatalogResourceSource(
  kind: ProjectCatalogResourceKind,
  resourceId: string,
  file?: string
): Promise<ProjectCatalogSourceDetail> {
  const sp = new URLSearchParams();
  if (file) sp.set('file', file);
  const qs = sp.toString();
  return requestJson<ProjectCatalogSourceDetail>(
    `/api/studio/catalogs/project/resources/${encodeURIComponent(kind)}/${encodeURIComponent(resourceId)}/source${qs ? `?${qs}` : ''}`
  );
}

export function installProjectCatalogResource(input: {
  projectId: string;
  kind: ProjectCatalogResourceKind;
  resourceId: string;
}): Promise<{
  ok: true;
  isolated: true;
  projectId: string;
  installed: InstalledProjectResourceRecord;
  writtenFiles: number;
  backupId?: string;
}> {
  return requestJson('/api/studio/catalogs/project/install', {
    method: 'POST',
    body: JSON.stringify({
      projectId: input.projectId,
      targetProjectId: input.projectId,
      kind: input.kind,
      resourceId: input.resourceId,
    }),
  });
}

export function fetchProjectInstalledResources(projectId: string): Promise<{
  ok: true;
  projectId: string;
  isolated: true;
  total: number;
  resources: InstalledProjectResourceRecord[];
}> {
  return requestJson(
    `/api/studio/projects/${encodeURIComponent(projectId)}/source/installed-resources`
  );
}

export function uninstallProjectInstalledResource(
  projectId: string,
  kind: ProjectCatalogResourceKind,
  resourceId: string
): Promise<{
  ok: true;
  projectId: string;
  removed: boolean;
  backupId?: string;
  remaining: number;
}> {
  return requestJson(
    `/api/studio/projects/${encodeURIComponent(projectId)}/source/installed-resources/${encodeURIComponent(kind)}/${encodeURIComponent(resourceId)}`,
    { method: 'DELETE' }
  );
}
