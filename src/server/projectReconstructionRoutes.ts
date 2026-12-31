/**
 * Project-Independent Source Reconstruction Routes.
 *
 * STRICT ISOLATION INVARIANTS:
 * - Mounted strictly under `/api/studio/projects/:projectId/source/reconstruction/*`.
 *   Zero global reconstruction or source-writing routes exist.
 * - Mandatory bridge: every reconstruction reads exclusively from the project's
 *   validated internal `ir.json` stored inside `<projectRoot>/reconstruction/<sessionId>/`.
 * - Never accesses, reads, modifies, or executes the original source directory on disk.
 * - Re-runs full static security inspection server-side; blocked files are NEVER written.
 * - Writes exact verbatim UTF-8 bytes (preserving LF/CRLF/CR line endings) and
 *   exact decoded binary bytes strictly inside `<projectRoot>/workspace/`.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express, { type Express, type Request, type Response } from 'express';
import type { ProjectPermission } from '../../packages/cms/projects/src/types.ts';
import {
  RECONSTRUCTION_IR_SCHEMA,
  buildInternalProjectIR,
  bytesToUtf8,
  decodeIRFileBytes,
  detectBom,
  detectLineEnding,
  validateInternalProjectIR,
  type DiscoveredFileInput,
  type IRFileRecord,
  type InternalProjectIR,
  type SourceBom,
} from '../core/projectReconstructionEngine.ts';
import {
  SECURITY_DISCLAIMER,
  inspectInternalProjectIR,
  type SecurityInspectionReport,
} from '../core/projectReconstructionSecurity.ts';
import {
  normalizeSafeRelativePath,
  safeParseJsonObject,
  type SourceConflictStrategy,
  type SourceOrigin,
} from '../core/projectSourceValidation.ts';

const SAFE_SESSION_ID_RE = /^recon-[a-z0-9-]{4,80}$/;
const MAX_IR_FILES = 800;
const MAX_IR_TOTAL_BYTES = 32 * 1024 * 1024; // 32 MB

export interface ProjectReconstructionContextDirs {
  projectId: string;
  root: string;
  workspace: string;
}

export interface ProjectReconstructionHistoryPayload {
  operation: 'reconstruction-complete' | 'reconstruction-cancel';
  summary: string;
  filesAdded: string[];
  filesUpdated: string[];
  filesMerged: string[];
  filesSkipped: string[];
  filesDeleted: string[];
  backupId?: string;
}

export interface ProjectReconstructionRouteDeps {
  authorize: (
    req: Request,
    res: Response,
    permission: ProjectPermission
  ) => { dirs: ProjectReconstructionContextDirs; actorId: string } | null;
  isSuperAdmin?: (req: Request) => boolean;
  studioDataRoot?: string;
  resolveWorkspaceFile: (
    dirs: ProjectReconstructionContextDirs,
    rawRelPath: string
  ) => { ok: true; relPath: string; absPath: string } | { ok: false; error: string };
  assertNoSymlinkInside: (baseDir: string, targetPath: string) => void;
  writeFileAtomic: (filePath: string, data: string | Buffer) => void;
  writeJsonAtomic: (filePath: string, value: unknown) => void;
  readJsonSafe: <T>(filePath: string) => T | null;
  createSafetyBackup: (
    dirs: ProjectReconstructionContextDirs,
    actorId: string,
    label: string,
    reason: string
  ) => { id: string };
  loadOrigins: (dirs: ProjectReconstructionContextDirs) => Record<string, SourceOrigin>;
  saveOrigins: (dirs: ProjectReconstructionContextDirs, origins: Record<string, SourceOrigin>) => void;
  appendHistory: (
    dirs: ProjectReconstructionContextDirs,
    actorId: string,
    entry: ProjectReconstructionHistoryPayload
  ) => void;
}

export type ReconstructionOutcomeClassification =
  | 'EXACT RECONSTRUCTION'
  | 'FILTERED RECONSTRUCTION'
  | 'MODIFIED RECONSTRUCTION'
  | 'PARTIAL RECONSTRUCTION'
  | 'FAILED RECONSTRUCTION';

export interface ReconstructionSessionMeta {
  id: string;
  projectId: string;
  sourceName: string;
  sourceMode?: 'read-only-local-path' | 'read-only-directory-handle';
  status: 'inspected' | 'reconstructed' | 'cancelled';
  createdAt: string;
  updatedAt: string;
  actorId: string;
  irSchema: typeof RECONSTRUCTION_IR_SCHEMA;
  irTotals: InternalProjectIR['totals'];
  securitySummary: SecurityInspectionReport['summary'];
  destinationPrefix: string;
  conflictStrategy: SourceConflictStrategy;
  backupId?: string;
  approvedPaths: string[];
  excludedPaths: string[];
  rejectedDependencies: string[];
  exact100PercentFaithful?: boolean;
  outcomeClassification?: ReconstructionOutcomeClassification;
}

export interface ReconstructionFileOutcome {
  path: string;
  destinationPath: string;
  status:
    | 'reconstructed'
    | 'updated'
    | 'altered-security'
    | 'blocked'
    | 'excluded'
    | 'unsupported'
    | 'pending-manual-review'
    | 'skipped-existing'
    | 'failed';
  reason?: string;
  expectedSha256: string;
  expectedAlteredSha256?: string;
  actualSha256?: string;
  encoding: 'utf8' | 'base64';
  lineEndingExpected: IRFileRecord['lineEnding'];
  lineEndingActual?: IRFileRecord['lineEnding'];
  bomExpected?: SourceBom;
  bomActual?: SourceBom;
  sizeBytesExpected: number;
  sizeBytesActual?: number;
  verified: boolean;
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
  outcomeClassification: ReconstructionOutcomeClassification;
  nonFaithfulReasons: string[];
  /** Mandatory 8-bucket accounting per specification Section 11. */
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
    bomMismatches: string[];
    binaryMismatches: string[];
    incompleteWrites: string[];
    alteredForSecurity: string[];
    skippedReadErrors: number;
  };
  buckets: {
    readSuccessfully: string[];
    convertedSuccessfully: string[];
    approved: string[];
    blocked: string[];
    excluded: string[];
    reconstructedSuccessfully: string[];
    requiresManualReview: string[];
    couldNotReconstructFaithfully: string[];
  };
  outcomes: ReconstructionFileOutcome[];
}

function sha256Hex(data: Buffer | Uint8Array | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function summarizeIR(ir: InternalProjectIR) {
  return {
    schema: ir.schema,
    generatedAt: ir.generatedAt,
    sourceName: ir.sourceName,
    readerMode: ir.readerMode,
    totals: ir.totals,
    directories: ir.directories,
    packageManifests: ir.packageManifests.map((m) => ({
      path: m.path,
      name: m.name,
      version: m.version,
      dependencyCount:
        Object.keys(m.dependencies).length +
        Object.keys(m.devDependencies).length +
        Object.keys(m.peerDependencies).length +
        Object.keys(m.optionalDependencies).length,
      lifecycleScripts: m.lifecycleScripts,
    })),
    dependencies: ir.dependencies,
    inventory: ir.inventory,
    skippedReadErrors: ir.skippedReadErrors,
    lineEndings: ir.files.reduce<Record<string, number>>((acc, f) => {
      acc[f.lineEnding] = (acc[f.lineEnding] ?? 0) + 1;
      return acc;
    }, {}),
    encodings: ir.files.reduce<Record<string, number>>((acc, f) => {
      acc[f.encoding] = (acc[f.encoding] ?? 0) + 1;
      return acc;
    }, {}),
    boms: ir.files.reduce<Record<string, number>>((acc, f) => {
      const b = f.bom ?? 'none';
      acc[b] = (acc[b] ?? 0) + 1;
      return acc;
    }, {}),
  };
}

function sanitizeDestinationPrefix(raw: unknown): { ok: true; prefix: string } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === '') return { ok: true, prefix: '' };
  if (typeof raw !== 'string') return { ok: false, error: 'destinationPrefix must be a string.' };
  const trimmed = raw.trim().replace(/^\/+|\/+$/g, '');
  if (!trimmed) return { ok: true, prefix: '' };
  const check = normalizeSafeRelativePath(trimmed);
  if (!check.ok) return { ok: false, error: `Invalid destinationPrefix: ${check.error}` };
  return { ok: true, prefix: check.path };
}

function joinDestPath(prefix: string, relPath: string): string {
  return prefix ? `${prefix}/${relPath}` : relPath;
}

