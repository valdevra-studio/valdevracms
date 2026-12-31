/**
 * Typed client helpers strictly targeting `/api/studio/projects/:projectId/source/reconstruction/*`.
 * Every call stays confined to the owning individual project and attaches Studio Bearer auth.
 */
import { getStudioAuthHeaders } from '@/src/valdevra/authBridge';
import type { IRFileRecord, InternalProjectIR } from './projectReconstructionEngine';
import type { FileSecurityReport, SecurityInspectionReport } from './projectReconstructionSecurity';
import type { SourceConflictStrategy } from './projectSourceValidation';

export interface ReconstructionEngineManifest {
  id: string;
  version: string;
  irSchema: string;
  ownerProjectId: string;
  isolationBoundary: string;
  destinationBoundary: string;
  zeroGlobalDependencies: true;
  originalSourceMode: 'read-only-local';
  uploadsAllowed: false;
  externalJsonImportAllowed: false;
  supportedReadModes: Array<'read-only-local-path' | 'read-only-directory-handle'>;
  neverExecutesImportedCode: true;
  staticAnalysisDisclaimer: string;
  pipeline: string[];
}

export interface ReconstructionSessionSummary {
  id: string;
  projectId: string;
  sourceName: string;
  sourceMode?: 'read-only-local-path' | 'read-only-directory-handle';
  status: 'inspected' | 'reconstructed' | 'cancelled';
  createdAt: string;
  updatedAt: string;
  actorId: string;
  irSchema: string;
  irTotals: InternalProjectIR['totals'];
  securitySummary: SecurityInspectionReport['summary'];
  destinationPrefix: string;
  conflictStrategy: SourceConflictStrategy;
  backupId?: string;
  approvedPaths: string[];
  excludedPaths: string[];
  rejectedDependencies: string[];
  exact100PercentFaithful?: boolean;
  outcomeClassification?:
    | 'EXACT RECONSTRUCTION'
    | 'FILTERED RECONSTRUCTION'
    | 'MODIFIED RECONSTRUCTION'
    | 'PARTIAL RECONSTRUCTION'
    | 'FAILED RECONSTRUCTION';
}

export interface ReconstructionIRSummary {
  schema: string;
  generatedAt: string;
  sourceName: string;
  readerMode: 'read-only';
  totals: InternalProjectIR['totals'];
  directories: string[];
  packageManifests: Array<{
    path: string;
    name?: string;
    version?: string;
    dependencyCount: number;
    lifecycleScripts: string[];
  }>;
  dependencies: InternalProjectIR['dependencies'];
  inventory: InternalProjectIR['inventory'];
  skippedReadErrors: InternalProjectIR['skippedReadErrors'];
  lineEndings: Record<string, number>;
  encodings: Record<string, number>;
  boms?: Record<string, number>;
}

export interface ReconstructionVerificationReport {
  verifiedAt: string;
  sessionId: string;
  projectId: string;
  sourceName: string;
  destinationPrefix: string;
  conflictStrategy: SourceConflictStrategy;
  backupId?: string;
  disclaimer: string;
  exact100PercentFaithful: boolean;
  outcomeClassification?:
    | 'EXACT RECONSTRUCTION'
    | 'FILTERED RECONSTRUCTION'
    | 'MODIFIED RECONSTRUCTION'
    | 'PARTIAL RECONSTRUCTION'
    | 'FAILED RECONSTRUCTION';
  nonFaithfulReasons: string[];
  counts: {
    readSuccessfully: number;
    convertedSuccessfully: number;
    approved: number;
    blocked: number;
    excluded: number;
    reconstructedSuccessfully: number;
    requiresManualReview: number;
    couldNotReconstructFaithfully: number;
  };
  integrityChecks: {
    expectedFileCount: number;
    verifiedFileCount: number;
    expectedDirectories: number;
    verifiedDirectories: number;
    missingFiles: string[];
    unexpectedFiles: string[];
    hashMismatches: string[];
    encodingMismatches: string[];
    lineEndingMismatches: string[];
    bomMismatches?: string[];
    binaryMismatches: string[];
    incompleteWrites: string[];
    alteredForSecurity: string[];
    skippedReadErrors: number;
  };
  outcomes: Array<{
    path: string;
    destinationPath: string;
    status: string;
    reason?: string;
    expectedSha256: string;
    expectedAlteredSha256?: string;
    actualSha256?: string;
    encoding: 'utf8' | 'base64';
    lineEndingExpected: IRFileRecord['lineEnding'];
    lineEndingActual?: IRFileRecord['lineEnding'];
    bomExpected?: IRFileRecord['bom'];
    bomActual?: IRFileRecord['bom'];
    sizeBytesExpected: number;
    sizeBytesActual?: number;
    verified: boolean;
  }>;
}

export type ReconApiResult<T> =
  | ({ ok: true } & T)
  | { ok: false; status: number; error: string; errors?: string[]; conflicts?: string[] };

