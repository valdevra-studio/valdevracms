/**
 * Client API helpers strictly targeting `/api/studio/projects/:projectId/source/*`.
 * Every call attaches Studio Bearer authentication headers and stays confined
 * to the specified individual project.
 */
import { getStudioAuthHeaders } from '@/src/valdevra/authBridge';
import type {
  IntegrationPlan,
  ProjectImportConfig,
  ProjectSourceFileInput,
  SourceConflictStrategy,
  SourceOrigin,
  SourceValidationIssue,
} from './projectSourceValidation';

export interface ProjectSourceOverview {
  projectId: string;
  isolationScope: string;
  stats: {
    fileCount: number;
    totalBytes: number;
    pluginSourceCount: number;
    themeSourceCount: number;
    blueprintCount: number;
    backupCount: number;
    historyCount: number;
  };
  pluginIds: string[];
  themeIds: string[];
  config: ProjectImportConfig;
}

export interface ProjectSourceFileEntry {
  path: string;
  sizeBytes: number;
  sha256: string;
  updatedAt: string;
  origin: SourceOrigin;
}

export interface ProjectSourceFileDetail extends ProjectSourceFileEntry {
  content: string;
  encoding?: 'utf8' | 'base64';
}

export interface ProjectBlueprintItem {
  id: string;
  name: string;
  version: string;
  category: string;
  description: string;
  recommendedThemeId?: string;
  requiredPluginIds: string[];
  optionalPluginIds: string[];
  defaultIsolation?: string;
  sourceFileCount: number;
  importedBy: string;
  importedAt: string;
}

export interface ProjectSourceBackupItem {
  id: string;
  projectId: string;
  label: string;
  reason: string;
  actorId: string;
  createdAt: string;
  fileCount: number;
  totalBytes: number;
  sha256: string;
}

export interface ProjectSourceHistoryItem {
  id: string;
  timestamp: string;
  actorId: string;
  operation: string;
  summary: string;
  filesAdded: string[];
  filesUpdated: string[];
  filesMerged: string[];
  filesSkipped: string[];
  filesDeleted: string[];
  backupId?: string;
}

export type SourceApiResult<T> =
  | ({ ok: true } & T)
  | { ok: false; status: number; error: string; issues?: SourceValidationIssue[]; plan?: IntegrationPlan };

function baseUrl(projectId: string): string {
  return `/api/studio/projects/${encodeURIComponent(projectId)}/source`;
}

async function requestJson<T>(
  url: string,
  init?: RequestInit
): Promise<SourceApiResult<T>> {
  const headers: Record<string, string> = {
    ...getStudioAuthHeaders(),
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };
  try {
    const res = await fetch(url, { ...init, headers });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof data.error === 'string' ? data.error : `Request failed (${res.status}).`,
        issues: Array.isArray(data.issues) ? (data.issues as SourceValidationIssue[]) : undefined,
        plan: data.plan as IntegrationPlan | undefined,
      };
    }
    return { ...(data as T), ok: true };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Network error.',
    };
  }
}

export function fetchProjectSourceOverview(projectId: string) {
  return requestJson<ProjectSourceOverview>(`${baseUrl(projectId)}/overview`);
}

export function fetchProjectImportConfig(projectId: string) {
  return requestJson<{ config: ProjectImportConfig }>(`${baseUrl(projectId)}/config`);
}