function stripRejectedDependencies(
  content: string,
  rejectedSet: Set<string>
): { content: string; removed: string[] } {
  if (rejectedSet.size === 0) return { content, removed: [] };
  const parsed = safeParseJsonObject(content);
  if (!parsed.ok) return { content, removed: [] };
  const pkg = { ...parsed.data };
  const removed: string[] = [];
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const) {
    const section = pkg[field];
    if (!section || typeof section !== 'object' || Array.isArray(section)) continue;
    const nextSection: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(section as Record<string, unknown>)) {
      if (rejectedSet.has(k)) {
        removed.push(`${field}:${k}`);
      } else {
        nextSection[k] = v;
      }
    }
    pkg[field] = nextSection;
  }
  if (removed.length === 0) return { content, removed: [] };
  const hasBom = content.charCodeAt(0) === 0xfeff;
  const useCrlf = content.includes('\r\n');
  const serialized = `${JSON.stringify(pkg, null, 2)}\n`;
  const normalized = useCrlf ? serialized.replace(/\n/g, '\r\n') : serialized;
  return {
    content: hasBom ? `\uFEFF${normalized}` : normalized,
    removed,
  };
}

function listWorkspaceFilesUnderPrefix(
  workspaceDir: string,
  prefix: string,
  assertNoSymlinkInside: (baseDir: string, targetPath: string) => void
): string[] {
  const rootTarget = prefix ? path.resolve(workspaceDir, prefix) : path.resolve(workspaceDir);
  if (!fs.existsSync(rootTarget)) return [];
  assertNoSymlinkInside(workspaceDir, rootTarget);
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const rel = path.relative(workspaceDir, full).split(path.sep).join('/');
        out.push(rel);
      }
    }
  };
  walk(rootTarget);
  return out.sort();
}

const SKIPPED_LOCAL_DIRS = new Set(['node_modules', '.git', '.valdevra-data']);

function validateLocalReadOnlySourcePath(
  rawPath: unknown,
  blockedDataRoots: string[]
): { ok: true; resolvedPath: string; sourceName: string } | { ok: false; status: number; error: string } {
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    return { ok: false, status: 400, error: 'A local source directory path is required.' };
  }
  const trimmed = rawPath.trim();
  if (trimmed.includes('\0')) {
    return { ok: false, status: 400, error: 'Source directory path contains invalid characters.' };
  }
  const resolved = path.resolve(trimmed);

  // Explicit allowlist check if operator configured VALDEVRA_RECON_ALLOWED_ROOTS
  const allowedEnv = process.env.VALDEVRA_RECON_ALLOWED_ROOTS?.trim();
  if (allowedEnv) {
    const allowedRoots = allowedEnv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => path.resolve(s));
    const insideAllowed = allowedRoots.some(
      (root) => resolved === root || resolved.startsWith(root + path.sep)
    );
    if (!insideAllowed) {
      return {
        ok: false,
        status: 403,
        error: 'Source directory is outside VALDEVRA_RECON_ALLOWED_ROOTS.',
      };
    }
  }

  // Block sensitive OS directories, host credential dirs, and Studio persistence roots
  const home = os.homedir();
  const hardBlockedPrefixes = [
    ...blockedDataRoots.map((p) => path.resolve(p)),
    path.resolve(process.cwd(), '.valdevra-data'),
    '/etc',
    '/proc',
    '/sys',
    '/dev',
    '/boot',
    '/root',
    '/var/run',
    '/var/log',
    path.join(home, '.ssh'),
    path.join(home, '.aws'),
    path.join(home, '.gnupg'),
    path.join(home, '.kube'),
    path.join(home, '.docker'),
    path.join(home, '.config'),
  ];
  for (const blocked of hardBlockedPrefixes) {
    if (resolved === blocked || resolved.startsWith(blocked + path.sep)) {
      return {
        ok: false,
        status: 403,
        error: 'Access to system, credential, or Valdevra Studio internal directories is blocked.',
      };
    }
  }

  if (!fs.existsSync(resolved)) {
    return { ok: false, status: 404, error: 'Local source directory does not exist.' };
  }
  const st = fs.lstatSync(resolved);
  if (st.isSymbolicLink()) {
    return { ok: false, status: 403, error: 'Symbolic link source directories are disallowed.' };
  }
  if (!st.isDirectory()) {
    return { ok: false, status: 400, error: 'Source path must point to a directory.' };
  }

  // Canonicalize full path (resolving any parent directory symlinks) and re-check boundaries
  let realResolved: string;
  try {
    realResolved = fs.realpathSync(resolved);
  } catch {
    return { ok: false, status: 403, error: 'Unable to canonicalize source directory path.' };
  }
  if (allowedEnv) {
    const allowedRoots = allowedEnv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        try {
          return fs.realpathSync(path.resolve(s));
        } catch {
          return path.resolve(s);
        }
      });
    const realAllowed = allowedRoots.some(
      (root) => realResolved === root || realResolved.startsWith(root + path.sep)
    );
    if (!realAllowed) {
      return {
        ok: false,
        status: 403,
        error: 'Canonical source directory resolves outside VALDEVRA_RECON_ALLOWED_ROOTS.',
      };
    }
  }
  for (const blocked of hardBlockedPrefixes) {
    let realBlocked = blocked;
    try {
      realBlocked = fs.realpathSync(blocked);
    } catch {
      // Blocked path may not exist on host; keep lexical path check.
    }
    if (
      realResolved === blocked ||
      realResolved.startsWith(blocked + path.sep) ||
      realResolved === realBlocked ||
      realResolved.startsWith(realBlocked + path.sep)
    ) {
      return {
        ok: false,
        status: 403,
        error: 'Access to system, credential, or Valdevra Studio internal directories is blocked.',
      };
    }
  }

  return {
    ok: true,
    resolvedPath: realResolved,
    sourceName: path.basename(resolved) || 'local-application',
  };
}

function readLocalDirectoryReadOnly(
  rootDir: string
):
  | { ok: true; files: DiscoveredFileInput[]; skippedReadErrors: Array<{ path: string; reason: string }> }
  | { ok: false; error: string } {
  const files: DiscoveredFileInput[] = [];
  const skippedReadErrors: Array<{ path: string; reason: string }> = [];
  let totalBytes = 0;

  const walk = (dir: string, relPrefix: string): string | null => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      return `Unable to read directory "${relPrefix || '/'}": ${err instanceof Error ? err.message : 'permission denied'}`;
    }

    for (const entry of entries) {
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const abs = path.join(dir, entry.name);
      let st: fs.Stats;
      try {
        st = fs.lstatSync(abs);
      } catch (err) {
        skippedReadErrors.push({
          path: rel,
          reason: `Unable to stat entry: ${err instanceof Error ? err.message : 'permission denied'}.`,
        });
        continue;
      }

      if (st.isSymbolicLink()) {
        // Record symlink anomaly without ever following or reading its target
        if (files.length >= MAX_IR_FILES) {
          return `Directory exceeds the ${MAX_IR_FILES}-file reconstruction limit.`;
        }
        files.push({
          path: rel,
          bytes: new Uint8Array(0),
          isSymlink: true,
          lastModifiedMs: st.mtimeMs,
          permissions: (st.mode & 0o777).toString(8).padStart(4, '0'),
        });
        continue;
      }

      if (st.isDirectory()) {
        if (SKIPPED_LOCAL_DIRS.has(entry.name)) {
          skippedReadErrors.push({
            path: rel,
            reason: `Excluded VCS/dependency/Studio data directory (${entry.name}).`,
          });
          continue;
        }
        const err = walk(abs, rel);
        if (err) return err;
        continue;
      }

      if (!st.isFile()) {
        skippedReadErrors.push({
          path: rel,
          reason: 'Skipped non-regular filesystem entry (FIFO, socket, or device node).',
        });
        continue;
      }

      if (files.length >= MAX_IR_FILES) {
        return `Directory exceeds the ${MAX_IR_FILES}-file reconstruction limit.`;
      }
      totalBytes += st.size;
      if (totalBytes > MAX_IR_TOTAL_BYTES) {
        return `Directory exceeds the ${Math.round(MAX_IR_TOTAL_BYTES / (1024 * 1024))} MB reconstruction limit.`;
      }

      let rawBuf: Buffer;
      try {
        rawBuf = fs.readFileSync(abs);
      } catch (err) {
        skippedReadErrors.push({
          path: rel,
          reason: `Unable to read file: ${err instanceof Error ? err.message : 'permission denied'}.`,
        });
        continue;
      }
      files.push({
        path: rel,
        bytes: new Uint8Array(rawBuf),
        lastModifiedMs: st.mtimeMs,
        permissions: (st.mode & 0o777).toString(8).padStart(4, '0'),
      });
    }
    return null;
  };

  const err = walk(rootDir, '');
  if (err) return { ok: false, error: err };
  return { ok: true, files, skippedReadErrors };
}

