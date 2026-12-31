/**
 * Project-Only Source Code Authoring, Import, Integration, Backup & Rollback API.
 *
 * STRICT ISOLATION INVARIANTS:
 * - Every route is mounted strictly under `/api/studio/projects/:projectId/source/*`.
 *   Zero global source-writing or global blueprint-importing routes exist here.
 * - Every writable path is confined inside `<dataDir>/projects/<projectId>/` with
 *   `path.resolve` + trailing `path.sep` boundary verification and symlink rejection.
 * - Never writes to Valdevra Studio, ValdevraCMS, or Valdevra.js repository files.
 * - Strict 401-before-404 authentication and per-project RBAC on every route.
 * - Reuses `inspectNpmTarball` / `buildNpmTarball` from `./packageTarball.ts`;
 *   lifecycle scripts are flagged and NEVER executed.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type Request, type Response } from 'express';
import type { ProjectPermission } from '../../packages/cms/projects/src/types.ts';
import {
  DEFAULT_PROJECT_IMPORT_CONFIG,
  computeIntegrationPlan,
  hasUnsafeObjectKey,
  mergePackageJsonContent,
  normalizeSafeRelativePath,
  safeParseJsonObject,
  validateBlueprintJson,
  validateExtensionSourceBundle,
  type IntegrationPlan,
  type ProjectImportConfig,
  type ProjectSourceFileInput,
  type SourceConflictStrategy,
  type SourceOrigin,
} from '../core/projectSourceValidation.ts';
import {
  MAX_TARBALL_COMPRESSED_BYTES,
  buildNpmTarball,
  inspectNpmTarball,
} from './packageTarball.ts';
import {
  mountProjectReconstructionRoutes,
  type ProjectReconstructionContextDirs,
} from './projectReconstructionRoutes.ts';
import type { StudioAuthService } from './studioAuth.ts';

const SAFE_PROJECT_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/;
const SAFE_BACKUP_ID_RE = /^srcbk-[a-z0-9-]{4,80}$/;
const SAFE_BLUEPRINT_ID_RE = /^[a-z0-9][a-z0-9-]{1,78}$/;
const DEFAULT_DATA_DIR = path.resolve(process.cwd(), '.valdevra-data', 'project-source');
const MAX_TOTAL_WORKSPACE_FILES = 600;
const MAX_TOTAL_WORKSPACE_BYTES = 24 * 1024 * 1024; // 24 MB per project source dir
const MAX_HISTORY_ENTRIES = 200;

export interface ProjectSourceRoutesOptions {
  dataDir?: string;
  authService: StudioAuthService;
  projectExists: (projectId: string) => boolean;
  authorizeProjectPermission: (
    req: Request,
    res: Response,
    projectId: string,
    permission: ProjectPermission
  ) => { ok: true; actorId: string } | { ok: false };
  logger?: {
    info: (msg: string, meta?: Record<string, unknown>) => void;
    warn: (msg: string, meta?: Record<string, unknown>) => void;
  };
}

export interface ProjectSourceFileEntry {
  path: string;
  sizeBytes: number;
  sha256: string;
  updatedAt: string;
  origin: SourceOrigin;
}

export interface ProjectSourceHistoryEntry {
  id: string;
  timestamp: string;
  actorId: string;
  operation:
    | 'file-write'
    | 'file-rename'
    | 'file-delete'
    | 'source-writer'
    | 'blueprint-import'
    | 'plugin-import'
    | 'theme-import'
    | 'bundle-import'
    | 'config-update'
    | 'backup-create'
    | 'backup-rollback'
    | 'backup-delete'
    | 'reconstruction-complete'
    | 'reconstruction-cancel'
    | 'catalog-install'
    | 'catalog-uninstall';
  summary: string;
  filesAdded: string[];
  filesUpdated: string[];
  filesMerged: string[];
  filesSkipped: string[];
  filesDeleted: string[];
  backupId?: string;
}

export interface ProjectSourceBackupMeta {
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

interface ProjectSourceBackupRecord extends ProjectSourceBackupMeta {
  files: Record<string, { content: string; encoding?: 'utf8' | 'base64'; origin: SourceOrigin; sha256: string }>;
}

export interface ProjectBlueprintRecord {
  id: string;
  name: string;
  version: string;
  category: string;
  description: string;
  recommendedThemeId?: string;
  requiredPluginIds: string[];
  optionalPluginIds: string[];
  defaultIsolation?: string;
  defaultPages: Array<{ title: string; slug: string; excerpt?: string; body?: string }>;
  defaultMenus: Array<{ location: string; label: string; href: string }>;
  tags: string[];
  dependencies: Record<string, string>;
  sourceFileCount: number;
  importedBy: string;
  importedAt: string;
  raw: Record<string, unknown>;
}

interface ProjectDirs {
  projectId: string;
  root: string;
  workspace: string;
  configFile: string;
  blueprintsDir: string;
  backupsDir: string;
  historyFile: string;
  originsFile: string;
}

function sha256Hex(content: string | Buffer): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

function writeFileAtomic(filePath: string, data: string | Buffer): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmpPath, data, { mode: 0o600 });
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

function writeJsonAtomic(filePath: string, value: unknown): void {
  writeFileAtomic(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function readJsonSafe<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function assertNoSymlinkInside(baseDir: string, targetPath: string): void {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Path escapes isolated project boundary.');
  }
  const rel = path.relative(resolvedBase, resolvedTarget);
  if (!rel) return;
  let current = resolvedBase;
  for (const part of rel.split(path.sep)) {
    if (!part) continue;
    current = path.join(current, part);
    if (!fs.existsSync(current)) break;
    const st = fs.lstatSync(current);
    if (st.isSymbolicLink()) {
      throw new Error('Symbolic links are disallowed inside project source directories.');
    }
  }
}

function decodeIncomingFiles(raw: unknown, maxFileBytes: number): {
  ok: true;
  files: ProjectSourceFileInput[];
} | { ok: false; error: string } {
  if (!Array.isArray(raw)) {
    return { ok: false, error: '"files" must be an array of { path, content } objects.' };
  }
  if (raw.length > MAX_TOTAL_WORKSPACE_FILES) {
    return { ok: false, error: `Import exceeds maximum file limit (${MAX_TOTAL_WORKSPACE_FILES}).` };
  }
  const out: ProjectSourceFileInput[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: 'Each file entry must be an object.' };
    }
    const rec = item as Record<string, unknown>;
    const pathCheck = normalizeSafeRelativePath(typeof rec.path === 'string' ? rec.path : '');
    if (!pathCheck.ok) return { ok: false, error: pathCheck.error };
    if (typeof rec.content !== 'string') {
      return { ok: false, error: `File "${pathCheck.path}" must include string content.` };
    }
    const encoding = rec.encoding === 'base64' ? 'base64' : 'utf8';
    const content =
      encoding === 'base64'
        ? Buffer.from(rec.content, 'base64').toString('utf8')
        : rec.content;
    if (Buffer.byteLength(content, 'utf8') > maxFileBytes) {
      return {
        ok: false,
        error: `File "${pathCheck.path}" exceeds project max file size (${maxFileBytes} bytes).`,
      };
    }
    out.push({ path: pathCheck.path, content, encoding: 'utf8' });
  }
  return { ok: true, files: out };
}

function extractTarballFiles(
  tarballBase64: string,
  maxFileBytes: number
): {
  ok: true;
  manifest: Record<string, unknown>;
  files: ProjectSourceFileInput[];
  lifecycleScripts: string[];
} | { ok: false; error: string } {
  let buf: Buffer;
  try {
    buf = Buffer.from(tarballBase64, 'base64');
  } catch {
    return { ok: false, error: 'Invalid base64 tarball payload.' };
  }
  if (buf.length === 0) {
    return { ok: false, error: 'Tarball payload is empty.' };
  }
  if (buf.length > MAX_TARBALL_COMPRESSED_BYTES) {
    return {
      ok: false,
      error: `Tarball exceeds maximum compressed size (${MAX_TARBALL_COMPRESSED_BYTES} bytes).`,
    };
  }
  let inspected;
  try {
    inspected = inspectNpmTarball(buf);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to inspect .tgz archive.',
    };
  }
  const files: ProjectSourceFileInput[] = [];
  for (const entry of inspected.entries) {
    if (entry.type !== 'file') continue;
    const stripped = entry.name.replace(/^[^/]+\//, '');
    if (!stripped || stripped === entry.name) continue;
    const check = normalizeSafeRelativePath(stripped);
    if (!check.ok) continue;
    if (entry.size > maxFileBytes) {
      return {
        ok: false,
        error: `Archive file "${check.path}" exceeds max file size (${maxFileBytes} bytes).`,
      };
    }
    files.push({
      path: check.path,
      content: entry.content.toString('utf8'),
    });
  }
  return {
    ok: true,
    manifest: inspected.manifest.raw,
    files,
    lifecycleScripts: inspected.manifest.lifecycleScripts,
  };
}

function isValidStrategy(val: unknown): val is SourceConflictStrategy {
  return val === 'preserve-existing' || val === 'overwrite-changed' || val === 'fail-on-conflict';
}

export interface ProjectSourceStorageBridge {
  dataRoot: string;
  projectsRoot: string;
  resolveProjectDirs: (rawProjectId: string) => {
    projectId: string;
    root: string;
    workspace: string;
    metaDir: string;
    installedResourcesFile: string;
  } | null;
  resolveWorkspaceFile: (
    rawProjectId: string,
    rawRelPath: string
  ) => { ok: true; relPath: string; absPath: string } | { ok: false; error: string };
  assertNoSymlinkInside: (baseDir: string, targetPath: string) => void;
  writeFileAtomic: (filePath: string, data: string | Buffer) => void;
  writeJsonAtomic: (filePath: string, value: unknown) => void;
  readJsonSafe: <T>(filePath: string) => T | null;
  createSafetyBackup: (
    rawProjectId: string,
    actorId: string,
    label: string,
    reason: string
  ) => ProjectSourceBackupMeta | null;
  loadOrigins: (rawProjectId: string) => Record<string, SourceOrigin>;
  saveOrigins: (rawProjectId: string, origins: Record<string, SourceOrigin>) => void;
  appendHistory: (
    rawProjectId: string,
    actorId: string,
    entry: Omit<ProjectSourceHistoryEntry, 'id' | 'timestamp' | 'actorId'>
  ) => void;
}

export function mountProjectSourceRoutes(
  app: Express,
  options: ProjectSourceRoutesOptions
): {
  routes: string[];
  purgeProjectData: (projectId: string) => boolean;
  storageBridge: ProjectSourceStorageBridge;
} {
  const dataRoot = path.resolve(options.dataDir ?? DEFAULT_DATA_DIR);
  const projectsRoot = path.join(dataRoot, 'projects');
  const jsonParser = express.json({ limit: '16mb' });

  const resolveProjectDirs = (rawProjectId: string): ProjectDirs | null => {
    const id = rawProjectId.trim();
    if (!SAFE_PROJECT_ID_RE.test(id) || id.includes('..')) return null;
    const root = path.resolve(projectsRoot, id);
    if (!root.startsWith(projectsRoot + path.sep)) return null;
    return {
      projectId: id,
      root,
      workspace: path.join(root, 'workspace'),
      configFile: path.join(root, 'config', 'import-config.json'),
      blueprintsDir: path.join(root, 'blueprints'),
      backupsDir: path.join(root, 'backups'),
      historyFile: path.join(root, 'history', 'changelog.json'),
      originsFile: path.join(root, 'meta', 'file-origins.json'),
    };
  };

  const resolveWorkspaceFile = (dirs: ProjectDirs, rawRelPath: string): {
    ok: true;
    relPath: string;
    absPath: string;
  } | { ok: false; error: string } => {
    const check = normalizeSafeRelativePath(rawRelPath);
    if (!check.ok) return { ok: false, error: check.error };
    const absPath = path.resolve(dirs.workspace, check.path);
    if (!absPath.startsWith(dirs.workspace + path.sep)) {
      return { ok: false, error: 'Resolved path escapes project workspace directory.' };
    }
    try {
      assertNoSymlinkInside(dirs.workspace, absPath);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Unsafe symlink path.' };
    }
    return { ok: true, relPath: check.path, absPath };
  };

  const loadConfig = (dirs: ProjectDirs): ProjectImportConfig => {
    const saved = readJsonSafe<Partial<ProjectImportConfig>>(dirs.configFile);
    if (!saved) return { ...DEFAULT_PROJECT_IMPORT_CONFIG };
    return {
      defaultConflictStrategy: isValidStrategy(saved.defaultConflictStrategy)
        ? saved.defaultConflictStrategy
        : DEFAULT_PROJECT_IMPORT_CONFIG.defaultConflictStrategy,
      autoBackupBeforeWrite:
        typeof saved.autoBackupBeforeWrite === 'boolean'
          ? saved.autoBackupBeforeWrite
          : DEFAULT_PROJECT_IMPORT_CONFIG.autoBackupBeforeWrite,
      mergePackageJsonDeps:
        typeof saved.mergePackageJsonDeps === 'boolean'
          ? saved.mergePackageJsonDeps
          : DEFAULT_PROJECT_IMPORT_CONFIG.mergePackageJsonDeps,
      blockCoreImports:
        typeof saved.blockCoreImports === 'boolean'
          ? saved.blockCoreImports
          : DEFAULT_PROJECT_IMPORT_CONFIG.blockCoreImports,
      protectedPaths: Array.isArray(saved.protectedPaths)
        ? saved.protectedPaths
            .filter((p): p is string => typeof p === 'string' && p.trim().length > 0 && p.length <= 120)
            .slice(0, 64)
        : [...DEFAULT_PROJECT_IMPORT_CONFIG.protectedPaths],
      maxBackupRetention:
        typeof saved.maxBackupRetention === 'number' && Number.isFinite(saved.maxBackupRetention)
          ? Math.min(100, Math.max(1, Math.floor(saved.maxBackupRetention)))
          : DEFAULT_PROJECT_IMPORT_CONFIG.maxBackupRetention,
      maxFileBytes:
        typeof saved.maxFileBytes === 'number' && Number.isFinite(saved.maxFileBytes)
          ? Math.min(4 * 1024 * 1024, Math.max(64 * 1024, Math.floor(saved.maxFileBytes)))
          : DEFAULT_PROJECT_IMPORT_CONFIG.maxFileBytes,
      updatedAt:
        typeof saved.updatedAt === 'string' ? saved.updatedAt : DEFAULT_PROJECT_IMPORT_CONFIG.updatedAt,
    };
  };

  const loadOrigins = (dirs: ProjectDirs): Record<string, SourceOrigin> => {
    const saved = readJsonSafe<Record<string, SourceOrigin>>(dirs.originsFile);
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return saved;
  };

  const saveOrigins = (dirs: ProjectDirs, origins: Record<string, SourceOrigin>): void => {
    writeJsonAtomic(dirs.originsFile, origins);
  };

  const readWorkspaceMap = (dirs: ProjectDirs): {
    contentMap: Map<string, string>;
    bytesMap: Map<string, Buffer>;
    entries: ProjectSourceFileEntry[];
    totalBytes: number;
  } => {
    const contentMap = new Map<string, string>();
    const bytesMap = new Map<string, Buffer>();
    const entries: ProjectSourceFileEntry[] = [];
    let totalBytes = 0;
    if (!fs.existsSync(dirs.workspace)) {
      return { contentMap, bytesMap, entries, totalBytes };
    }
    const origins = loadOrigins(dirs);
    const walk = (dir: string) => {
      for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (dirent.isSymbolicLink()) continue;
        const full = path.join(dir, dirent.name);
        if (!full.startsWith(dirs.workspace + path.sep)) continue;
        if (dirent.isDirectory()) {
          if (dirent.name === '.git' || dirent.name === 'node_modules') continue;
          walk(full);
        } else if (dirent.isFile()) {
          const rel = path.relative(dirs.workspace, full).split(path.sep).join('/');
          const st = fs.statSync(full);
          const rawBuf = fs.readFileSync(full);
          const text = rawBuf.toString('utf8');
          totalBytes += st.size;
          bytesMap.set(rel, rawBuf);
          contentMap.set(rel, text);
          entries.push({
            path: rel,
            sizeBytes: st.size,
            sha256: sha256Hex(rawBuf),
            updatedAt: st.mtime.toISOString(),
            origin: origins[rel] ?? 'manual',
          });
        }
      }
    };
    walk(dirs.workspace);
    entries.sort((a, b) => a.path.localeCompare(b.path));
    return { contentMap, bytesMap, entries, totalBytes };
  };

  const loadHistory = (dirs: ProjectDirs): ProjectSourceHistoryEntry[] => {
    const saved = readJsonSafe<ProjectSourceHistoryEntry[]>(dirs.historyFile);
    return Array.isArray(saved) ? saved : [];
  };

  const appendHistory = (
    dirs: ProjectDirs,
    entry: Omit<ProjectSourceHistoryEntry, 'id' | 'timestamp'>
  ): ProjectSourceHistoryEntry => {
    const full: ProjectSourceHistoryEntry = {
      id: `srch-${crypto.randomBytes(6).toString('hex')}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    const next = [full, ...loadHistory(dirs)].slice(0, MAX_HISTORY_ENTRIES);
    writeJsonAtomic(dirs.historyFile, next);
    return full;
  };

  const listBackupsMeta = (dirs: ProjectDirs): ProjectSourceBackupMeta[] => {
    if (!fs.existsSync(dirs.backupsDir)) return [];
    const list: ProjectSourceBackupMeta[] = [];
    for (const name of fs.readdirSync(dirs.backupsDir)) {
      if (!name.endsWith('.json')) continue;
      const rec = readJsonSafe<ProjectSourceBackupRecord>(path.join(dirs.backupsDir, name));
      if (!rec || rec.projectId !== dirs.projectId) continue;
      list.push({
        id: rec.id,
        projectId: rec.projectId,
        label: rec.label,
        reason: rec.reason,
        actorId: rec.actorId,
        createdAt: rec.createdAt,
        fileCount: rec.fileCount,
        totalBytes: rec.totalBytes,
        sha256: rec.sha256,
      });
    }
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return list;
  };

  const pruneBackups = (dirs: ProjectDirs, retention: number): number => {
    const all = listBackupsMeta(dirs);
    if (all.length <= retention) return 0;
    const toRemove = all.slice(retention);
    let pruned = 0;
    for (const meta of toRemove) {
      const fp = path.join(dirs.backupsDir, `${meta.id}.json`);
      if (fs.existsSync(fp)) {
        fs.unlinkSync(fp);
        pruned += 1;
      }
    }
    return pruned;
  };

  const createBackupSnapshot = (
    dirs: ProjectDirs,
    actorId: string,
    label: string,
    reason: string
  ): ProjectSourceBackupMeta => {
    const { bytesMap, totalBytes } = readWorkspaceMap(dirs);
    const origins = loadOrigins(dirs);
    const files: ProjectSourceBackupRecord['files'] = {};
    const sortedPaths = Array.from(bytesMap.keys()).sort();
    for (const rel of sortedPaths) {
      const rawBuf = bytesMap.get(rel)!;
      const utf8Text = rawBuf.toString('utf8');
      const isLosslessUtf8 = Buffer.from(utf8Text, 'utf8').equals(rawBuf);
      files[rel] = isLosslessUtf8
        ? {
            content: utf8Text,
            origin: origins[rel] ?? 'manual',
            sha256: sha256Hex(rawBuf),
          }
        : {
            content: rawBuf.toString('base64'),
            encoding: 'base64',
            origin: origins[rel] ?? 'manual',
            sha256: sha256Hex(rawBuf),
          };
    }
    const digest = sha256Hex(JSON.stringify(files));
    const id = `srcbk-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const record: ProjectSourceBackupRecord = {
      id,
      projectId: dirs.projectId,
      label: label.trim().slice(0, 120) || 'Project source snapshot',
      reason: reason.trim().slice(0, 200) || 'manual',
      actorId,
      createdAt: new Date().toISOString(),
      fileCount: sortedPaths.length,
      totalBytes,
      sha256: digest,
      files,
    };
    writeJsonAtomic(path.join(dirs.backupsDir, `${id}.json`), record);
    const cfg = loadConfig(dirs);
    pruneBackups(dirs, cfg.maxBackupRetention);
    return {
      id: record.id,
      projectId: record.projectId,
      label: record.label,
      reason: record.reason,
      actorId: record.actorId,
      createdAt: record.createdAt,
      fileCount: record.fileCount,
      totalBytes: record.totalBytes,
      sha256: record.sha256,
    };
  };

  const listProjectBlueprints = (dirs: ProjectDirs): ProjectBlueprintRecord[] => {
    if (!fs.existsSync(dirs.blueprintsDir)) return [];
    const list: ProjectBlueprintRecord[] = [];
    for (const name of fs.readdirSync(dirs.blueprintsDir)) {
      if (!name.endsWith('.json')) continue;
      const rec = readJsonSafe<ProjectBlueprintRecord>(path.join(dirs.blueprintsDir, name));
      if (rec && typeof rec.id === 'string') list.push(rec);
    }
    list.sort((a, b) => b.importedAt.localeCompare(a.importedAt));
    return list;
  };

  const applyPlanToWorkspace = (
    dirs: ProjectDirs,
    actorId: string,
    incomingFiles: ProjectSourceFileInput[],
    origin: SourceOrigin,
    strategy: SourceConflictStrategy,
    optionsOverride?: { mergePackageJsonDeps?: boolean; autoBackup?: boolean; backupLabel?: string; blockCoreImports?: boolean }
  ): {
    ok: true;
    plan: IntegrationPlan;
    filesAdded: string[];
    filesUpdated: string[];
    filesMerged: string[];
    filesSkipped: string[];
    backupId?: string;
  } | { ok: false; status: number; error: string; plan?: IntegrationPlan } => {
    const cfg = loadConfig(dirs);
    const { contentMap, totalBytes } = readWorkspaceMap(dirs);
    const mergeDeps = optionsOverride?.mergePackageJsonDeps ?? cfg.mergePackageJsonDeps;
    const blockCore = optionsOverride?.blockCoreImports ?? cfg.blockCoreImports;
    const autoBackup = optionsOverride?.autoBackup ?? cfg.autoBackupBeforeWrite;

    const plan = computeIntegrationPlan(contentMap, incomingFiles, {
      strategy,
      mergePackageJsonDeps: mergeDeps,
      blockCoreImports: blockCore,
      protectedPaths: cfg.protectedPaths,
    });

    const fatalIssues = plan.issues.filter((i) => i.severity === 'error');
    if (fatalIssues.length > 0) {
      return {
        ok: false,
        status: plan.summary.blockedByConflict ? 409 : 400,
        error: fatalIssues[0]!.message,
        plan,
      };
    }

    const incomingLookup = new Map<string, string>();
    for (const file of incomingFiles) {
      const check = normalizeSafeRelativePath(file.path);
      if (check.ok) incomingLookup.set(check.path, file.content);
    }

    // Check total workspace quota
    let projectedFiles = contentMap.size;
    let projectedBytes = totalBytes;
    for (const entry of plan.entries) {
      if (entry.action === 'add') {
        projectedFiles += 1;
        projectedBytes += entry.incomingBytes;
      } else if (entry.action === 'update') {
        projectedBytes += entry.incomingBytes - (entry.existingBytes ?? 0);
      } else if (entry.action === 'merge-json' && entry.mergedContent !== undefined) {
        projectedBytes += Buffer.byteLength(entry.mergedContent, 'utf8') - (entry.existingBytes ?? 0);
      }
    }
    if (projectedFiles > MAX_TOTAL_WORKSPACE_FILES) {
      return {
        ok: false,
        status: 400,
        error: `Operation would exceed project file limit (${MAX_TOTAL_WORKSPACE_FILES}).`,
        plan,
      };
    }
    if (projectedBytes > MAX_TOTAL_WORKSPACE_BYTES) {
      return {
        ok: false,
        status: 400,
        error: `Operation would exceed project workspace size limit (${MAX_TOTAL_WORKSPACE_BYTES} bytes).`,
        plan,
      };
    }

    const willMutate = plan.entries.some(
      (e) => e.action === 'add' || e.action === 'update' || e.action === 'merge-json'
    );

    let backupId: string | undefined;
    if (willMutate && autoBackup && contentMap.size > 0) {
      const backup = createBackupSnapshot(
        dirs,
        actorId,
        optionsOverride?.backupLabel ?? `Pre-${origin} snapshot`,
        `auto-before-${origin}`
      );
      backupId = backup.id;
    }

    const origins = loadOrigins(dirs);
    const filesAdded: string[] = [];
    const filesUpdated: string[] = [];
    const filesMerged: string[] = [];
    const filesSkipped: string[] = [];

    for (const entry of plan.entries) {
      if (entry.action === 'conflict-skip' || entry.action === 'protected-skip') {
        filesSkipped.push(entry.path);
        continue;
      }
      if (entry.action === 'unchanged') continue;

      const resolved = resolveWorkspaceFile(dirs, entry.path);
      if (!resolved.ok) {
        return { ok: false, status: 400, error: resolved.error, plan };
      }

      const contentToWrite =
        entry.action === 'merge-json' && entry.mergedContent !== undefined
          ? entry.mergedContent
          : incomingLookup.get(entry.path);
      if (contentToWrite === undefined) continue;

      writeFileAtomic(resolved.absPath, contentToWrite);
      origins[resolved.relPath] = origin;

      if (entry.action === 'add') filesAdded.push(resolved.relPath);
      else if (entry.action === 'update') filesUpdated.push(resolved.relPath);
      else if (entry.action === 'merge-json') filesMerged.push(resolved.relPath);
    }

    saveOrigins(dirs, origins);

    return {
      ok: true,
      plan,
      filesAdded,
      filesUpdated,
      filesMerged,
      filesSkipped,
      backupId,
    };
  };

  /**
   * Ensures 401-before-404 authentication, valid projectId, existence, and RBAC permission.
   */
  const authorize = (
    req: Request,
    res: Response,
    permission: ProjectPermission
  ): { dirs: ProjectDirs; actorId: string } | null => {
    const actor = options.authService.resolveRequestActor(req);
    if (!actor) {
      res.status(401).json({
        code: 'AUTH_REQUIRED',
        error: 'Studio authentication required. Sign in to continue.',
      });
      return null;
    }
    const rawId = typeof req.params.projectId === 'string' ? req.params.projectId : '';
    const dirs = resolveProjectDirs(rawId);
    if (!dirs) {
      res.status(400).json({ code: 'INVALID_PROJECT_ID', error: 'Invalid project identifier.' });
      return null;
    }
    if (!options.projectExists(dirs.projectId)) {
      res.status(404).json({ code: 'PROJECT_NOT_FOUND', error: `Project "${dirs.projectId}" not found.` });
      return null;
    }
    const check = options.authorizeProjectPermission(req, res, dirs.projectId, permission);
    if (!check.ok) return null;
    return { dirs, actorId: check.actorId };
  };

  // --- OVERVIEW ---
  app.get('/api/studio/projects/:projectId/source/overview', (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:read');
    if (!ctx) return;
    const { entries, totalBytes } = readWorkspaceMap(ctx.dirs);
    const config = loadConfig(ctx.dirs);
    const blueprints = listProjectBlueprints(ctx.dirs);
    const backups = listBackupsMeta(ctx.dirs);
    const history = loadHistory(ctx.dirs);
    const pluginIds = new Set<string>();
    const themeIds = new Set<string>();
    for (const file of entries) {
      const pMatch = /^plugins\/([^/]+)\//.exec(file.path);
      if (pMatch?.[1]) pluginIds.add(pMatch[1]);
      const tMatch = /^themes\/([^/]+)\//.exec(file.path);
      if (tMatch?.[1]) themeIds.add(tMatch[1]);
    }
    res.json({
      ok: true,
      projectId: ctx.dirs.projectId,
      isolationScope: `projects/${ctx.dirs.projectId}/workspace`,
      stats: {
        fileCount: entries.length,
        totalBytes,
        pluginSourceCount: pluginIds.size,
        themeSourceCount: themeIds.size,
        blueprintCount: blueprints.length,
        backupCount: backups.length,
        historyCount: history.length,
      },
      pluginIds: Array.from(pluginIds).sort(),
      themeIds: Array.from(themeIds).sort(),
      config,
    });
  });

  // --- PROJECT IMPORT CONFIG ---
  app.get('/api/studio/projects/:projectId/source/config', (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:read');
    if (!ctx) return;
    res.json({ ok: true, projectId: ctx.dirs.projectId, config: loadConfig(ctx.dirs) });
  });

  app.put('/api/studio/projects/:projectId/source/config', jsonParser, (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:write');
    if (!ctx) return;
    const body = req.body as Partial<ProjectImportConfig> | undefined;
    if (!body || typeof body !== 'object' || Array.isArray(body) || hasUnsafeObjectKey(body)) {
      res.status(400).json({ error: 'Invalid import configuration payload.' });
      return;
    }
    const current = loadConfig(ctx.dirs);
    const next: ProjectImportConfig = {
      defaultConflictStrategy: isValidStrategy(body.defaultConflictStrategy)
        ? body.defaultConflictStrategy
        : current.defaultConflictStrategy,
      autoBackupBeforeWrite:
        typeof body.autoBackupBeforeWrite === 'boolean'
          ? body.autoBackupBeforeWrite
          : current.autoBackupBeforeWrite,
      mergePackageJsonDeps:
        typeof body.mergePackageJsonDeps === 'boolean'
          ? body.mergePackageJsonDeps
          : current.mergePackageJsonDeps,
      blockCoreImports:
        typeof body.blockCoreImports === 'boolean'
          ? body.blockCoreImports
          : current.blockCoreImports,
      protectedPaths: Array.isArray(body.protectedPaths)
        ? body.protectedPaths
            .filter((p): p is string => typeof p === 'string' && p.trim().length > 0 && p.length <= 120)
            .slice(0, 64)
        : current.protectedPaths,
      maxBackupRetention:
        typeof body.maxBackupRetention === 'number' && Number.isFinite(body.maxBackupRetention)
          ? Math.min(100, Math.max(1, Math.floor(body.maxBackupRetention)))
          : current.maxBackupRetention,
      maxFileBytes:
        typeof body.maxFileBytes === 'number' && Number.isFinite(body.maxFileBytes)
          ? Math.min(4 * 1024 * 1024, Math.max(64 * 1024, Math.floor(body.maxFileBytes)))
          : current.maxFileBytes,
      updatedAt: new Date().toISOString(),
    };
    writeJsonAtomic(ctx.dirs.configFile, next);
    appendHistory(ctx.dirs, {
      actorId: ctx.actorId,
      operation: 'config-update',
      summary: `Updated project import config (strategy: ${next.defaultConflictStrategy}, autoBackup: ${next.autoBackupBeforeWrite}).`,
      filesAdded: [],
      filesUpdated: [],
      filesMerged: [],
      filesSkipped: [],
      filesDeleted: [],
    });
    res.json({ ok: true, projectId: ctx.dirs.projectId, config: next });
  });

  // --- FILE EXPLORER & EDITOR ---
  app.get('/api/studio/projects/:projectId/source/files', (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:read');
    if (!ctx) return;
    const { entries, totalBytes } = readWorkspaceMap(ctx.dirs);
    res.json({ ok: true, projectId: ctx.dirs.projectId, files: entries, totalBytes });
  });

  app.get('/api/studio/projects/:projectId/source/file', (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:read');
    if (!ctx) return;
    const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
    const resolved = resolveWorkspaceFile(ctx.dirs, rawPath);
    if (!resolved.ok) {
      res.status(400).json({ error: resolved.error });
      return;
    }
    if (!fs.existsSync(resolved.absPath) || !fs.statSync(resolved.absPath).isFile()) {
      res.status(404).json({ error: `Source file "${resolved.relPath}" not found in project.` });
      return;
    }
    const rawBuf = fs.readFileSync(resolved.absPath);
    const utf8Text = rawBuf.toString('utf8');
    const isLosslessUtf8 = Buffer.from(utf8Text, 'utf8').equals(rawBuf);
    const st = fs.statSync(resolved.absPath);
    const origins = loadOrigins(ctx.dirs);
    res.json({
      ok: true,
      projectId: ctx.dirs.projectId,
      file: {
        path: resolved.relPath,
        content: isLosslessUtf8 ? utf8Text : rawBuf.toString('base64'),
        encoding: isLosslessUtf8 ? 'utf8' : 'base64',
        sizeBytes: st.size,
        sha256: sha256Hex(rawBuf),
        updatedAt: st.mtime.toISOString(),
        origin: origins[resolved.relPath] ?? 'manual',
      },
    });
  });

  app.put('/api/studio/projects/:projectId/source/file', jsonParser, (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:write');
    if (!ctx) return;
    const body = req.body as {
      path?: unknown;
      content?: unknown;
      expectedSha256?: unknown;
      origin?: unknown;
    } | undefined;
    if (!body || typeof body.path !== 'string' || typeof body.content !== 'string') {
      res.status(400).json({ error: 'Valid "path" and string "content" are required.' });
      return;
    }
    const cfg = loadConfig(ctx.dirs);
    if (Buffer.byteLength(body.content, 'utf8') > cfg.maxFileBytes) {
      res.status(400).json({ error: `File exceeds max file size (${cfg.maxFileBytes} bytes).` });
      return;
    }
    const resolved = resolveWorkspaceFile(ctx.dirs, body.path);
    if (!resolved.ok) {
      res.status(400).json({ error: resolved.error });
      return;
    }

    const exists = fs.existsSync(resolved.absPath);
    if (exists) {
      const existingRaw = fs.readFileSync(resolved.absPath);
      const isLosslessUtf8 = Buffer.from(existingRaw.toString('utf8'), 'utf8').equals(existingRaw);
      if (!isLosslessUtf8) {
        res.status(400).json({
          code: 'BINARY_FILE_READ_ONLY',
          error: 'Binary file cannot be overwritten as UTF-8 text. Use Reconstruction or Backups to replace or restore it.',
        });
        return;
      }
      if (typeof body.expectedSha256 === 'string' && body.expectedSha256.trim()) {
        const currentHash = sha256Hex(existingRaw);
        if (currentHash !== body.expectedSha256.trim()) {
          res.status(409).json({
            code: 'VERSION_CONFLICT',
            error: 'File was modified since you opened it. Reload before saving.',
            currentSha256: currentHash,
          });
          return;
        }
      }
    }

    const { bytesMap, totalBytes } = readWorkspaceMap(ctx.dirs);
    const oldBytes = exists ? (bytesMap.get(resolved.relPath)?.byteLength ?? 0) : 0;
    const newBytes = Buffer.byteLength(body.content, 'utf8');
    if (!exists && bytesMap.size + 1 > MAX_TOTAL_WORKSPACE_FILES) {
      res.status(400).json({ error: `Project file limit (${MAX_TOTAL_WORKSPACE_FILES}) reached.` });
      return;
    }
    if (totalBytes - oldBytes + newBytes > MAX_TOTAL_WORKSPACE_BYTES) {
      res.status(400).json({ error: `Project workspace size limit (${MAX_TOTAL_WORKSPACE_BYTES} bytes) reached.` });
      return;
    }

    writeFileAtomic(resolved.absPath, body.content);
    const origins = loadOrigins(ctx.dirs);
    const chosenOrigin: SourceOrigin = body.origin === 'writer' ? 'writer' : 'manual';
    origins[resolved.relPath] = chosenOrigin;
    saveOrigins(ctx.dirs, origins);

    const sha256 = sha256Hex(body.content);
    appendHistory(ctx.dirs, {
      actorId: ctx.actorId,
      operation: exists ? 'file-write' : 'source-writer',
      summary: `${exists ? 'Updated' : 'Created'} ${resolved.relPath}.`,
      filesAdded: exists ? [] : [resolved.relPath],
      filesUpdated: exists ? [resolved.relPath] : [],
      filesMerged: [],
      filesSkipped: [],
      filesDeleted: [],
    });

    res.json({
      ok: true,
      projectId: ctx.dirs.projectId,
      file: {
        path: resolved.relPath,
        sizeBytes: newBytes,
        sha256,
        updatedAt: new Date().toISOString(),
        origin: chosenOrigin,
      },
    });
  });

  app.post('/api/studio/projects/:projectId/source/file/rename', jsonParser, (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:write');
    if (!ctx) return;
    const body = req.body as { fromPath?: unknown; toPath?: unknown } | undefined;
    if (typeof body?.fromPath !== 'string' || typeof body?.toPath !== 'string') {
      res.status(400).json({ error: 'Both "fromPath" and "toPath" are required.' });
      return;
    }
    const fromRes = resolveWorkspaceFile(ctx.dirs, body.fromPath);
    const toRes = resolveWorkspaceFile(ctx.dirs, body.toPath);
    if (!fromRes.ok) {
      res.status(400).json({ error: fromRes.error });
      return;
    }
    if (!toRes.ok) {
      res.status(400).json({ error: toRes.error });
      return;
    }
    if (!fs.existsSync(fromRes.absPath)) {
      res.status(404).json({ error: `Source file "${fromRes.relPath}" does not exist.` });
      return;
    }
    if (fs.existsSync(toRes.absPath)) {
      res.status(409).json({ error: `Destination "${toRes.relPath}" already exists.` });
      return;
    }
    fs.mkdirSync(path.dirname(toRes.absPath), { recursive: true, mode: 0o700 });
    fs.renameSync(fromRes.absPath, toRes.absPath);
    const origins = loadOrigins(ctx.dirs);
    origins[toRes.relPath] = origins[fromRes.relPath] ?? 'manual';
    delete origins[fromRes.relPath];
    saveOrigins(ctx.dirs, origins);
    appendHistory(ctx.dirs, {
      actorId: ctx.actorId,
      operation: 'file-rename',
      summary: `Moved ${fromRes.relPath} → ${toRes.relPath}.`,
      filesAdded: [toRes.relPath],
      filesUpdated: [],
      filesMerged: [],
      filesSkipped: [],
      filesDeleted: [fromRes.relPath],
    });
    res.json({ ok: true, projectId: ctx.dirs.projectId, fromPath: fromRes.relPath, toPath: toRes.relPath });
  });

  app.delete('/api/studio/projects/:projectId/source/file', (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:write');
    if (!ctx) return;
    const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
    const resolved = resolveWorkspaceFile(ctx.dirs, rawPath);
    if (!resolved.ok) {
      res.status(400).json({ error: resolved.error });
      return;
    }
    if (!fs.existsSync(resolved.absPath) || !fs.statSync(resolved.absPath).isFile()) {
      res.status(404).json({ error: `Source file "${resolved.relPath}" not found.` });
      return;
    }
    const cfg = loadConfig(ctx.dirs);
    const backup = cfg.autoBackupBeforeWrite
      ? createBackupSnapshot(ctx.dirs, ctx.actorId, `Before delete ${resolved.relPath}`, 'auto-before-delete')
      : undefined;
    fs.unlinkSync(resolved.absPath);
    const origins = loadOrigins(ctx.dirs);
    delete origins[resolved.relPath];
    saveOrigins(ctx.dirs, origins);
    appendHistory(ctx.dirs, {
      actorId: ctx.actorId,
      operation: 'file-delete',
      summary: `Deleted ${resolved.relPath}.`,
      filesAdded: [],
      filesUpdated: [],
      filesMerged: [],
      filesSkipped: [],
      filesDeleted: [resolved.relPath],
      backupId: backup?.id,
    });
    res.json({ ok: true, projectId: ctx.dirs.projectId, deleted: resolved.relPath, backupId: backup?.id });
  });

  // --- DRY-RUN INTEGRATION PLAN ---
  app.post('/api/studio/projects/:projectId/source/plan', jsonParser, (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:read');
    if (!ctx) return;
    const body = req.body as {
      files?: unknown;
      tarballBase64?: unknown;
      strategy?: unknown;
      mergePackageJsonDeps?: unknown;
    } | undefined;
    const cfg = loadConfig(ctx.dirs);
    let files: ProjectSourceFileInput[] = [];
    if (typeof body?.tarballBase64 === 'string' && body.tarballBase64.trim()) {
      const ext = extractTarballFiles(body.tarballBase64, cfg.maxFileBytes);
      if (!ext.ok) {
        res.status(400).json({ error: ext.error });
        return;
      }
      files = ext.files;
    } else {
      const dec = decodeIncomingFiles(body?.files, cfg.maxFileBytes);
      if (!dec.ok) {
        res.status(400).json({ error: dec.error });
        return;
      }
      files = dec.files;
    }
    const { contentMap } = readWorkspaceMap(ctx.dirs);
    const plan = computeIntegrationPlan(contentMap, files, {
      strategy: isValidStrategy(body?.strategy) ? body.strategy : cfg.defaultConflictStrategy,
      mergePackageJsonDeps:
        typeof body?.mergePackageJsonDeps === 'boolean'
          ? body.mergePackageJsonDeps
          : cfg.mergePackageJsonDeps,
      blockCoreImports: cfg.blockCoreImports,
      protectedPaths: cfg.protectedPaths,
    });
    res.json({ ok: true, projectId: ctx.dirs.projectId, plan });
  });

  // --- SOURCE CODE WRITER (MULTI-FILE) ---
  app.post('/api/studio/projects/:projectId/source/write', jsonParser, (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:write');
    if (!ctx) return;
    const body = req.body as {
      files?: unknown;
      strategy?: unknown;
      summary?: unknown;
    } | undefined;
    const cfg = loadConfig(ctx.dirs);
    const dec = decodeIncomingFiles(body?.files, cfg.maxFileBytes);
    if (!dec.ok) {
      res.status(400).json({ error: dec.error });
      return;
    }
    if (dec.files.length === 0) {
      res.status(400).json({ error: 'Provide at least one file to write.' });
      return;
    }
    const strategy = isValidStrategy(body?.strategy) ? body.strategy : cfg.defaultConflictStrategy;
    const applied = applyPlanToWorkspace(ctx.dirs, ctx.actorId, dec.files, 'writer', strategy, {
      backupLabel: 'Pre-source-writer snapshot',
    });
    if (!applied.ok) {
      res.status(applied.status).json({ error: applied.error, plan: applied.plan });
      return;
    }
    const summaryText =
      typeof body?.summary === 'string' && body.summary.trim()
        ? body.summary.trim().slice(0, 180)
        : `Source writer processed ${dec.files.length} file(s).`;
    const historyEntry = appendHistory(ctx.dirs, {
      actorId: ctx.actorId,
      operation: 'source-writer',
      summary: summaryText,
      filesAdded: applied.filesAdded,
      filesUpdated: applied.filesUpdated,
      filesMerged: applied.filesMerged,
      filesSkipped: applied.filesSkipped,
      filesDeleted: [],
      backupId: applied.backupId,
    });
    res.json({
      projectId: ctx.dirs.projectId,
      ...applied,
      historyEntry,
    });
  });

  // --- PROJECT-ONLY JSON BLUEPRINTS ---
  app.get('/api/studio/projects/:projectId/source/blueprints', (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:read');
    if (!ctx) return;
    res.json({
      ok: true,
      projectId: ctx.dirs.projectId,
      blueprints: listProjectBlueprints(ctx.dirs),
    });
  });

  app.post('/api/studio/projects/:projectId/source/blueprints/import', jsonParser, (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:write');
    if (!ctx) return;
    const body = req.body as {
      blueprintJson?: unknown;
      blueprint?: unknown;
      strategy?: unknown;
      writeStarterFiles?: unknown;
    } | undefined;
    const rawInput =
      typeof body?.blueprintJson === 'string'
        ? body.blueprintJson
        : body?.blueprint && typeof body.blueprint === 'object' && !Array.isArray(body.blueprint)
          ? (body.blueprint as Record<string, unknown>)
          : null;
    if (!rawInput) {
      res.status(400).json({ error: 'Provide either "blueprintJson" string or "blueprint" object.' });
      return;
    }
    const validated = validateBlueprintJson(rawInput);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error, issues: validated.issues });
      return;
    }
    const bp = validated.blueprint;
    if (!SAFE_BLUEPRINT_ID_RE.test(bp.id)) {
      res.status(400).json({ error: `Blueprint id "${bp.id}" is invalid.` });
      return;
    }

    const record: ProjectBlueprintRecord = {
      id: bp.id,
      name: bp.name,
      version: bp.version,
      category: bp.category,
      description: bp.description,
      recommendedThemeId: bp.recommendedThemeId,
      requiredPluginIds: bp.requiredPluginIds,
      optionalPluginIds: bp.optionalPluginIds,
      defaultIsolation: bp.defaultIsolation,
      defaultPages: bp.defaultPages,
      defaultMenus: bp.defaultMenus,
      tags: bp.tags,
      dependencies: bp.dependencies,
      sourceFileCount: bp.sourceFiles.length,
      importedBy: ctx.actorId,
      importedAt: new Date().toISOString(),
      raw: bp.raw,
    };
    writeJsonAtomic(path.join(ctx.dirs.blueprintsDir, `${bp.id}.json`), record);

    const cfg = loadConfig(ctx.dirs);
    const shouldWrite = body?.writeStarterFiles !== false;
    const filesToWrite: ProjectSourceFileInput[] = [];
    if (shouldWrite) {
      filesToWrite.push({
        path: 'valdevra.blueprint.json',
        content: `${JSON.stringify(bp.raw, null, 2)}\n`,
      });
      if (Object.keys(bp.dependencies).length > 0) {
        filesToWrite.push({
          path: 'package.json',
          content: `${JSON.stringify(
            { name: ctx.dirs.projectId, private: true, version: '0.1.0', dependencies: bp.dependencies },
            null,
            2
          )}\n`,
        });
      }
      filesToWrite.push(...bp.sourceFiles);
    }

    let applyResult = null;
    if (filesToWrite.length > 0) {
      const strategy = isValidStrategy(body?.strategy) ? body.strategy : cfg.defaultConflictStrategy;
      const applied = applyPlanToWorkspace(ctx.dirs, ctx.actorId, filesToWrite, 'blueprint', strategy, {
        backupLabel: `Pre-blueprint (${bp.name})`,
      });
      if (!applied.ok) {
        res.status(applied.status).json({ error: applied.error, plan: applied.plan });
        return;
      }
      applyResult = applied;
    }

    const historyEntry = appendHistory(ctx.dirs, {
      actorId: ctx.actorId,
      operation: 'blueprint-import',
      summary: `Imported project blueprint "${bp.name}" (${bp.id} v${bp.version}) into project workspace.`,
      filesAdded: applyResult?.filesAdded ?? [],
      filesUpdated: applyResult?.filesUpdated ?? [],
      filesMerged: applyResult?.filesMerged ?? [],
      filesSkipped: applyResult?.filesSkipped ?? [],
      filesDeleted: [],
      backupId: applyResult?.backupId,
    });

    res.status(201).json({
      ok: true,
      projectId: ctx.dirs.projectId,
      blueprint: record,
      warnings: validated.warnings,
      applied: applyResult,
      historyEntry,
    });
  });

  // --- PLUGIN & THEME SOURCE IMPORTERS ---
  const handleExtensionImport = (kind: 'plugin' | 'theme', req: Request, res: Response) => {
    const permission: ProjectPermission =
      kind === 'plugin' ? 'projects:plugins:manage' : 'projects:themes:manage';
    const ctx = authorize(req, res, permission);
    if (!ctx) return;

    const body = req.body as {
      manifest?: unknown;
      files?: unknown;
      tarballBase64?: unknown;
      strategy?: unknown;
    } | undefined;
    const cfg = loadConfig(ctx.dirs);

    let manifestObj: Record<string, unknown> = {};
    let incomingFiles: ProjectSourceFileInput[] = [];
    let tarLifecycleScripts: string[] = [];

    if (typeof body?.tarballBase64 === 'string' && body.tarballBase64.trim()) {
      const ext = extractTarballFiles(body.tarballBase64, cfg.maxFileBytes);
      if (!ext.ok) {
        res.status(400).json({ error: ext.error });
        return;
      }
      manifestObj = ext.manifest;
      incomingFiles = ext.files;
      tarLifecycleScripts = ext.lifecycleScripts;
    } else {
      if (body?.manifest && typeof body.manifest === 'object' && !Array.isArray(body.manifest)) {
        manifestObj = body.manifest as Record<string, unknown>;
      }
      const dec = decodeIncomingFiles(body?.files, cfg.maxFileBytes);
      if (!dec.ok) {
        res.status(400).json({ error: dec.error });
        return;
      }
      incomingFiles = dec.files;
      // Allow manifest discovery from plugin.json / theme.json / package.json if not passed explicitly
      if (Object.keys(manifestObj).length === 0) {
        const mfName = kind === 'plugin' ? 'plugin.json' : 'theme.json';
        const candidate =
          incomingFiles.find((f) => f.path === mfName) ??
          incomingFiles.find((f) => f.path === 'package.json');
        if (candidate) {
          const parsed = safeParseJsonObject(candidate.content);
          if (parsed.ok) manifestObj = parsed.data;
        }
      }
    }

    const validated = validateExtensionSourceBundle(kind, manifestObj, incomingFiles, {
      blockCoreImports: cfg.blockCoreImports,
    });
    if (!validated.ok) {
      res.status(400).json({ error: validated.error, issues: validated.issues });
      return;
    }

    const targetPrefix = kind === 'plugin' ? `plugins/${validated.id}` : `themes/${validated.id}`;
    const scopedFiles: ProjectSourceFileInput[] = validated.files.map((f) => ({
      path: `${targetPrefix}/${f.path}`,
      content: f.content,
    }));

    // Ensure manifest file exists inside the target folder
    const mfPath = `${targetPrefix}/${kind}.json`;
    if (!scopedFiles.some((f) => f.path === mfPath)) {
      scopedFiles.unshift({
        path: mfPath,
        content: `${JSON.stringify({ id: validated.id, name: validated.name, version: validated.version, ...manifestObj }, null, 2)}\n`,
      });
    }

    // Safely register declared dependencies into project package.json without deleting existing ones
    if (Object.keys(validated.dependencies).length > 0 && cfg.mergePackageJsonDeps) {
      const existingPkgPath = path.join(ctx.dirs.workspace, 'package.json');
      const incomingPkgJson = JSON.stringify({
        name: ctx.dirs.projectId,
        private: true,
        version: '0.1.0',
        dependencies: validated.dependencies,
      });
      if (fs.existsSync(existingPkgPath)) {
        const existingRaw = fs.readFileSync(existingPkgPath, 'utf8');
        const merged = mergePackageJsonContent(existingRaw, incomingPkgJson);
        if (merged.ok) {
          scopedFiles.push({ path: 'package.json', content: incomingPkgJson });
        }
      } else {
        scopedFiles.push({ path: 'package.json', content: `${JSON.stringify(JSON.parse(incomingPkgJson), null, 2)}\n` });
      }
    }

    const strategy = isValidStrategy(body?.strategy) ? body.strategy : cfg.defaultConflictStrategy;
    const applied = applyPlanToWorkspace(ctx.dirs, ctx.actorId, scopedFiles, kind, strategy, {
      backupLabel: `Pre-${kind} import (${validated.id} v${validated.version})`,
    });
    if (!applied.ok) {
      res.status(applied.status).json({ error: applied.error, plan: applied.plan });
      return;
    }

    const historyEntry = appendHistory(ctx.dirs, {
      actorId: ctx.actorId,
      operation: kind === 'plugin' ? 'plugin-import' : 'theme-import',
      summary: `Imported ${kind} "${validated.name}" (${validated.id} v${validated.version}) into ${targetPrefix}/.`,
      filesAdded: applied.filesAdded,
      filesUpdated: applied.filesUpdated,
      filesMerged: applied.filesMerged,
      filesSkipped: applied.filesSkipped,
      filesDeleted: [],
      backupId: applied.backupId,
    });

    res.status(201).json({
      ok: true,
      projectId: ctx.dirs.projectId,
      kind,
      id: validated.id,
      name: validated.name,
      version: validated.version,
      targetDir: targetPrefix,
      lifecycleScriptsDetected: Array.from(new Set([...validated.lifecycleScripts, ...tarLifecycleScripts])),
      lifecycleScriptsExecuted: false,
      warnings: validated.warnings,
      applied,
      historyEntry,
    });
  };

  app.post('/api/studio/projects/:projectId/source/plugins/import', jsonParser, (req: Request, res: Response) => {
    handleExtensionImport('plugin', req, res);
  });

  app.post('/api/studio/projects/:projectId/source/themes/import', jsonParser, (req: Request, res: Response) => {
    handleExtensionImport('theme', req, res);
  });

  // --- COMPLETE PROJECT SOURCE IMPORTER & INTEGRATION ---
  app.post('/api/studio/projects/:projectId/source/bundle/import', jsonParser, (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:write');
    if (!ctx) return;
    const body = req.body as {
      files?: unknown;
      tarballBase64?: unknown;
      strategy?: unknown;
      mergePackageJsonDeps?: unknown;
      label?: unknown;
    } | undefined;
    const cfg = loadConfig(ctx.dirs);
    let files: ProjectSourceFileInput[] = [];
    let lifecycleScriptsDetected: string[] = [];

    if (typeof body?.tarballBase64 === 'string' && body.tarballBase64.trim()) {
      const ext = extractTarballFiles(body.tarballBase64, cfg.maxFileBytes);
      if (!ext.ok) {
        res.status(400).json({ error: ext.error });
        return;
      }
      files = ext.files;
      lifecycleScriptsDetected = ext.lifecycleScripts;
    } else {
      const dec = decodeIncomingFiles(body?.files, cfg.maxFileBytes);
      if (!dec.ok) {
        res.status(400).json({ error: dec.error });
        return;
      }
      files = dec.files;
    }

    if (files.length === 0) {
      res.status(400).json({ error: 'Source bundle contains no files to import.' });
      return;
    }

    const strategy = isValidStrategy(body?.strategy) ? body.strategy : cfg.defaultConflictStrategy;
    const applied = applyPlanToWorkspace(ctx.dirs, ctx.actorId, files, 'bundle', strategy, {
      mergePackageJsonDeps:
        typeof body?.mergePackageJsonDeps === 'boolean'
          ? body.mergePackageJsonDeps
          : cfg.mergePackageJsonDeps,
      backupLabel:
        typeof body?.label === 'string' && body.label.trim()
          ? `Pre-import: ${body.label.trim().slice(0, 80)}`
          : 'Pre-bundle integration snapshot',
    });
    if (!applied.ok) {
      res.status(applied.status).json({ error: applied.error, plan: applied.plan });
      return;
    }

    const historyEntry = appendHistory(ctx.dirs, {
      actorId: ctx.actorId,
      operation: 'bundle-import',
      summary: `Integrated source bundle (${applied.filesAdded.length} added, ${applied.filesUpdated.length} updated, ${applied.filesMerged.length} merged, ${applied.filesSkipped.length} preserved/skipped).`,
      filesAdded: applied.filesAdded,
      filesUpdated: applied.filesUpdated,
      filesMerged: applied.filesMerged,
      filesSkipped: applied.filesSkipped,
      filesDeleted: [],
      backupId: applied.backupId,
    });

    res.status(201).json({
      projectId: ctx.dirs.projectId,
      lifecycleScriptsDetected,
      lifecycleScriptsExecuted: false,
      ...applied,
      historyEntry,
    });
  });

  // --- SOURCE BACKUPS & ROLLBACK ---
  app.get('/api/studio/projects/:projectId/source/backups', (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:read');
    if (!ctx) return;
    res.json({
      ok: true,
      projectId: ctx.dirs.projectId,
      backups: listBackupsMeta(ctx.dirs),
      retentionLimit: loadConfig(ctx.dirs).maxBackupRetention,
    });
  });

  app.post('/api/studio/projects/:projectId/source/backups', jsonParser, (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:backups:manage');
    if (!ctx) return;
    const body = req.body as { label?: unknown } | undefined;
    const label =
      typeof body?.label === 'string' && body.label.trim()
        ? body.label.trim()
        : `Manual source backup (${new Date().toLocaleDateString()})`;
    const backup = createBackupSnapshot(ctx.dirs, ctx.actorId, label, 'manual');
    appendHistory(ctx.dirs, {
      actorId: ctx.actorId,
      operation: 'backup-create',
      summary: `Created source backup "${backup.label}" (${backup.fileCount} files, SHA-256 ${backup.sha256.slice(0, 12)}).`,
      filesAdded: [],
      filesUpdated: [],
      filesMerged: [],
      filesSkipped: [],
      filesDeleted: [],
      backupId: backup.id,
    });
    res.status(201).json({ ok: true, projectId: ctx.dirs.projectId, backup });
  });

  app.get('/api/studio/projects/:projectId/source/backups/:backupId/download', (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:backups:manage');
    if (!ctx) return;
    const backupId = typeof req.params.backupId === 'string' ? req.params.backupId.trim() : '';
    if (!SAFE_BACKUP_ID_RE.test(backupId)) {
      res.status(400).json({ error: 'Invalid backup identifier.' });
      return;
    }
    const backupPath = path.join(ctx.dirs.backupsDir, `${backupId}.json`);
    const rec = readJsonSafe<ProjectSourceBackupRecord>(backupPath);
    if (!rec || rec.projectId !== ctx.dirs.projectId) {
      res.status(404).json({ error: `Backup "${backupId}" not found for this project.` });
      return;
    }
    const tarFiles: Record<string, string | Buffer> = {};
    for (const [rel, entry] of Object.entries(rec.files)) {
      tarFiles[rel] = entry.encoding === 'base64' ? Buffer.from(entry.content, 'base64') : entry.content;
    }
    if (!tarFiles['package.json']) {
      tarFiles['package.json'] = JSON.stringify(
        { name: ctx.dirs.projectId, private: true, version: '0.1.0' },
        null,
        2
      );
    }
    const tgz = buildNpmTarball(tarFiles);
    res
      .status(200)
      .setHeader('Content-Type', 'application/gzip')
      .setHeader('X-Content-Type-Options', 'nosniff')
      .setHeader('Content-Disposition', `attachment; filename="${ctx.dirs.projectId}-${backupId}.tgz"`)
      .send(tgz);
  });

  app.post('/api/studio/projects/:projectId/source/backups/:backupId/rollback', (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:backups:manage');
    if (!ctx) return;
    const backupId = typeof req.params.backupId === 'string' ? req.params.backupId.trim() : '';
    if (!SAFE_BACKUP_ID_RE.test(backupId)) {
      res.status(400).json({ error: 'Invalid backup identifier.' });
      return;
    }
    const backupPath = path.join(ctx.dirs.backupsDir, `${backupId}.json`);
    const rec = readJsonSafe<ProjectSourceBackupRecord>(backupPath);
    if (!rec || rec.projectId !== ctx.dirs.projectId) {
      res.status(404).json({ error: `Backup "${backupId}" not found for this project.` });
      return;
    }
    const expectedHash = sha256Hex(JSON.stringify(rec.files));
    if (expectedHash !== rec.sha256) {
      res.status(409).json({
        code: 'CHECKSUM_MISMATCH',
        error: 'Backup integrity check failed; rollback aborted.',
      });
      return;
    }

    // Safety pre-rollback snapshot so even a rollback is reversible
    const safetyBackup = createBackupSnapshot(
      ctx.dirs,
      ctx.actorId,
      `Safety snapshot before rollback to ${backupId}`,
      'auto-before-rollback'
    );

    const { bytesMap } = readWorkspaceMap(ctx.dirs);
    const filesDeleted: string[] = [];
    const filesAdded: string[] = [];
    const filesUpdated: string[] = [];
    const nextOrigins: Record<string, SourceOrigin> = {};

    // Remove files that were not present in snapshot
    for (const rel of bytesMap.keys()) {
      if (!Object.prototype.hasOwnProperty.call(rec.files, rel)) {
        const resolved = resolveWorkspaceFile(ctx.dirs, rel);
        if (resolved.ok && fs.existsSync(resolved.absPath)) {
          fs.unlinkSync(resolved.absPath);
          filesDeleted.push(rel);
        }
      }
    }

    // Restore files from snapshot (lossless Buffer decode for binary/non-UTF-8 assets)
    for (const [rel, entry] of Object.entries(rec.files)) {
      const resolved = resolveWorkspaceFile(ctx.dirs, rel);
      if (!resolved.ok) continue;
      const existingBytes = bytesMap.get(rel);
      const restoreBytes =
        entry.encoding === 'base64'
          ? Buffer.from(entry.content, 'base64')
          : Buffer.from(entry.content, 'utf8');
      const existed = Boolean(existingBytes);
      const changed = !existingBytes || !existingBytes.equals(restoreBytes);
      writeFileAtomic(resolved.absPath, restoreBytes);
      nextOrigins[rel] = entry.origin ?? 'rollback';
      if (!existed) filesAdded.push(rel);
      else if (changed) filesUpdated.push(rel);
    }

    saveOrigins(ctx.dirs, nextOrigins);
    const historyEntry = appendHistory(ctx.dirs, {
      actorId: ctx.actorId,
      operation: 'backup-rollback',
      summary: `Rolled back workspace to "${rec.label}" (${backupId}).`,
      filesAdded,
      filesUpdated,
      filesMerged: [],
      filesSkipped: [],
      filesDeleted,
      backupId: safetyBackup.id,
    });

    res.json({
      ok: true,
      projectId: ctx.dirs.projectId,
      restoredBackupId: backupId,
      safetyBackupId: safetyBackup.id,
      filesAdded,
      filesUpdated,
      filesDeleted,
      historyEntry,
    });
  });

  app.delete('/api/studio/projects/:projectId/source/backups/:backupId', (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:backups:manage');
    if (!ctx) return;
    const backupId = typeof req.params.backupId === 'string' ? req.params.backupId.trim() : '';
    if (!SAFE_BACKUP_ID_RE.test(backupId)) {
      res.status(400).json({ error: 'Invalid backup identifier.' });
      return;
    }
    const backupPath = path.join(ctx.dirs.backupsDir, `${backupId}.json`);
    const rec = readJsonSafe<ProjectSourceBackupRecord>(backupPath);
    if (!rec || rec.projectId !== ctx.dirs.projectId) {
      res.status(404).json({ error: `Backup "${backupId}" not found for this project.` });
      return;
    }
    fs.unlinkSync(backupPath);
    appendHistory(ctx.dirs, {
      actorId: ctx.actorId,
      operation: 'backup-delete',
      summary: `Deleted source backup "${rec.label}" (${backupId}).`,
      filesAdded: [],
      filesUpdated: [],
      filesMerged: [],
      filesSkipped: [],
      filesDeleted: [],
    });
    res.json({ ok: true, projectId: ctx.dirs.projectId, deleted: backupId });
  });

  // --- CHANGE HISTORY ---
  app.get('/api/studio/projects/:projectId/source/history', (req: Request, res: Response) => {
    const ctx = authorize(req, res, 'projects:read');
    if (!ctx) return;
    res.json({
      ok: true,
      projectId: ctx.dirs.projectId,
      history: loadHistory(ctx.dirs),
    });
  });

  const purgeProjectData = (projectId: string): boolean => {
    const dirs = resolveProjectDirs(projectId);
    if (!dirs) return false;
    if (!fs.existsSync(dirs.root)) return false;
    fs.rmSync(dirs.root, { recursive: true, force: true });
    options.logger?.info('Purged isolated project source directory', { projectId: dirs.projectId });
    return true;
  };

  const reconstructionRoutes = mountProjectReconstructionRoutes(app, {
    authorize,
    isSuperAdmin: (req) => options.authService.resolveRequestActor(req)?.isSuperAdmin === true,
    studioDataRoot: dataRoot,
    resolveWorkspaceFile: (dirs: ProjectReconstructionContextDirs, relPath: string) =>
      resolveWorkspaceFile(dirs as ProjectDirs, relPath),
    assertNoSymlinkInside,
    writeFileAtomic,
    writeJsonAtomic,
    readJsonSafe,
    createSafetyBackup: (
      dirs: ProjectReconstructionContextDirs,
      actorId: string,
      label: string,
      reason: string
    ) => createBackupSnapshot(dirs as ProjectDirs, actorId, label, reason),
    loadOrigins: (dirs: ProjectReconstructionContextDirs) => loadOrigins(dirs as ProjectDirs),
    saveOrigins: (dirs: ProjectReconstructionContextDirs, origins: Record<string, SourceOrigin>) =>
      saveOrigins(dirs as ProjectDirs, origins),
    appendHistory: (dirs: ProjectReconstructionContextDirs, actorId: string, entry) => {
      appendHistory(dirs as ProjectDirs, { actorId, ...entry });
    },
  });

  const storageBridge: ProjectSourceStorageBridge = {
    dataRoot,
    projectsRoot,
    resolveProjectDirs: (rawProjectId: string) => {
      const dirs = resolveProjectDirs(rawProjectId);
      if (!dirs) return null;
      const metaDir = path.join(dirs.root, 'meta');
      return {
        projectId: dirs.projectId,
        root: dirs.root,
        workspace: dirs.workspace,
        metaDir,
        installedResourcesFile: path.join(metaDir, 'installed-resources.json'),
      };
    },
    resolveWorkspaceFile: (rawProjectId: string, rawRelPath: string) => {
      const dirs = resolveProjectDirs(rawProjectId);
      if (!dirs) return { ok: false, error: 'Invalid project ID.' };
      return resolveWorkspaceFile(dirs, rawRelPath);
    },
    assertNoSymlinkInside,
    writeFileAtomic,
    writeJsonAtomic,
    readJsonSafe,
    createSafetyBackup: (rawProjectId, actorId, label, reason) => {
      const dirs = resolveProjectDirs(rawProjectId);
      if (!dirs) return null;
      return createBackupSnapshot(dirs, actorId, label, reason);
    },
    loadOrigins: (rawProjectId) => {
      const dirs = resolveProjectDirs(rawProjectId);
      return dirs ? loadOrigins(dirs) : {};
    },
    saveOrigins: (rawProjectId, origins) => {
      const dirs = resolveProjectDirs(rawProjectId);
      if (dirs) saveOrigins(dirs, origins);
    },
    appendHistory: (rawProjectId, actorId, entry) => {
      const dirs = resolveProjectDirs(rawProjectId);
      if (dirs) appendHistory(dirs, { actorId, ...entry });
    },
  };

  return {
    routes: [
      'GET /api/studio/projects/:projectId/source/overview',
      'GET /api/studio/projects/:projectId/source/config',
      'PUT /api/studio/projects/:projectId/source/config',
      'GET /api/studio/projects/:projectId/source/files',
      'GET /api/studio/projects/:projectId/source/file',
      'PUT /api/studio/projects/:projectId/source/file',
      'POST /api/studio/projects/:projectId/source/file/rename',
      'DELETE /api/studio/projects/:projectId/source/file',
      'POST /api/studio/projects/:projectId/source/plan',
      'POST /api/studio/projects/:projectId/source/write',
      'GET /api/studio/projects/:projectId/source/blueprints',
      'POST /api/studio/projects/:projectId/source/blueprints/import',
      'POST /api/studio/projects/:projectId/source/plugins/import',
      'POST /api/studio/projects/:projectId/source/themes/import',
      'POST /api/studio/projects/:projectId/source/bundle/import',
      'GET /api/studio/projects/:projectId/source/backups',
      'POST /api/studio/projects/:projectId/source/backups',
      'GET /api/studio/projects/:projectId/source/backups/:backupId/download',
      'POST /api/studio/projects/:projectId/source/backups/:backupId/rollback',
      'DELETE /api/studio/projects/:projectId/source/backups/:backupId',
      'GET /api/studio/projects/:projectId/source/history',
      ...reconstructionRoutes,
    ],
    purgeProjectData,
    storageBridge,
  };
}