export function saveProjectImportConfig(
  projectId: string,
  patch: Partial<ProjectImportConfig>
) {
  return requestJson<{ config: ProjectImportConfig }>(`${baseUrl(projectId)}/config`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export function fetchProjectSourceFiles(projectId: string) {
  return requestJson<{ files: ProjectSourceFileEntry[]; totalBytes: number }>(
    `${baseUrl(projectId)}/files`
  );
}

export function fetchProjectSourceFile(projectId: string, filePath: string) {
  return requestJson<{ file: ProjectSourceFileDetail }>(
    `${baseUrl(projectId)}/file?path=${encodeURIComponent(filePath)}`
  );
}

export function saveProjectSourceFile(
  projectId: string,
  payload: { path: string; content: string; expectedSha256?: string; origin?: 'manual' | 'writer' }
) {
  return requestJson<{ file: ProjectSourceFileEntry }>(`${baseUrl(projectId)}/file`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function renameProjectSourceFile(
  projectId: string,
  fromPath: string,
  toPath: string
) {
  return requestJson<{ fromPath: string; toPath: string }>(
    `${baseUrl(projectId)}/file/rename`,
    {
      method: 'POST',
      body: JSON.stringify({ fromPath, toPath }),
    }
  );
}

export function deleteProjectSourceFile(projectId: string, filePath: string) {
  return requestJson<{ deleted: string; backupId?: string }>(
    `${baseUrl(projectId)}/file?path=${encodeURIComponent(filePath)}`,
    { method: 'DELETE' }
  );
}

export function planProjectSourceIntegration(
  projectId: string,
  payload: {
    files?: ProjectSourceFileInput[];
    tarballBase64?: string;
    strategy?: SourceConflictStrategy;
    mergePackageJsonDeps?: boolean;
  }
) {
  return requestJson<{ plan: IntegrationPlan }>(`${baseUrl(projectId)}/plan`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function writeProjectSourceBatch(
  projectId: string,
  payload: {
    files: ProjectSourceFileInput[];
    strategy?: SourceConflictStrategy;
    summary?: string;
  }
) {
  return requestJson<{
    filesAdded: string[];
    filesUpdated: string[];
    filesMerged: string[];
    filesSkipped: string[];
    backupId?: string;
  }>(`${baseUrl(projectId)}/write`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchProjectBlueprints(projectId: string) {
  return requestJson<{ blueprints: ProjectBlueprintItem[] }>(
    `${baseUrl(projectId)}/blueprints`
  );
}

export function importProjectBlueprintJson(
  projectId: string,
  payload: {
    blueprintJson?: string;
    blueprint?: Record<string, unknown>;
    strategy?: SourceConflictStrategy;
    writeStarterFiles?: boolean;
  }
) {
  return requestJson<{
    blueprint: ProjectBlueprintItem;
    warnings: SourceValidationIssue[];
    applied: {
      filesAdded: string[];
      filesUpdated: string[];
      filesMerged: string[];
      filesSkipped: string[];
      backupId?: string;
    } | null;
  }>(`${baseUrl(projectId)}/blueprints/import`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function importProjectExtensionSource(
  projectId: string,
  kind: 'plugin' | 'theme',
  payload: {
    manifest?: Record<string, unknown>;
    files?: ProjectSourceFileInput[];
    tarballBase64?: string;
    strategy?: SourceConflictStrategy;
  }
) {
  const endpoint = kind === 'plugin' ? 'plugins/import' : 'themes/import';
  return requestJson<{
    kind: 'plugin' | 'theme';
    id: string;
    name: string;
    version: string;
    targetDir: string;
    lifecycleScriptsDetected: string[];
    lifecycleScriptsExecuted: boolean;
    warnings: SourceValidationIssue[];
    applied: {
      filesAdded: string[];
      filesUpdated: string[];
      filesMerged: string[];
      filesSkipped: string[];
      backupId?: string;
    };
  }>(`${baseUrl(projectId)}/${endpoint}`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function importProjectSourceBundle(
  projectId: string,
  payload: {
    files?: ProjectSourceFileInput[];
    tarballBase64?: string;
    strategy?: SourceConflictStrategy;
    mergePackageJsonDeps?: boolean;
    label?: string;
  }
) {
  return requestJson<{
    filesAdded: string[];
    filesUpdated: string[];
    filesMerged: string[];
    filesSkipped: string[];
    backupId?: string;
    lifecycleScriptsDetected: string[];
  }>(`${baseUrl(projectId)}/bundle/import`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchProjectSourceBackups(projectId: string) {
  return requestJson<{ backups: ProjectSourceBackupItem[]; retentionLimit: number }>(
    `${baseUrl(projectId)}/backups`
  );
}

export function createProjectSourceBackup(projectId: string, label?: string) {
  return requestJson<{ backup: ProjectSourceBackupItem }>(`${baseUrl(projectId)}/backups`, {
    method: 'POST',
    body: JSON.stringify({ label }),
  });
}

export async function downloadProjectSourceBackup(
  projectId: string,
  backupId: string
): Promise<{ ok: true; filename: string } | { ok: false; error: string }> {
  try {
    const res = await fetch(
      `${baseUrl(projectId)}/backups/${encodeURIComponent(backupId)}/download`,
      { headers: { ...getStudioAuthHeaders() } }
    );
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: data.error ?? `Download failed (${res.status}).` };
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const filename = `${projectId}-${backupId}.tgz`;
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    return { ok: true, filename };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Download failed.' };
  }
}

export function rollbackProjectSourceBackup(projectId: string, backupId: string) {
  return requestJson<{
    restoredBackupId: string;
    safetyBackupId: string;
    filesAdded: string[];
    filesUpdated: string[];
    filesDeleted: string[];
  }>(`${baseUrl(projectId)}/backups/${encodeURIComponent(backupId)}/rollback`, {
    method: 'POST',
  });
}

export function deleteProjectSourceBackup(projectId: string, backupId: string) {
  return requestJson<{ deleted: string }>(
    `${baseUrl(projectId)}/backups/${encodeURIComponent(backupId)}`,
    { method: 'DELETE' }
  );
}

export function fetchProjectSourceHistory(projectId: string) {
  return requestJson<{ history: ProjectSourceHistoryItem[] }>(
    `${baseUrl(projectId)}/history`
  );
}

export async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