function reconBase(projectId: string): string {
  return `/api/studio/projects/${encodeURIComponent(projectId)}/source/reconstruction`;
}

async function reqJson<T>(url: string, init?: RequestInit): Promise<ReconApiResult<T>> {
  const headers: Record<string, string> = {
    ...getStudioAuthHeaders(),
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
  };
  try {
    const res = await fetch(url, { ...init, headers });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof data.error === 'string' ? data.error : `Request failed (${res.status}).`,
        errors: Array.isArray(data.errors) ? (data.errors as string[]) : undefined,
        conflicts: Array.isArray(data.conflicts) ? (data.conflicts as string[]) : undefined,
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

export function fetchReconstructionManifest(projectId: string) {
  return reqJson<{ engine: ReconstructionEngineManifest }>(`${reconBase(projectId)}/engine-manifest`);
}

export function fetchReconstructionSessions(projectId: string) {
  return reqJson<{ sessions: ReconstructionSessionSummary[] }>(`${reconBase(projectId)}/sessions`);
}

export function readLocalProjectReadOnly(projectId: string, sourcePath: string) {
  return reqJson<{
    session: ReconstructionSessionSummary;
    irSummary: ReconstructionIRSummary;
    validationWarnings: string[];
    securityReport: SecurityInspectionReport;
  }>(`${reconBase(projectId)}/read-local`, {
    method: 'POST',
    body: JSON.stringify({ sourcePath }),
  });
}

export function createReconstructionSession(projectId: string, ir: InternalProjectIR) {
  return reqJson<{
    session: ReconstructionSessionSummary;
    irSummary: ReconstructionIRSummary;
    validationWarnings: string[];
    securityReport: SecurityInspectionReport;
  }>(`${reconBase(projectId)}/sessions`, {
    method: 'POST',
    body: JSON.stringify({ ir }),
  });
}

export function fetchReconstructionSession(projectId: string, sessionId: string) {
  return reqJson<{
    session: ReconstructionSessionSummary;
    irSummary: ReconstructionIRSummary;
    securityReport: SecurityInspectionReport;
    verificationReport: ReconstructionVerificationReport | null;
  }>(`${reconBase(projectId)}/sessions/${encodeURIComponent(sessionId)}`);
}

export function fetchReconstructionFileDetail(
  projectId: string,
  sessionId: string,
  filePath: string
) {
  return reqJson<{
    file: IRFileRecord & { contentTruncated?: boolean };
    security: FileSecurityReport | null;
  }>(
    `${reconBase(projectId)}/sessions/${encodeURIComponent(sessionId)}/file?path=${encodeURIComponent(filePath)}`
  );
}

export interface ReconstructionPreviewResponse {
  sessionId: string;
  dryRun: true;
  destinationPrefix: string;
  conflictStrategy: SourceConflictStrategy;
  willAbortOnConflict: boolean;
  conflicts: string[];
  predictedOutcomeClassification: NonNullable<ReconstructionVerificationReport['outcomeClassification']>;
  summary: {
    totalFiles: number;
    willCreate: number;
    willUpdate: number;
    willUnchanged: number;
    willPreserveExisting: number;
    willAlterSecurity: number;
    willBlock: number;
    willExclude: number;
    willSkipUnsupported: number;
    needsManualApproval: number;
    conflictCount: number;
  };
  plan: Array<{
    path: string;
    destinationPath: string;
    action: string;
    conflict: boolean;
    reason?: string;
  }>;
}

export function previewProjectReconstruction(
  projectId: string,
  sessionId: string,
  payload: {
    approvedPaths: string[];
    excludedPaths: string[];
    rejectedDependencies: string[];
    destinationPrefix?: string;
    conflictStrategy: SourceConflictStrategy;
  }
) {
  return reqJson<ReconstructionPreviewResponse>(
    `${reconBase(projectId)}/sessions/${encodeURIComponent(sessionId)}/preview`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function executeProjectReconstruction(
  projectId: string,
  sessionId: string,
  payload: {
    approvedPaths: string[];
    excludedPaths: string[];
    rejectedDependencies: string[];
    destinationPrefix?: string;
    conflictStrategy: SourceConflictStrategy;
  }
) {
  return reqJson<{
    session: ReconstructionSessionSummary;
    backupId: string;
    verificationReport: ReconstructionVerificationReport;
  }>(`${reconBase(projectId)}/sessions/${encodeURIComponent(sessionId)}/reconstruct`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function verifyProjectReconstruction(projectId: string, sessionId: string) {
  return reqJson<{
    session: ReconstructionSessionSummary;
    verificationReport: ReconstructionVerificationReport;
  }>(`${reconBase(projectId)}/sessions/${encodeURIComponent(sessionId)}/verify`, {
    method: 'POST',
  });
}

export function deleteReconstructionSession(projectId: string, sessionId: string) {
  return reqJson<{ deleted: string }>(
    `${reconBase(projectId)}/sessions/${encodeURIComponent(sessionId)}`,
    { method: 'DELETE' }
  );
}