export function mountProjectReconstructionRoutes(
  app: Express,
  deps: ProjectReconstructionRouteDeps
): string[] {
  const irJsonParser = express.json({ limit: '48mb' });
  const jsonParser = express.json({ limit: '4mb' });

  const getReconRoot = (dirs: ProjectReconstructionContextDirs): string =>
    path.join(dirs.root, 'reconstruction');

  const getSessionDir = (
    dirs: ProjectReconstructionContextDirs,
    rawSessionId: string
  ): { ok: true; sessionId: string; dir: string } | { ok: false; error: string } => {
    const id = rawSessionId.trim();
    if (!SAFE_SESSION_ID_RE.test(id)) {
      return { ok: false, error: 'Invalid reconstruction session identifier.' };
    }
    const base = path.resolve(getReconRoot(dirs));
    const dir = path.resolve(base, id);
    if (!dir.startsWith(base + path.sep)) {
      return { ok: false, error: 'Session path escapes isolated project boundary.' };
    }
    try {
      deps.assertNoSymlinkInside(dirs.root, dir);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Unsafe session directory.' };
    }
    return { ok: true, sessionId: id, dir };
  };

  const runVerification = (
    dirs: ProjectReconstructionContextDirs,
    meta: ReconstructionSessionMeta,
    ir: InternalProjectIR,
    report: SecurityInspectionReport,
    previousOutcomes?: ReconstructionFileOutcome[],
    alteredMap?: Map<string, { sha256: string; reason: string }>
  ): ReconstructionVerificationReport => {
    const approvedSet = new Set(meta.approvedPaths);
    const excludedSet = new Set(meta.excludedPaths);
    const securityByPath = new Map(report.files.map((f) => [f.path, f]));
    const prevByPath = new Map((previousOutcomes ?? []).map((o) => [o.path, o]));

    const missingFiles: string[] = [];
    const hashMismatches: string[] = [];
    const encodingMismatches: string[] = [];
    const lineEndingMismatches: string[] = [];
    const bomMismatches: string[] = [];
    const binaryMismatches: string[] = [];
    const incompleteWrites: string[] = [];
    const alteredForSecurity: string[] = [];

    const readSuccessfully = ir.files.map((f) => f.path);
    const convertedSuccessfully = ir.files.map((f) => f.path);
    const approvedBucket: string[] = [];
    const blockedBucket: string[] = [];
    const excludedBucket: string[] = [];
    const reconstructedSuccessfully: string[] = [];
    const requiresManualReviewBucket: string[] = [];
    const couldNotReconstructFaithfully: string[] = [];
    const outcomes: ReconstructionFileOutcome[] = [];
    const expectedDestPaths = new Set<string>();

    for (const file of ir.files) {
      const sec = securityByPath.get(file.path);
      const destRel = joinDestPath(meta.destinationPrefix, file.path);
      const prev = prevByPath.get(file.path);

      if (!sec || sec.classification === 'blocked') {
        blockedBucket.push(file.path);
        couldNotReconstructFaithfully.push(file.path);
        outcomes.push({
          path: file.path,
          destinationPath: destRel,
          status: 'blocked',
          reason: sec?.findings[0]?.message ?? 'Blocked by static security policy.',
          expectedSha256: file.sha256,
          encoding: file.encoding,
          lineEndingExpected: file.lineEnding,
          sizeBytesExpected: file.sizeBytes,
          verified: false,
        });
        continue;
      }

      if (sec.classification === 'unsupported') {
        couldNotReconstructFaithfully.push(file.path);
        outcomes.push({
          path: file.path,
          destinationPath: destRel,
          status: 'unsupported',
          reason: sec.findings[0]?.message ?? 'Unsupported format for reconstruction.',
          expectedSha256: file.sha256,
          encoding: file.encoding,
          lineEndingExpected: file.lineEnding,
          sizeBytesExpected: file.sizeBytes,
          verified: false,
        });
        continue;
      }

      if (excludedSet.has(file.path)) {
        excludedBucket.push(file.path);
        couldNotReconstructFaithfully.push(file.path);
        outcomes.push({
          path: file.path,
          destinationPath: destRel,
          status: 'excluded',
          reason: 'Excluded by user prior to reconstruction.',
          expectedSha256: file.sha256,
          encoding: file.encoding,
          lineEndingExpected: file.lineEnding,
          sizeBytesExpected: file.sizeBytes,
          verified: false,
        });
        continue;
      }

      if (sec.requiresExplicitApproval && !approvedSet.has(file.path)) {
        requiresManualReviewBucket.push(file.path);
        couldNotReconstructFaithfully.push(file.path);
        outcomes.push({
          path: file.path,
          destinationPath: destRel,
          status: 'pending-manual-review',
          reason: 'Requires explicit manual approval before writing.',
          expectedSha256: file.sha256,
          encoding: file.encoding,
          lineEndingExpected: file.lineEnding,
          sizeBytesExpected: file.sizeBytes,
          verified: false,
        });
        continue;
      }

      approvedBucket.push(file.path);
      expectedDestPaths.add(destRel);

      const resolved = deps.resolveWorkspaceFile(dirs, destRel);
      if (!resolved.ok) {
        missingFiles.push(file.path);
        couldNotReconstructFaithfully.push(file.path);
        outcomes.push({
          path: file.path,
          destinationPath: destRel,
          status: 'failed',
          reason: resolved.error,
          expectedSha256: file.sha256,
          encoding: file.encoding,
          lineEndingExpected: file.lineEnding,
          sizeBytesExpected: file.sizeBytes,
          verified: false,
        });
        continue;
      }

      if (!fs.existsSync(resolved.absPath) || !fs.lstatSync(resolved.absPath).isFile()) {
        missingFiles.push(file.path);
        couldNotReconstructFaithfully.push(file.path);
        outcomes.push({
          path: file.path,
          destinationPath: destRel,
          status: 'failed',
          reason: fs.existsSync(resolved.absPath)
            ? 'Destination path is not a regular file (directory or symlink collision).'
            : 'File missing on disk after reconstruction.',
          expectedSha256: file.sha256,
          encoding: file.encoding,
          lineEndingExpected: file.lineEnding,
          sizeBytesExpected: file.sizeBytes,
          verified: false,
        });
        continue;
      }

      const diskBytes = fs.readFileSync(resolved.absPath);
      const actualSha256 = sha256Hex(diskBytes);
      const sizeBytesActual = diskBytes.byteLength;
      const lineEndingActual = file.fileType === 'text' ? detectLineEnding(bytesToUtf8(diskBytes)) : 'none';
      const bomExpected: SourceBom = file.bom ?? 'none';
      const bomActual: SourceBom = detectBom(new Uint8Array(diskBytes));

      const alteredInfo = alteredMap?.get(file.path);
      if (alteredInfo || prev?.status === 'altered-security') {
        const expectedAlteredSha256 = alteredInfo?.sha256 ?? prev?.expectedAlteredSha256;
        const alteredMatches =
          !expectedAlteredSha256 || actualSha256 === expectedAlteredSha256;
        if (!alteredMatches) {
          hashMismatches.push(file.path);
        }
        alteredForSecurity.push(file.path);
        couldNotReconstructFaithfully.push(file.path);
        if (alteredMatches) {
          reconstructedSuccessfully.push(file.path);
        }
        outcomes.push({
          path: file.path,
          destinationPath: destRel,
          status: alteredMatches ? 'altered-security' : 'failed',
          reason: alteredMatches
            ? alteredInfo?.reason ?? prev?.reason ?? 'Modified per explicit user security decision.'
            : 'Security-modified file hash no longer matches the recorded reconstruction output.',
          expectedSha256: file.sha256,
          expectedAlteredSha256,
          actualSha256,
          encoding: file.encoding,
          lineEndingExpected: file.lineEnding,
          lineEndingActual,
          bomExpected,
          bomActual,
          sizeBytesExpected: file.sizeBytes,
          sizeBytesActual,
          verified: alteredMatches,
        });
        continue;
      }

      if (prev?.status === 'skipped-existing') {
        couldNotReconstructFaithfully.push(file.path);
        outcomes.push({
          path: file.path,
          destinationPath: destRel,
          status: 'skipped-existing',
          reason: prev.reason ?? 'Existing project file preserved under conflict strategy.',
          expectedSha256: file.sha256,
          actualSha256,
          encoding: file.encoding,
          lineEndingExpected: file.lineEnding,
          lineEndingActual,
          bomExpected,
          bomActual,
          sizeBytesExpected: file.sizeBytes,
          sizeBytesActual,
          verified: actualSha256 === file.sha256,
        });
        continue;
      }

      if (sizeBytesActual !== file.sizeBytes) {
        incompleteWrites.push(file.path);
      }
      if (actualSha256 !== file.sha256) {
        hashMismatches.push(file.path);
        if (file.fileType === 'binary') binaryMismatches.push(file.path);
      }
      if (file.fileType === 'text' && lineEndingActual !== file.lineEnding) {
        lineEndingMismatches.push(file.path);
      }
      if (file.bom !== undefined && bomActual !== bomExpected) {
        bomMismatches.push(file.path);
      }

      const faithful =
        sizeBytesActual === file.sizeBytes &&
        actualSha256 === file.sha256 &&
        (file.fileType !== 'text' || lineEndingActual === file.lineEnding) &&
        (file.bom === undefined || bomActual === bomExpected);
      if (faithful) {
        reconstructedSuccessfully.push(file.path);
      } else {
        couldNotReconstructFaithfully.push(file.path);
      }

      outcomes.push({
        path: file.path,
        destinationPath: destRel,
        status: faithful ? (prev?.status === 'updated' ? 'updated' : 'reconstructed') : 'failed',
        reason: faithful ? undefined : 'Integrity check mismatch between internal JSON IR and reconstructed file.',
        expectedSha256: file.sha256,
        actualSha256,
        encoding: file.encoding,
        lineEndingExpected: file.lineEnding,
        lineEndingActual,
        bomExpected,
        bomActual,
        sizeBytesExpected: file.sizeBytes,
        sizeBytesActual,
        verified: faithful,
      });
    }

    // Check expected directories
    let verifiedDirectories = 0;
    for (const d of ir.directories) {
      const destDir = joinDestPath(meta.destinationPrefix, d);
      const resolved = deps.resolveWorkspaceFile(dirs, destDir);
      if (resolved.ok && fs.existsSync(resolved.absPath) && fs.statSync(resolved.absPath).isDirectory()) {
        verifiedDirectories++;
      }
    }

    // Detect unexpected files inside the target destination prefix (only meaningful if scoped prefix set)
    const unexpectedFiles: string[] = [];
    if (meta.destinationPrefix) {
      const onDisk = listWorkspaceFilesUnderPrefix(
        dirs.workspace,
        meta.destinationPrefix,
        deps.assertNoSymlinkInside
      );
      for (const rel of onDisk) {
        if (!expectedDestPaths.has(rel)) {
          unexpectedFiles.push(rel);
        }
      }
    }

    const nonFaithfulReasons: string[] = [];
    if (ir.files.length === 0) nonFaithfulReasons.push('No files were discovered in the source directory.');
    if (ir.skippedReadErrors.length > 0) nonFaithfulReasons.push(`${ir.skippedReadErrors.length} file(s) skipped during read-only discovery.`);
    if (blockedBucket.length > 0) nonFaithfulReasons.push(`${blockedBucket.length} file(s) blocked by security inspection.`);
    if (excludedBucket.length > 0) nonFaithfulReasons.push(`${excludedBucket.length} file(s) excluded by user.`);
    if (requiresManualReviewBucket.length > 0) nonFaithfulReasons.push(`${requiresManualReviewBucket.length} file(s) awaiting manual review approval.`);
    if (alteredForSecurity.length > 0) nonFaithfulReasons.push(`${alteredForSecurity.length} file(s) altered per explicit security modification.`);
    if (missingFiles.length > 0) nonFaithfulReasons.push(`${missingFiles.length} approved file(s) missing on disk.`);
    if (hashMismatches.length > 0) nonFaithfulReasons.push(`${hashMismatches.length} file(s) failed SHA-256 verification.`);
    if (lineEndingMismatches.length > 0) nonFaithfulReasons.push(`${lineEndingMismatches.length} file(s) had line-ending differences.`);
    if (bomMismatches.length > 0) nonFaithfulReasons.push(`${bomMismatches.length} file(s) had BOM differences.`);
    if (incompleteWrites.length > 0) nonFaithfulReasons.push(`${incompleteWrites.length} file(s) had byte-size mismatches.`);
    if (couldNotReconstructFaithfully.length > 0 && nonFaithfulReasons.length === 0) {
      nonFaithfulReasons.push(`${couldNotReconstructFaithfully.length} file(s) could not be reconstructed faithfully.`);
    }

    const exact100PercentFaithful =
      ir.files.length > 0 &&
      ir.skippedReadErrors.length === 0 &&
      blockedBucket.length === 0 &&
      excludedBucket.length === 0 &&
      requiresManualReviewBucket.length === 0 &&
      couldNotReconstructFaithfully.length === 0 &&
      missingFiles.length === 0 &&
      hashMismatches.length === 0 &&
      encodingMismatches.length === 0 &&
      lineEndingMismatches.length === 0 &&
      bomMismatches.length === 0 &&
      binaryMismatches.length === 0 &&
      incompleteWrites.length === 0 &&
      alteredForSecurity.length === 0 &&
      reconstructedSuccessfully.length === ir.files.length;

    const hasHardFailure =
      ir.files.length === 0 ||
      missingFiles.length > 0 ||
      hashMismatches.length > 0 ||
      encodingMismatches.length > 0 ||
      lineEndingMismatches.length > 0 ||
      bomMismatches.length > 0 ||
      binaryMismatches.length > 0 ||
      incompleteWrites.length > 0 ||
      (approvedBucket.length > 0 && reconstructedSuccessfully.length === 0 && outcomes.some((o) => o.status === 'failed'));

    const outcomeClassification: ReconstructionOutcomeClassification = hasHardFailure
      ? 'FAILED RECONSTRUCTION'
      : exact100PercentFaithful
        ? 'EXACT RECONSTRUCTION'
        : alteredForSecurity.length > 0
          ? 'MODIFIED RECONSTRUCTION'
          : requiresManualReviewBucket.length > 0
            ? 'PARTIAL RECONSTRUCTION'
            : 'FILTERED RECONSTRUCTION';

    return {
      verifiedAt: new Date().toISOString(),
      sessionId: meta.id,
      projectId: dirs.projectId,
      sourceName: ir.sourceName,
      destinationPrefix: meta.destinationPrefix,
      conflictStrategy: meta.conflictStrategy,
      backupId: meta.backupId,
      disclaimer: SECURITY_DISCLAIMER,
      exact100PercentFaithful,
      outcomeClassification,
      nonFaithfulReasons,
      counts: {
        readSuccessfully: readSuccessfully.length,
        convertedSuccessfully: convertedSuccessfully.length,
        approved: approvedBucket.length,
        blocked: blockedBucket.length,
        excluded: excludedBucket.length,
        reconstructedSuccessfully: reconstructedSuccessfully.length,
        requiresManualReview: requiresManualReviewBucket.length,
        couldNotReconstructFaithfully: couldNotReconstructFaithfully.length,
      },
      integrityChecks: {
        expectedFileCount: approvedBucket.length,
        verifiedFileCount: outcomes.filter((o) => o.verified).length,
        expectedDirectories: ir.directories.length,
        verifiedDirectories,
        missingFiles,
        unexpectedFiles,
        hashMismatches,
        encodingMismatches,
        lineEndingMismatches,
        bomMismatches,
        binaryMismatches,
        incompleteWrites,
        alteredForSecurity,
        skippedReadErrors: ir.skippedReadErrors.length,
      },
      buckets: {
        readSuccessfully,
        convertedSuccessfully,
        approved: approvedBucket,
        blocked: blockedBucket,
        excluded: excludedBucket,
        reconstructedSuccessfully,
        requiresManualReview: requiresManualReviewBucket,
        couldNotReconstructFaithfully,
      },
      outcomes,
    };
  };

  // --- 1. Engine ownership descriptor ---
  app.get(
    '/api/studio/projects/:projectId/source/reconstruction/engine-manifest',
    (req: Request, res: Response) => {
      const ctx = deps.authorize(req, res, 'projects:read');
      if (!ctx) return;
      res.json({
        ok: true,
        projectId: ctx.dirs.projectId,
        engine: {
          id: `valdevra-recon-${ctx.dirs.projectId}`,
          version: '1.0.0',
          irSchema: RECONSTRUCTION_IR_SCHEMA,
          ownerProjectId: ctx.dirs.projectId,
          isolationBoundary: `projects/${ctx.dirs.projectId}/reconstruction`,
          destinationBoundary: `projects/${ctx.dirs.projectId}/workspace`,
          zeroGlobalDependencies: true,
          originalSourceMode: 'read-only-local',
          uploadsAllowed: false,
          externalJsonImportAllowed: false,
          supportedReadModes: ['read-only-local-path', 'read-only-directory-handle'],
          neverExecutesImportedCode: true,
          staticAnalysisDisclaimer: SECURITY_DISCLAIMER,
          pipeline: [
            'read-only-source-access',
            'complete-source-discovery',
            'internal-json-conversion',
            'ir-validation',
            'static-security-inspection',
            'content-classification',
            'user-approval',
            'ir-to-disk-reconstruction',
            'integrity-verification',
            'reconstruction-report',
          ],
        },
      });
    }
  );

  // --- 1b. Zero-upload read-only local directory reader → internal JSON → static security inspection ---
  app.post(
    '/api/studio/projects/:projectId/source/reconstruction/read-local',
    jsonParser,
    (req: Request, res: Response) => {
      const ctx = deps.authorize(req, res, 'projects:write');
      if (!ctx) return;
      if (deps.isSuperAdmin && !deps.isSuperAdmin(req)) {
        res.status(403).json({
          code: 'FORBIDDEN',
          error: 'Only verified Studio superadmin accounts can read local filesystem directories.',
        });
        return;
      }

      const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
      if (contentType.includes('multipart/form-data')) {
        res.status(400).json({
          error: 'Direct file uploads are disabled. Provide a local directory path for read-only inspection.',
        });
        return;
      }

      const blockedRoots: string[] = [ctx.dirs.root];
      if (deps.studioDataRoot) blockedRoots.push(deps.studioDataRoot);
      const pathCheck = validateLocalReadOnlySourcePath(
        (req.body as { sourcePath?: unknown } | undefined)?.sourcePath,
        blockedRoots
      );
      if (!pathCheck.ok) {
        res.status(pathCheck.status).json({ error: pathCheck.error });
        return;
      }

      const readRes = readLocalDirectoryReadOnly(pathCheck.resolvedPath);
      if (!readRes.ok) {
        res.status(400).json({ error: readRes.error });
        return;
      }

      const ir = buildInternalProjectIR(readRes.files, {
        sourceName: pathCheck.sourceName,
        stripCommonRoot: false,
        skippedReadErrors: readRes.skippedReadErrors,
      });
      const validation = validateInternalProjectIR(ir);
      if (!validation.ok) {
        res.status(400).json({
          error: 'Engine-generated internal JSON IR failed validation.',
          errors: validation.errors,
          warnings: validation.warnings,
        });
        return;
      }

      const securityReport = inspectInternalProjectIR(ir);
      const sessionId = `recon-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      const sessionDir = path.join(getReconRoot(ctx.dirs), sessionId);

      deps.writeJsonAtomic(path.join(sessionDir, 'ir.json'), ir);
      deps.writeJsonAtomic(path.join(sessionDir, 'security-report.json'), securityReport);

      const now = new Date().toISOString();
      const meta: ReconstructionSessionMeta = {
        id: sessionId,
        projectId: ctx.dirs.projectId,
        sourceName: ir.sourceName,
        sourceMode: 'read-only-local-path',
        status: 'inspected',
        createdAt: now,
        updatedAt: now,
        actorId: ctx.actorId,
        irSchema: ir.schema,
        irTotals: ir.totals,
        securitySummary: securityReport.summary,
        destinationPrefix: '',
        conflictStrategy: 'preserve-existing',
        approvedPaths: [],
        excludedPaths: [],
        rejectedDependencies: [],
      };
      deps.writeJsonAtomic(path.join(sessionDir, 'session.json'), meta);

      res.status(201).json({
        ok: true,
        projectId: ctx.dirs.projectId,
        session: meta,
        irSummary: summarizeIR(ir),
        validationWarnings: validation.warnings,
        securityReport,
      });
    }
  );

  // --- 2. List project-local reconstruction sessions ---
  app.get(
    '/api/studio/projects/:projectId/source/reconstruction/sessions',
    (req: Request, res: Response) => {
      const ctx = deps.authorize(req, res, 'projects:read');
      if (!ctx) return;
      const root = getReconRoot(ctx.dirs);
      const sessions: ReconstructionSessionMeta[] = [];
      if (fs.existsSync(root)) {
        for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
          if (!entry.isDirectory() || !SAFE_SESSION_ID_RE.test(entry.name)) continue;
          const meta = deps.readJsonSafe<ReconstructionSessionMeta>(
            path.join(root, entry.name, 'session.json')
          );
          if (meta && meta.projectId === ctx.dirs.projectId) {
            sessions.push(meta);
          }
        }
      }
      sessions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      res.json({ ok: true, projectId: ctx.dirs.projectId, sessions });
    }
  );

  // --- 3. Create session from internally generated IR JSON & run server-side inspection ---
  app.post(
    '/api/studio/projects/:projectId/source/reconstruction/sessions',
    irJsonParser,
    (req: Request, res: Response) => {
      const ctx = deps.authorize(req, res, 'projects:write');
      if (!ctx) return;
      const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
      if (contentType.includes('multipart/form-data')) {
        res.status(400).json({
          error: 'Direct file uploads are disabled in the Reconstruction Engine.',
        });
        return;
      }
      const rawIR = (req.body as { ir?: unknown } | undefined)?.ir;
      const validation = validateInternalProjectIR(rawIR);
      if (!validation.ok) {
        res.status(400).json({
          error: 'Internal JSON IR failed validation before security inspection.',
          errors: validation.errors,
          warnings: validation.warnings,
        });
        return;
      }
      const ir = rawIR as InternalProjectIR;
      if (ir.files.length > MAX_IR_FILES) {
        res.status(400).json({
          error: `Project contains ${ir.files.length} files, exceeding the ${MAX_IR_FILES}-file reconstruction limit.`,
        });
        return;
      }
      if (ir.totals.totalBytes > MAX_IR_TOTAL_BYTES) {
        res.status(400).json({
          error: `Project total size exceeds the ${Math.round(MAX_IR_TOTAL_BYTES / (1024 * 1024))} MB reconstruction limit.`,
        });
        return;
      }

      // Re-run full static security inspection authoritatively on the server
      const securityReport = inspectInternalProjectIR(ir);
      const sessionId = `recon-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      const sessionDir = path.join(getReconRoot(ctx.dirs), sessionId);

      deps.writeJsonAtomic(path.join(sessionDir, 'ir.json'), ir);
      deps.writeJsonAtomic(path.join(sessionDir, 'security-report.json'), securityReport);

      const now = new Date().toISOString();
      const meta: ReconstructionSessionMeta = {
        id: sessionId,
        projectId: ctx.dirs.projectId,
        sourceName: ir.sourceName,
        sourceMode: 'read-only-directory-handle',
        status: 'inspected',
        createdAt: now,
        updatedAt: now,
        actorId: ctx.actorId,
        irSchema: ir.schema,
        irTotals: ir.totals,
        securitySummary: securityReport.summary,
        destinationPrefix: '',
        conflictStrategy: 'preserve-existing',
        approvedPaths: [],
        excludedPaths: [],
        rejectedDependencies: [],
      };
      deps.writeJsonAtomic(path.join(sessionDir, 'session.json'), meta);

      res.status(201).json({
        ok: true,
        projectId: ctx.dirs.projectId,
        session: meta,
        irSummary: summarizeIR(ir),
        validationWarnings: validation.warnings,
        securityReport,
      });
    }
  );

  // --- 4. Get single session details + report ---
  app.get(
    '/api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId',
    (req: Request, res: Response) => {
      const ctx = deps.authorize(req, res, 'projects:read');
      if (!ctx) return;
      const sd = getSessionDir(ctx.dirs, String(req.params.sessionId ?? ''));
      if (!sd.ok) {
        res.status(400).json({ error: sd.error });
        return;
      }
      const meta = deps.readJsonSafe<ReconstructionSessionMeta>(path.join(sd.dir, 'session.json'));
      const ir = deps.readJsonSafe<InternalProjectIR>(path.join(sd.dir, 'ir.json'));
      const securityReport = deps.readJsonSafe<SecurityInspectionReport>(
        path.join(sd.dir, 'security-report.json')
      );
      if (!meta || !ir || !securityReport || meta.projectId !== ctx.dirs.projectId) {
        res.status(404).json({ error: 'Reconstruction session not found for this project.' });
        return;
      }
      const verificationReport = deps.readJsonSafe<ReconstructionVerificationReport>(
        path.join(sd.dir, 'reconstruction-report.json')
      );
      res.json({
        ok: true,
        projectId: ctx.dirs.projectId,
        session: meta,
        irSummary: summarizeIR(ir),
        securityReport,
        verificationReport,
      });
    }
  );

  // --- 5. Inspect individual file from project-local internal JSON IR ---
  app.get(
    '/api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId/file',
    (req: Request, res: Response) => {
      const ctx = deps.authorize(req, res, 'projects:read');
      if (!ctx) return;
      const sd = getSessionDir(ctx.dirs, String(req.params.sessionId ?? ''));
      if (!sd.ok) {
        res.status(400).json({ error: sd.error });
        return;
      }
      const relPath = typeof req.query.path === 'string' ? req.query.path : '';
      if (!relPath) {
        res.status(400).json({ error: 'Query parameter "path" is required.' });
        return;
      }
      const meta = deps.readJsonSafe<ReconstructionSessionMeta>(path.join(sd.dir, 'session.json'));
      const ir = deps.readJsonSafe<InternalProjectIR>(path.join(sd.dir, 'ir.json'));
      const securityReport = deps.readJsonSafe<SecurityInspectionReport>(
        path.join(sd.dir, 'security-report.json')
      );
      if (!meta || !ir || !securityReport || meta.projectId !== ctx.dirs.projectId) {
        res.status(404).json({ error: 'Reconstruction session not found for this project.' });
        return;
      }
      const file = ir.files.find((f) => f.path === relPath);
      if (!file) {
        res.status(404).json({ error: `File "${relPath}" not found in session internal JSON IR.` });
        return;
      }
      const security = securityReport.files.find((f) => f.path === relPath) ?? null;
      res.json({
        ok: true,
        projectId: ctx.dirs.projectId,
        file: {
          ...file,
          // Keep preview bounded for very large binary payloads while retaining full metadata
          content:
            file.fileType === 'binary' && file.content.length > 4096
              ? `${file.content.slice(0, 4096)}…`
              : file.content,
          contentTruncated: file.fileType === 'binary' && file.content.length > 4096,
        },
        security,
      });
    }
  );

  const sanitizeStringList = (raw: unknown): string[] => {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of raw) {
      if (typeof item !== 'string' || !item || item.length > 512) continue;
      if (seen.has(item)) continue;
      seen.add(item);
      out.push(item);
      if (out.length >= MAX_IR_FILES) break;
    }
    return out;
  };

  // --- 5b. Read-only preflight dry-run preview (zero bytes written) ---
  app.post(
    '/api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId/preview',
    jsonParser,
    (req: Request, res: Response) => {
      const ctx = deps.authorize(req, res, 'projects:read');
      if (!ctx) return;
      const sd = getSessionDir(ctx.dirs, String(req.params.sessionId ?? ''));
      if (!sd.ok) {
        res.status(400).json({ error: sd.error });
        return;
      }
      const meta = deps.readJsonSafe<ReconstructionSessionMeta>(path.join(sd.dir, 'session.json'));
      const ir = deps.readJsonSafe<InternalProjectIR>(path.join(sd.dir, 'ir.json'));
      const securityReport = deps.readJsonSafe<SecurityInspectionReport>(
        path.join(sd.dir, 'security-report.json')
      );
      if (!meta || !ir || !securityReport || meta.projectId !== ctx.dirs.projectId) {
        res.status(404).json({ error: 'Reconstruction session not found for this project.' });
        return;
      }

      const body = (req.body ?? {}) as {
        approvedPaths?: unknown;
        excludedPaths?: unknown;
        rejectedDependencies?: unknown;
        destinationPrefix?: unknown;
        conflictStrategy?: unknown;
      };
      const prefixCheck = sanitizeDestinationPrefix(body.destinationPrefix);
      if (!prefixCheck.ok) {
        res.status(400).json({ error: prefixCheck.error });
        return;
      }
      const destinationPrefix = prefixCheck.prefix;
      const conflictStrategy: SourceConflictStrategy =
        body.conflictStrategy === 'overwrite-changed' ||
        body.conflictStrategy === 'fail-on-conflict' ||
        body.conflictStrategy === 'preserve-existing'
          ? body.conflictStrategy
          : 'preserve-existing';

      const approvedSet = new Set(sanitizeStringList(body.approvedPaths));
      const excludedSet = new Set(sanitizeStringList(body.excludedPaths));
      const rejectedDepSet = new Set(sanitizeStringList(body.rejectedDependencies));
      const secByPath = new Map(securityReport.files.map((f) => [f.path, f]));

      const conflicts: string[] = [];
      const plan: Array<{
        path: string;
        destinationPath: string;
        action:
          | 'create'
          | 'update'
          | 'unchanged'
          | 'preserve-existing'
          | 'alter-security'
          | 'block'
          | 'exclude'
          | 'skip-unsupported'
          | 'needs-approval';
        conflict: boolean;
        reason?: string;
      }> = [];

      let willCreate = 0;
      let willUpdate = 0;
      let willUnchanged = 0;
      let willPreserveExisting = 0;
      let willAlterSecurity = 0;
      let willBlock = 0;
      let willExclude = 0;
      let willSkipUnsupported = 0;
      let needsManualApproval = 0;

      for (const file of ir.files) {
        const sec = secByPath.get(file.path);
        const destRel = joinDestPath(destinationPrefix, file.path);

        if (!sec || sec.classification === 'blocked') {
          willBlock++;
          plan.push({
            path: file.path,
            destinationPath: destRel,
            action: 'block',
            conflict: false,
            reason: sec?.findings[0]?.message ?? 'Blocked by static security policy.',
          });
          continue;
        }
        if (sec.classification === 'unsupported') {
          willSkipUnsupported++;
          plan.push({
            path: file.path,
            destinationPath: destRel,
            action: 'skip-unsupported',
            conflict: false,
            reason: sec.findings[0]?.message ?? 'Unsupported format for reconstruction.',
          });
          continue;
        }
        if (excludedSet.has(file.path)) {
          willExclude++;
          plan.push({
            path: file.path,
            destinationPath: destRel,
            action: 'exclude',
            conflict: false,
            reason: 'Excluded by user.',
          });
          continue;
        }
        if (sec.requiresExplicitApproval && !approvedSet.has(file.path)) {
          needsManualApproval++;
          plan.push({
            path: file.path,
            destinationPath: destRel,
            action: 'needs-approval',
            conflict: false,
            reason: 'Awaiting explicit manual approval.',
          });
          continue;
        }

        const resolved = deps.resolveWorkspaceFile(ctx.dirs, destRel);
        if (!resolved.ok) {
          willBlock++;
          plan.push({
            path: file.path,
            destinationPath: destRel,
            action: 'block',
            conflict: false,
            reason: resolved.error,
          });
          continue;
        }

        const pathExists = fs.existsSync(resolved.absPath);
        const existingStat = pathExists ? fs.lstatSync(resolved.absPath) : null;
        if (existingStat && !existingStat.isFile()) {
          willBlock++;
          conflicts.push(destRel);
          plan.push({
            path: file.path,
            destinationPath: destRel,
            action: 'block',
            conflict: true,
            reason: 'Destination path already exists as a directory or non-regular entry.',
          });
          continue;
        }
        const exists = Boolean(existingStat);
        const existingDiffers =
          exists && sha256Hex(fs.readFileSync(resolved.absPath)) !== file.sha256;
        if (existingDiffers) {
          conflicts.push(destRel);
          if (conflictStrategy === 'preserve-existing') {
            willPreserveExisting++;
            plan.push({
              path: file.path,
              destinationPath: destRel,
              action: 'preserve-existing',
              conflict: true,
              reason: 'Existing project file differs and will be preserved.',
            });
            continue;
          }
        }

        if (file.role === 'manifest' && file.fileType === 'text' && rejectedDepSet.size > 0) {
          const stripped = stripRejectedDependencies(file.content, rejectedDepSet);
          if (stripped.removed.length > 0) {
            willAlterSecurity++;
            plan.push({
              path: file.path,
              destinationPath: destRel,
              action: 'alter-security',
              conflict: existingDiffers,
              reason: `Will strip rejected dependencies: ${stripped.removed.join(', ')}.`,
            });
            continue;
          }
        }

        if (!exists) {
          willCreate++;
          plan.push({ path: file.path, destinationPath: destRel, action: 'create', conflict: false });
        } else if (existingDiffers) {
          willUpdate++;
          plan.push({
            path: file.path,
            destinationPath: destRel,
            action: 'update',
            conflict: true,
            reason: 'Will overwrite differing project file after creating a safety backup.',
          });
        } else {
          willUnchanged++;
          plan.push({ path: file.path, destinationPath: destRel, action: 'unchanged', conflict: false });
        }
      }

      const willAbortOnConflict = conflictStrategy === 'fail-on-conflict' && conflicts.length > 0;
      const predictedOutcomeClassification: ReconstructionOutcomeClassification =
        ir.files.length === 0 || willAbortOnConflict
          ? 'FAILED RECONSTRUCTION'
          : willAlterSecurity > 0
            ? 'MODIFIED RECONSTRUCTION'
            : needsManualApproval > 0
              ? 'PARTIAL RECONSTRUCTION'
              : ir.skippedReadErrors.length > 0 ||
                  willBlock > 0 ||
                  willExclude > 0 ||
                  willSkipUnsupported > 0 ||
                  willPreserveExisting > 0
                ? 'FILTERED RECONSTRUCTION'
                : 'EXACT RECONSTRUCTION';

      res.json({
        ok: true,
        projectId: ctx.dirs.projectId,
        sessionId: meta.id,
        dryRun: true,
        destinationPrefix,
        conflictStrategy,
        willAbortOnConflict,
        conflicts,
        predictedOutcomeClassification,
        summary: {
          totalFiles: ir.files.length,
          willCreate,
          willUpdate,
          willUnchanged,
          willPreserveExisting,
          willAlterSecurity,
          willBlock,
          willExclude,
          willSkipUnsupported,
          needsManualApproval,
          conflictCount: conflicts.length,
        },
        plan,
      });
    }
  );

  // --- 6. Reconstruct approved files strictly from internal JSON IR into project workspace ---
  app.post(
    '/api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId/reconstruct',
    jsonParser,
    (req: Request, res: Response) => {
      const ctx = deps.authorize(req, res, 'projects:write');
      if (!ctx) return;
      const sd = getSessionDir(ctx.dirs, String(req.params.sessionId ?? ''));
      if (!sd.ok) {
        res.status(400).json({ error: sd.error });
        return;
      }
      const meta = deps.readJsonSafe<ReconstructionSessionMeta>(path.join(sd.dir, 'session.json'));
      const ir = deps.readJsonSafe<InternalProjectIR>(path.join(sd.dir, 'ir.json'));
      const securityReport = deps.readJsonSafe<SecurityInspectionReport>(
        path.join(sd.dir, 'security-report.json')
      );
      if (!meta || !ir || !securityReport || meta.projectId !== ctx.dirs.projectId) {
        res.status(404).json({ error: 'Reconstruction session not found for this project.' });
        return;
      }

      // Re-validate IR integrity right before writing
      const irCheck = validateInternalProjectIR(ir);
      if (!irCheck.ok) {
        res.status(400).json({ error: 'Internal JSON IR failed integrity validation.', errors: irCheck.errors });
        return;
      }

      const body = (req.body ?? {}) as {
        approvedPaths?: unknown;
        excludedPaths?: unknown;
        rejectedDependencies?: unknown;
        destinationPrefix?: unknown;
        conflictStrategy?: unknown;
      };

      const prefixCheck = sanitizeDestinationPrefix(body.destinationPrefix);
      if (!prefixCheck.ok) {
        res.status(400).json({ error: prefixCheck.error });
        return;
      }
      const destinationPrefix = prefixCheck.prefix;
      const conflictStrategy: SourceConflictStrategy =
        body.conflictStrategy === 'overwrite-changed' ||
        body.conflictStrategy === 'fail-on-conflict' ||
        body.conflictStrategy === 'preserve-existing'
          ? body.conflictStrategy
          : 'preserve-existing';

      const approvedPaths = sanitizeStringList(body.approvedPaths);
      const excludedPaths = sanitizeStringList(body.excludedPaths);
      const rejectedDependencies = sanitizeStringList(body.rejectedDependencies);

      const approvedSet = new Set(approvedPaths);
      const excludedSet = new Set(excludedPaths);
      const rejectedDepSet = new Set(rejectedDependencies);
      const secByPath = new Map(securityReport.files.map((f) => [f.path, f]));

      // Fail-on-conflict preflight check before writing any file
      if (conflictStrategy === 'fail-on-conflict') {
        const conflicts: string[] = [];
        for (const file of ir.files) {
          const sec = secByPath.get(file.path);
          if (!sec || !sec.canReconstruct || excludedSet.has(file.path)) continue;
          if (sec.requiresExplicitApproval && !approvedSet.has(file.path)) continue;
          const destRel = joinDestPath(destinationPrefix, file.path);
          const resolved = deps.resolveWorkspaceFile(ctx.dirs, destRel);
          if (resolved.ok && fs.existsSync(resolved.absPath)) {
            const st = fs.lstatSync(resolved.absPath);
            if (!st.isFile()) {
              conflicts.push(destRel);
            } else {
              const diskSha = sha256Hex(fs.readFileSync(resolved.absPath));
              if (diskSha !== file.sha256) conflicts.push(destRel);
            }
          }
        }
        if (conflicts.length > 0) {
          res.status(409).json({
            error: `Reconstruction aborted under fail-on-conflict strategy (${conflicts.length} conflicting file(s)).`,
            conflicts,
          });
          return;
        }
      }

      // Take safety snapshot before modifying project workspace
      const backup = deps.createSafetyBackup(
        ctx.dirs,
        ctx.actorId,
        `Before reconstructing "${ir.sourceName}"`,
        `reconstruction:${meta.id}`
      );

      const origins = deps.loadOrigins(ctx.dirs);
      const filesAdded: string[] = [];
      const filesUpdated: string[] = [];
      const filesSkipped: string[] = [];
      const initialOutcomes: ReconstructionFileOutcome[] = [];
      const alteredMap = new Map<string, { sha256: string; reason: string }>();

      interface StagedWrite {
        file: IRFileRecord;
        destRel: string;
        absPath: string;
        stagingPath: string;
        expectedWriteSha256: string;
        expectedWriteSize: number;
        exists: boolean;
        securityModifiedReason?: string;
      }

      const stagingDir = path.join(sd.dir, `staging-${crypto.randomBytes(4).toString('hex')}`);
      const stagedWrites: StagedWrite[] = [];
      const rollbackBackups: Array<{ absPath: string; previousBytes: Buffer | null }> = [];

      try {
        fs.mkdirSync(stagingDir, { recursive: true });

        // Phase A: Decode, apply explicit security modifications, write & verify every file in project-local staging
        for (let i = 0; i < ir.files.length; i++) {
          const file = ir.files[i];
          const sec = secByPath.get(file.path);
          const destRel = joinDestPath(destinationPrefix, file.path);

          // HARD SECURITY GATE: blocked files can NEVER be written
          if (!sec || sec.classification === 'blocked') {
            filesSkipped.push(file.path);
            continue;
          }
          if (sec.classification === 'unsupported' || excludedSet.has(file.path)) {
            filesSkipped.push(file.path);
            continue;
          }
          if (sec.requiresExplicitApproval && !approvedSet.has(file.path)) {
            filesSkipped.push(file.path);
            continue;
          }

          const resolved = deps.resolveWorkspaceFile(ctx.dirs, destRel);
          if (!resolved.ok) {
            filesSkipped.push(file.path);
            continue;
          }

          const pathExists = fs.existsSync(resolved.absPath);
          const existingStat = pathExists ? fs.lstatSync(resolved.absPath) : null;
          if (existingStat && !existingStat.isFile()) {
            filesSkipped.push(destRel);
            initialOutcomes.push({
              path: file.path,
              destinationPath: destRel,
              status: 'failed',
              reason: 'Destination path already exists as a directory or non-regular entry.',
              expectedSha256: file.sha256,
              encoding: file.encoding,
              lineEndingExpected: file.lineEnding,
              bomExpected: file.bom ?? 'none',
              sizeBytesExpected: file.sizeBytes,
              verified: false,
            });
            continue;
          }
          const exists = Boolean(existingStat);
          if (exists && conflictStrategy === 'preserve-existing') {
            const existingBytes = fs.readFileSync(resolved.absPath);
            const existingSha = sha256Hex(existingBytes);
            if (existingSha !== file.sha256) {
              filesSkipped.push(destRel);
              initialOutcomes.push({
                path: file.path,
                destinationPath: destRel,
                status: 'skipped-existing',
                reason: 'Existing project file preserved under preserve-existing strategy.',
                expectedSha256: file.sha256,
                actualSha256: existingSha,
                encoding: file.encoding,
                lineEndingExpected: file.lineEnding,
                bomExpected: file.bom ?? 'none',
                bomActual: detectBom(new Uint8Array(existingBytes)),
                sizeBytesExpected: file.sizeBytes,
                sizeBytesActual: existingBytes.byteLength,
                verified: false,
              });
              continue;
            }
          }

          let bytesToWrite: Buffer = Buffer.from(decodeIRFileBytes(file));
          let securityModifiedReason: string | undefined;

          if (file.role === 'manifest' && file.fileType === 'text' && rejectedDepSet.size > 0) {
            const stripped = stripRejectedDependencies(file.content, rejectedDepSet);
            if (stripped.removed.length > 0) {
              bytesToWrite = Buffer.from(stripped.content, 'utf8');
              securityModifiedReason = `Rejected unsafe dependencies removed: ${stripped.removed.join(', ')}.`;
              alteredMap.set(file.path, {
                sha256: sha256Hex(bytesToWrite),
                reason: securityModifiedReason,
              });
            }
          }

          const expectedWriteSha256 = sha256Hex(bytesToWrite);
          const stagingPath = path.join(stagingDir, `${i}.tmp`);
          fs.writeFileSync(stagingPath, bytesToWrite);
          const stagedCheck = fs.readFileSync(stagingPath);
          if (stagedCheck.byteLength !== bytesToWrite.byteLength || sha256Hex(stagedCheck) !== expectedWriteSha256) {
            throw new Error(`Staging integrity check failed for "${file.path}".`);
          }

          stagedWrites.push({
            file,
            destRel,
            absPath: resolved.absPath,
            stagingPath,
            expectedWriteSha256,
            expectedWriteSize: bytesToWrite.byteLength,
            exists,
            securityModifiedReason,
          });
        }

        // Phase B: Commit staged files atomically into the project workspace with rollback snapshot
        for (const item of stagedWrites) {
          const previousBytes = item.exists && fs.existsSync(item.absPath)
            ? fs.readFileSync(item.absPath)
            : null;
          rollbackBackups.push({ absPath: item.absPath, previousBytes });

          const stagedBytes = fs.readFileSync(item.stagingPath);
          deps.writeFileAtomic(item.absPath, stagedBytes);
          origins[item.destRel] = 'bundle';

          if (item.exists) {
            filesUpdated.push(item.destRel);
          } else {
            filesAdded.push(item.destRel);
          }

          initialOutcomes.push({
            path: item.file.path,
            destinationPath: item.destRel,
            status: item.securityModifiedReason ? 'altered-security' : item.exists ? 'updated' : 'reconstructed',
            reason: item.securityModifiedReason,
            expectedSha256: item.file.sha256,
            encoding: item.file.encoding,
            lineEndingExpected: item.file.lineEnding,
            bomExpected: item.file.bom ?? 'none',
            sizeBytesExpected: item.file.sizeBytes,
            verified: true,
          });
        }

        deps.saveOrigins(ctx.dirs, origins);
      } catch (err) {
        // Roll back any workspace files modified during this aborted transaction
        for (let i = rollbackBackups.length - 1; i >= 0; i--) {
          const rb = rollbackBackups[i];
          try {
            if (rb.previousBytes === null) {
              fs.rmSync(rb.absPath, { force: true });
            } else {
              deps.writeFileAtomic(rb.absPath, rb.previousBytes);
            }
          } catch {
            // Best-effort rollback; safety backup remains available for full restore.
          }
        }
        res.status(500).json({
          ok: false,
          outcomeClassification: 'FAILED RECONSTRUCTION',
          backupId: backup.id,
          error: `Reconstruction transaction failed and rolled back cleanly: ${err instanceof Error ? err.message : 'write error'}.`,
        });
        return;
      } finally {
        fs.rmSync(stagingDir, { recursive: true, force: true });
      }

      // Update session metadata
      meta.status = 'reconstructed';
      meta.updatedAt = new Date().toISOString();
      meta.destinationPrefix = destinationPrefix;
      meta.conflictStrategy = conflictStrategy;
      meta.backupId = backup.id;
      meta.approvedPaths = approvedPaths;
      meta.excludedPaths = excludedPaths;
      meta.rejectedDependencies = rejectedDependencies;

      // Immediately execute independent disk-vs-IR integrity verification
      const verificationReport = runVerification(
        ctx.dirs,
        meta,
        ir,
        securityReport,
        initialOutcomes,
        alteredMap
      );
      meta.exact100PercentFaithful = verificationReport.exact100PercentFaithful;
      meta.outcomeClassification = verificationReport.outcomeClassification;

      deps.writeJsonAtomic(path.join(sd.dir, 'session.json'), meta);
      deps.writeJsonAtomic(path.join(sd.dir, 'reconstruction-report.json'), verificationReport);

      deps.appendHistory(ctx.dirs, ctx.actorId, {
        operation: 'reconstruction-complete',
        summary: `Reconstructed "${ir.sourceName}" (${verificationReport.counts.reconstructedSuccessfully}/${ir.files.length} files, backup ${backup.id}).`,
        filesAdded,
        filesUpdated,
        filesMerged: [],
        filesSkipped,
        filesDeleted: [],
        backupId: backup.id,
      });

      res.json({
        ok: true,
        projectId: ctx.dirs.projectId,
        session: meta,
        backupId: backup.id,
        verificationReport,
      });
    }
  );

  // --- 7. Re-run independent integrity verification ---
  app.post(
    '/api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId/verify',
    (req: Request, res: Response) => {
      const ctx = deps.authorize(req, res, 'projects:read');
      if (!ctx) return;
      const sd = getSessionDir(ctx.dirs, String(req.params.sessionId ?? ''));
      if (!sd.ok) {
        res.status(400).json({ error: sd.error });
        return;
      }
      const meta = deps.readJsonSafe<ReconstructionSessionMeta>(path.join(sd.dir, 'session.json'));
      const ir = deps.readJsonSafe<InternalProjectIR>(path.join(sd.dir, 'ir.json'));
      const securityReport = deps.readJsonSafe<SecurityInspectionReport>(
        path.join(sd.dir, 'security-report.json')
      );
      if (!meta || !ir || !securityReport || meta.projectId !== ctx.dirs.projectId) {
        res.status(404).json({ error: 'Reconstruction session not found for this project.' });
        return;
      }
      const prevReport = deps.readJsonSafe<ReconstructionVerificationReport>(
        path.join(sd.dir, 'reconstruction-report.json')
      );
      const verificationReport = runVerification(
        ctx.dirs,
        meta,
        ir,
        securityReport,
        prevReport?.outcomes
      );
      meta.exact100PercentFaithful = verificationReport.exact100PercentFaithful;
      meta.outcomeClassification = verificationReport.outcomeClassification;
      meta.updatedAt = new Date().toISOString();
      deps.writeJsonAtomic(path.join(sd.dir, 'session.json'), meta);
      deps.writeJsonAtomic(path.join(sd.dir, 'reconstruction-report.json'), verificationReport);

      res.json({
        ok: true,
        projectId: ctx.dirs.projectId,
        session: meta,
        verificationReport,
      });
    }
  );

  // --- 8. Cancel / delete project-local reconstruction session & purge temporary IR ---
  app.delete(
    '/api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId',
    (req: Request, res: Response) => {
      const ctx = deps.authorize(req, res, 'projects:write');
      if (!ctx) return;
      const sd = getSessionDir(ctx.dirs, String(req.params.sessionId ?? ''));
      if (!sd.ok) {
        res.status(400).json({ error: sd.error });
        return;
      }
      if (!fs.existsSync(sd.dir)) {
        res.status(404).json({ error: 'Reconstruction session not found for this project.' });
        return;
      }
      const meta = deps.readJsonSafe<ReconstructionSessionMeta>(path.join(sd.dir, 'session.json'));
      if (!meta || meta.projectId !== ctx.dirs.projectId) {
        res.status(404).json({ error: 'Reconstruction session not found for this project.' });
        return;
      }
      fs.rmSync(sd.dir, { recursive: true, force: true });
      deps.appendHistory(ctx.dirs, ctx.actorId, {
        operation: 'reconstruction-cancel',
        summary: `Removed project reconstruction session "${meta?.sourceName ?? sd.sessionId}".`,
        filesAdded: [],
        filesUpdated: [],
        filesMerged: [],
        filesSkipped: [],
        filesDeleted: [],
      });
      res.json({ ok: true, projectId: ctx.dirs.projectId, deleted: sd.sessionId });
    }
  );

  return [
    'GET /api/studio/projects/:projectId/source/reconstruction/engine-manifest',
    'POST /api/studio/projects/:projectId/source/reconstruction/read-local',
    'GET /api/studio/projects/:projectId/source/reconstruction/sessions',
    'POST /api/studio/projects/:projectId/source/reconstruction/sessions',
    'GET /api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId',
    'GET /api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId/file',
    'POST /api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId/preview',
    'POST /api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId/reconstruct',
    'POST /api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId/verify',
    'DELETE /api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId',
  ];
}
