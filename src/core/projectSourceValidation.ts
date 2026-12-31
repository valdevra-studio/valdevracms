/**
 * Pure, zero-dependency validation, merging, and planning helpers for
 * project-only source code authoring and import.
 *
 * All operations are strictly scoped to an individual project's isolated
 * workspace directory. No global source repository or global blueprint
 * mutation happens here.
 */

export const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export type SourceConflictStrategy =
  | 'preserve-existing'
  | 'overwrite-changed'
  | 'fail-on-conflict';

export type SourceOrigin =
  | 'manual'
  | 'writer'
  | 'blueprint'
  | 'plugin'
  | 'theme'
  | 'bundle'
  | 'rollback';

export interface ProjectSourceFileInput {
  path: string;
  content: string;
  encoding?: 'utf8' | 'base64';
}

export interface ProjectImportConfig {
  defaultConflictStrategy: SourceConflictStrategy;
  autoBackupBeforeWrite: boolean;
  mergePackageJsonDeps: boolean;
  blockCoreImports: boolean;
  protectedPaths: string[];
  maxBackupRetention: number;
  maxFileBytes: number;
  updatedAt: string;
}

export const DEFAULT_PROJECT_IMPORT_CONFIG: ProjectImportConfig = {
  defaultConflictStrategy: 'preserve-existing',
  autoBackupBeforeWrite: true,
  mergePackageJsonDeps: true,
  blockCoreImports: true,
  protectedPaths: ['.env', '.env.*', 'secrets/**', '*.key', '*.pem', 'config/local.*'],
  maxBackupRetention: 20,
  maxFileBytes: 2 * 1024 * 1024, // 2 MB per file
  updatedAt: new Date(0).toISOString(),
};

export interface ParsedBlueprintImport {
  id: string;
  name: string;
  version: string;
  category: string;
  description: string;
  recommendedThemeId?: string;
  requiredPluginIds: string[];
  optionalPluginIds: string[];
  defaultIsolation?: 'shared-db-tenant' | 'separate-schema' | 'dedicated-db' | 'dedicated-infra';
  defaultSiteTagline?: string;
  defaultPages: Array<{ title: string; slug: string; excerpt?: string; body?: string }>;
  defaultMenus: Array<{ location: string; label: string; href: string }>;
  tags: string[];
  dependencies: Record<string, string>;
  sourceFiles: ProjectSourceFileInput[];
  raw: Record<string, unknown>;
}

export interface SourceValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  path?: string;
}

export interface PackageJsonMergeResult {
  merged: Record<string, unknown>;
  content: string;
  addedDependencies: string[];
  addedDevDependencies: string[];
  conflictingDependencies: Array<{ name: string; existing: string; incoming: string }>;
}

export type PlannedFileAction =
  | 'add'
  | 'update'
  | 'merge-json'
  | 'conflict-skip'
  | 'protected-skip'
  | 'unchanged';

export interface PlannedFileEntry {
  path: string;
  action: PlannedFileAction;
  reason: string;
  existingBytes?: number;
  incomingBytes: number;
  mergedContent?: string;
  addedDependencies?: string[];
  conflictingDependencies?: Array<{ name: string; existing: string; incoming: string }>;
}

export interface IntegrationPlanSummary {
  addCount: number;
  updateCount: number;
  mergeCount: number;
  conflictSkipCount: number;
  protectedSkipCount: number;
  unchangedCount: number;
  blockedByConflict: boolean;
}

export interface IntegrationPlan {
  strategy: SourceConflictStrategy;
  entries: PlannedFileEntry[];
  summary: IntegrationPlanSummary;
  issues: SourceValidationIssue[];
}

const EXTENSION_ID_RE = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;
const SEMVER_RE =
  /^\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const CORE_IMPORT_RE =
  /(?:from\s+['"](?:@\/)?(?:\.\.\/)*src\/core(?:\/|['"])|require\(\s*['"](?:@\/)?(?:\.\.\/)*src\/core(?:\/|['"]))/;

const LIFECYCLE_SCRIPT_NAMES = new Set([
  'preinstall',
  'install',
  'postinstall',
  'preuninstall',
  'uninstall',
  'postuninstall',
  'prepare',
  'prepack',
  'postpack',
  'prepublish',
  'prepublishOnly',
]);

const VALID_ISOLATION_STRATEGIES = new Set([
  'shared-db-tenant',
  'separate-schema',
  'dedicated-db',
  'dedicated-infra',
]);

export function hasUnsafeObjectKey(value: unknown, depth = 0): boolean {
  if (depth > 16 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasUnsafeObjectKey(item, depth + 1));
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_JSON_KEYS.has(key)) return true;
    if (hasUnsafeObjectKey((value as Record<string, unknown>)[key], depth + 1)) return true;
  }
  return false;
}

export function safeParseJsonObject(
  rawText: string
): { ok: true; data: Record<string, unknown> } | { ok: false; error: string } {
  if (typeof rawText !== 'string') {
    return { ok: false, error: 'JSON payload must be a non-empty string.' };
  }
  const cleaned = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  if (!cleaned.trim()) {
    return { ok: false, error: 'JSON payload must be a non-empty string.' };
  }
  try {
    const parsed = JSON.parse(cleaned, (key, value) => {
      if (FORBIDDEN_JSON_KEYS.has(key)) {
        throw new Error(`Forbidden object key "${key}" rejected.`);
      }
      return value;
    }) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'JSON root value must be an object.' };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON payload.',
    };
  }
}

export function normalizeSafeRelativePath(
  rawPath: string
): { ok: true; path: string } | { ok: false; error: string } {
  if (typeof rawPath !== 'string') {
    return { ok: false, error: 'File path must be a string.' };
  }
  const trimmed = rawPath.trim();
  if (!trimmed) {
    return { ok: false, error: 'File path cannot be empty.' };
  }
  if (trimmed.length > 260) {
    return { ok: false, error: 'File path exceeds 260 characters.' };
  }
  if (trimmed.includes('\0')) {
    return { ok: false, error: 'File path contains a NUL byte.' };
  }
  if (trimmed.includes('\\')) {
    return { ok: false, error: 'Backslashes are not allowed in project source paths.' };
  }
  if (trimmed.startsWith('/') || /^[a-zA-Z]:/.test(trimmed)) {
    return { ok: false, error: 'Absolute paths are not allowed in project source paths.' };
  }
  const rawSegments = trimmed.split('/');
  if (rawSegments.some((seg) => seg === '..')) {
    return { ok: false, error: 'Path traversal segments ("..") are forbidden.' };
  }
  const cleaned = rawSegments.filter((seg) => seg.length > 0 && seg !== '.');
  if (cleaned.length === 0) {
    return { ok: false, error: 'File path must reference a file inside the project workspace.' };
  }
  const firstLower = cleaned[0]!.toLowerCase();
  if (firstLower === '.git' || firstLower === 'node_modules') {
    return {
      ok: false,
      error: `Top-level "${cleaned[0]}" directory cannot be written via project source tools.`,
    };
  }
  for (const seg of cleaned) {
    if (seg.length > 120) {
      return { ok: false, error: `Path segment "${seg.slice(0, 24)}…" exceeds 120 characters.` };
    }
    if (seg === '.git') {
      return { ok: false, error: '".git" directories are protected and cannot be modified.' };
    }
  }
  return { ok: true, path: cleaned.join('/') };
}

export function isSafeExtensionId(rawId: string): boolean {
  if (typeof rawId !== 'string') return false;
  const id = rawId.trim();
  return EXTENSION_ID_RE.test(id) && !id.includes('--');
}

export function slugifySafeExtensionId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 62);
}

export function matchesProtectedPattern(relPath: string, pattern: string): boolean {
  const normPath = relPath.replace(/^\/+/, '');
  const normPat = pattern.trim().replace(/^\/+/, '');
  if (!normPat) return false;

  // Escape regex specials except * and ?
  let regexStr = '^';
  let i = 0;
  while (i < normPat.length) {
    const ch = normPat[i]!;
    if (ch === '*') {
      if (normPat[i + 1] === '*') {
        if (normPat[i + 2] === '/') {
          regexStr += '(?:.*/)?';
          i += 3;
        } else {
          regexStr += '.*';
          i += 2;
        }
      } else {
        regexStr += '[^/]*';
        i += 1;
      }
    } else if (ch === '?') {
      regexStr += '[^/]';
      i += 1;
    } else if (/[.+^${}()|[\]\\]/.test(ch)) {
      regexStr += `\\${ch}`;
      i += 1;
    } else {
      regexStr += ch;
      i += 1;
    }
  }
  regexStr += '$';
  try {
    return new RegExp(regexStr, 'i').test(normPath);
  } catch {
    return false;
  }
}

export function isPathProtected(relPath: string, protectedPaths: readonly string[]): boolean {
  return protectedPaths.some((pat) => matchesProtectedPattern(relPath, pat));
}

function readStringRecord(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (FORBIDDEN_JSON_KEYS.has(key)) continue;
    if (typeof val === 'string' && key.length <= 214 && val.length <= 256) {
      out[key] = val;
    }
  }
  return out;
}

function readStringList(raw: unknown, max = 64): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim().slice(0, 120))
    .slice(0, max);
}

export function detectCoreBoundaryImports(files: readonly ProjectSourceFileInput[]): SourceValidationIssue[] {
  const issues: SourceValidationIssue[] = [];
  for (const file of files) {
    if (!/\.(?:[cm]?[jt]sx?)$/i.test(file.path)) continue;
    if (CORE_IMPORT_RE.test(file.content)) {
      issues.push({
        severity: 'error',
        code: 'CORE_IMPORT_FORBIDDEN',
        path: file.path,
        message: 'Direct imports from Valdevra Studio internal src/core are forbidden; use the public SDK instead.',
      });
    }
  }
  return issues;
}

export function validateBlueprintJson(
  input: string | Record<string, unknown>
):
  | { ok: true; blueprint: ParsedBlueprintImport; warnings: SourceValidationIssue[] }
  | { ok: false; error: string; issues: SourceValidationIssue[] } {
  const parsedResult =
    typeof input === 'string'
      ? safeParseJsonObject(input)
      : hasUnsafeObjectKey(input)
        ? { ok: false as const, error: 'Rejected unsafe object key in blueprint JSON.' }
        : { ok: true as const, data: input };

  if (!parsedResult.ok) {
    return {
      ok: false,
      error: parsedResult.error,
      issues: [{ severity: 'error', code: 'INVALID_JSON', message: parsedResult.error }],
    };
  }

  const raw = parsedResult.data;
  const issues: SourceValidationIssue[] = [];
  const warnings: SourceValidationIssue[] = [];

  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 120) : '';
  if (name.length < 2) {
    issues.push({
      severity: 'error',
      code: 'MISSING_NAME',
      message: 'Blueprint JSON must include a "name" string with at least 2 characters.',
    });
  }

  const rawId = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : slugifySafeExtensionId(name);
  const id = slugifySafeExtensionId(rawId);
  if (!id || id.length < 2) {
    issues.push({
      severity: 'error',
      code: 'INVALID_ID',
      message: 'Blueprint JSON must resolve to a valid alphanumeric slug "id".',
    });
  }

  const version =
    typeof raw.version === 'string' && raw.version.trim() ? raw.version.trim() : '1.0.0';
  if (!SEMVER_RE.test(version)) {
    warnings.push({
      severity: 'warning',
      code: 'NON_SEMVER_VERSION',
      message: `Version "${version}" is not strict SemVer; normalized recommended format is e.g. 1.0.0.`,
    });
  }

  const category =
    typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim().slice(0, 60) : 'Custom';
  const description =
    typeof raw.description === 'string' ? raw.description.trim().slice(0, 600) : '';
  const recommendedThemeId =
    typeof raw.recommendedThemeId === 'string' && raw.recommendedThemeId.trim()
      ? raw.recommendedThemeId.trim().slice(0, 120)
      : undefined;

  const rawIsolation = typeof raw.defaultIsolation === 'string' ? raw.defaultIsolation.trim() : undefined;
  const defaultIsolation =
    rawIsolation && VALID_ISOLATION_STRATEGIES.has(rawIsolation)
      ? (rawIsolation as ParsedBlueprintImport['defaultIsolation'])
      : undefined;

  const defaultPages: ParsedBlueprintImport['defaultPages'] = [];
  if (Array.isArray(raw.defaultPages)) {
    for (const page of raw.defaultPages.slice(0, 50)) {
      if (!page || typeof page !== 'object' || Array.isArray(page)) continue;
      const p = page as Record<string, unknown>;
      const pTitle = typeof p.title === 'string' ? p.title.trim().slice(0, 120) : '';
      const pSlug = typeof p.slug === 'string' ? p.slug.trim().slice(0, 160) : '';
      if (!pTitle || !pSlug) continue;
      defaultPages.push({
        title: pTitle,
        slug: pSlug.startsWith('/') ? pSlug : `/${pSlug}`,
        excerpt: typeof p.excerpt === 'string' ? p.excerpt.slice(0, 400) : undefined,
        body: typeof p.body === 'string' ? p.body.slice(0, 20000) : undefined,
      });
    }
  }

  const defaultMenus: ParsedBlueprintImport['defaultMenus'] = [];
  if (Array.isArray(raw.defaultMenus)) {
    for (const menu of raw.defaultMenus.slice(0, 50)) {
      if (!menu || typeof menu !== 'object' || Array.isArray(menu)) continue;
      const m = menu as Record<string, unknown>;
      const label = typeof m.label === 'string' ? m.label.trim().slice(0, 80) : '';
      const href = typeof m.href === 'string' ? m.href.trim().slice(0, 200) : '';
      const location =
        typeof m.location === 'string' && m.location.trim() ? m.location.trim().slice(0, 40) : 'header';
      if (!label || !href) continue;
      if (/^(?:javascript|data|vbscript):/i.test(href)) {
        warnings.push({
          severity: 'warning',
          code: 'UNSAFE_MENU_HREF',
          message: `Skipped menu item "${label}" with unsafe URI scheme.`,
        });
        continue;
      }
      defaultMenus.push({ location, label, href });
    }
  }

  const sourceFiles: ProjectSourceFileInput[] = [];
  const rawFiles = Array.isArray(raw.sourceFiles)
    ? raw.sourceFiles
    : Array.isArray(raw.files)
      ? raw.files
      : [];
  for (const item of rawFiles.slice(0, 120)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const pathCheck = normalizeSafeRelativePath(typeof rec.path === 'string' ? rec.path : '');
    if (!pathCheck.ok) {
      issues.push({
        severity: 'error',
        code: 'INVALID_SOURCE_PATH',
        path: typeof rec.path === 'string' ? rec.path : undefined,
        message: pathCheck.error,
      });
      continue;
    }
    if (typeof rec.content !== 'string') {
      issues.push({
        severity: 'error',
        code: 'INVALID_SOURCE_CONTENT',
        path: pathCheck.path,
        message: 'Source file content must be a UTF-8 string.',
      });
      continue;
    }
    sourceFiles.push({ path: pathCheck.path, content: rec.content });
  }

  if (issues.length > 0) {
    return {
      ok: false,
      error: issues[0]!.message,
      issues,
    };
  }

  const coreImportIssues = detectCoreBoundaryImports(sourceFiles);
  warnings.push(...coreImportIssues.map((i) => ({ ...i, severity: 'warning' as const })));

  return {
    ok: true,
    blueprint: {
      id,
      name,
      version,
      category,
      description,
      recommendedThemeId,
      requiredPluginIds: readStringList(raw.requiredPluginIds, 32),
      optionalPluginIds: readStringList(raw.optionalPluginIds, 48),
      defaultIsolation,
      defaultSiteTagline:
        typeof raw.defaultSiteTagline === 'string' ? raw.defaultSiteTagline.slice(0, 240) : undefined,
      defaultPages,
      defaultMenus,
      tags: readStringList(raw.tags, 24),
      dependencies: readStringRecord(raw.dependencies),
      sourceFiles,
      raw,
    },
    warnings,
  };
}

export function validateExtensionSourceBundle(
  kind: 'plugin' | 'theme',
  rawManifest: Record<string, unknown>,
  rawFiles: ProjectSourceFileInput[],
  options?: { blockCoreImports?: boolean }
):
  | {
      ok: true;
      id: string;
      name: string;
      version: string;
      dependencies: Record<string, string>;
      lifecycleScripts: string[];
      files: ProjectSourceFileInput[];
      warnings: SourceValidationIssue[];
    }
  | { ok: false; error: string; issues: SourceValidationIssue[] } {
  const issues: SourceValidationIssue[] = [];
  const warnings: SourceValidationIssue[] = [];

  if (hasUnsafeObjectKey(rawManifest)) {
    return {
      ok: false,
      error: `Unsafe object key found in ${kind} manifest.`,
      issues: [{ severity: 'error', code: 'UNSAFE_MANIFEST', message: 'Forbidden object key rejected.' }],
    };
  }

  const rawId =
    typeof rawManifest.id === 'string' && rawManifest.id.trim()
      ? rawManifest.id.trim()
      : typeof rawManifest.name === 'string'
        ? slugifySafeExtensionId(rawManifest.name.replace(/^@[^/]+\//, ''))
        : '';

  if (!isSafeExtensionId(rawId)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_EXTENSION_ID',
      message: `${kind === 'plugin' ? 'Plugin' : 'Theme'} id "${rawId}" must be lowercase kebab-case (3–64 chars).`,
    });
  }

  const name =
    typeof rawManifest.name === 'string' && rawManifest.name.trim()
      ? rawManifest.name.trim().slice(0, 120)
      : rawId;
  const version =
    typeof rawManifest.version === 'string' && rawManifest.version.trim()
      ? rawManifest.version.trim()
      : '1.0.0';
  if (!SEMVER_RE.test(version)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_VERSION',
      message: `Invalid semantic version "${version}" for ${kind}.`,
    });
  }

  const normalizedFiles: ProjectSourceFileInput[] = [];
  for (const file of rawFiles.slice(0, 300)) {
    const check = normalizeSafeRelativePath(file.path);
    if (!check.ok) {
      issues.push({
        severity: 'error',
        code: 'INVALID_FILE_PATH',
        path: file.path,
        message: check.error,
      });
      continue;
    }
    if (typeof file.content !== 'string') {
      issues.push({
        severity: 'error',
        code: 'INVALID_FILE_CONTENT',
        path: check.path,
        message: 'File content must be a string.',
      });
      continue;
    }
    normalizedFiles.push({ path: check.path, content: file.content, encoding: file.encoding });
  }

  if (normalizedFiles.length === 0 && issues.length === 0) {
    issues.push({
      severity: 'error',
      code: 'NO_FILES',
      message: `No source files were provided for this ${kind} import.`,
    });
  }

  const coreIssues = detectCoreBoundaryImports(normalizedFiles);
  if (coreIssues.length > 0) {
    if (options?.blockCoreImports !== false) {
      issues.push(...coreIssues);
    } else {
      warnings.push(...coreIssues.map((i) => ({ ...i, severity: 'warning' as const })));
    }
  }

  const scripts = readStringRecord(rawManifest.scripts);
  const lifecycleScripts = Object.keys(scripts).filter((s) => LIFECYCLE_SCRIPT_NAMES.has(s));
  if (lifecycleScripts.length > 0) {
    warnings.push({
      severity: 'warning',
      code: 'LIFECYCLE_SCRIPTS_NOT_EXECUTED',
      message: `Lifecycle scripts detected (${lifecycleScripts.join(', ')}). They are preserved as inert text and never executed.`,
    });
  }

  if (issues.length > 0) {
    return {
      ok: false,
      error: issues[0]!.message,
      issues,
    };
  }

  return {
    ok: true,
    id: rawId,
    name,
    version,
    dependencies: readStringRecord(rawManifest.dependencies),
    lifecycleScripts,
    files: normalizedFiles,
    warnings,
  };
}

/**
 * Non-destructively merges incoming `package.json` dependencies and scripts into
 * an existing project's `package.json`. Existing entries are always preserved.
 */
export function mergePackageJsonContent(
  existingRaw: string,
  incomingRaw: string
): { ok: true; result: PackageJsonMergeResult } | { ok: false; error: string } {
  const existingParsed = safeParseJsonObject(existingRaw);
  if (!existingParsed.ok) {
    return { ok: false, error: `Existing package.json invalid: ${existingParsed.error}` };
  }
  const incomingParsed = safeParseJsonObject(incomingRaw);
  if (!incomingParsed.ok) {
    return { ok: false, error: `Incoming package.json invalid: ${incomingParsed.error}` };
  }

  const merged: Record<string, unknown> = { ...existingParsed.data };
  const addedDependencies: string[] = [];
  const addedDevDependencies: string[] = [];
  const conflictingDependencies: Array<{ name: string; existing: string; incoming: string }> = [];

  const mergeMap = (
    field: 'dependencies' | 'devDependencies' | 'peerDependencies',
    trackAdded?: string[]
  ) => {
    const incomingMap = readStringRecord(incomingParsed.data[field]);
    if (Object.keys(incomingMap).length === 0) return;
    const existingMap = readStringRecord(existingParsed.data[field]);
    const nextMap: Record<string, string> = { ...existingMap };
    for (const [dep, ver] of Object.entries(incomingMap)) {
      if (Object.prototype.hasOwnProperty.call(existingMap, dep)) {
        if (existingMap[dep] !== ver) {
          conflictingDependencies.push({
            name: dep,
            existing: existingMap[dep]!,
            incoming: ver,
          });
        }
      } else {
        nextMap[dep] = ver;
        trackAdded?.push(`${dep}@${ver}`);
      }
    }
    merged[field] = nextMap;
  };

  mergeMap('dependencies', addedDependencies);
  mergeMap('devDependencies', addedDevDependencies);
  mergeMap('peerDependencies');

  // Merge scripts non-destructively (keep existing scripts intact)
  const incomingScripts = readStringRecord(incomingParsed.data.scripts);
  if (Object.keys(incomingScripts).length > 0) {
    const existingScripts = readStringRecord(existingParsed.data.scripts);
    const nextScripts: Record<string, string> = { ...existingScripts };
    for (const [scriptName, cmd] of Object.entries(incomingScripts)) {
      if (!Object.prototype.hasOwnProperty.call(existingScripts, scriptName)) {
        nextScripts[scriptName] = cmd;
      }
    }
    merged.scripts = nextScripts;
  }

  return {
    ok: true,
    result: {
      merged,
      content: `${JSON.stringify(merged, null, 2)}\n`,
      addedDependencies,
      addedDevDependencies,
      conflictingDependencies,
    },
  };
}

/**
 * Computes a dry-run integration plan showing how incoming files interact with
 * the project's existing source files before anything is written to disk.
 */
export function computeIntegrationPlan(
  existingFiles: ReadonlyMap<string, string>,
  incomingFiles: readonly ProjectSourceFileInput[],
  options: {
    strategy: SourceConflictStrategy;
    mergePackageJsonDeps: boolean;
    blockCoreImports: boolean;
    protectedPaths: readonly string[];
  }
): IntegrationPlan {
  const entries: PlannedFileEntry[] = [];
  const issues: SourceValidationIssue[] = [];

  let addCount = 0;
  let updateCount = 0;
  let mergeCount = 0;
  let conflictSkipCount = 0;
  let protectedSkipCount = 0;
  let unchangedCount = 0;

  for (const rawFile of incomingFiles) {
    const pathCheck = normalizeSafeRelativePath(rawFile.path);
    if (!pathCheck.ok) {
      issues.push({
        severity: 'error',
        code: 'INVALID_PATH',
        path: rawFile.path,
        message: pathCheck.error,
      });
      continue;
    }

    const relPath = pathCheck.path;
    const incomingBytes = Buffer.byteLength(rawFile.content, 'utf8');

    if (options.blockCoreImports && /\.(?:[cm]?[jt]sx?)$/i.test(relPath) && CORE_IMPORT_RE.test(rawFile.content)) {
      issues.push({
        severity: 'error',
        code: 'CORE_IMPORT_FORBIDDEN',
        path: relPath,
        message: 'Blocked direct import from Valdevra Studio src/core.',
      });
      continue;
    }

    if (isPathProtected(relPath, options.protectedPaths)) {
      protectedSkipCount += 1;
      entries.push({
        path: relPath,
        action: 'protected-skip',
        reason: 'Matches project protected path policy.',
        existingBytes: existingFiles.has(relPath)
          ? Buffer.byteLength(existingFiles.get(relPath)!, 'utf8')
          : undefined,
        incomingBytes,
      });
      continue;
    }

    if (!existingFiles.has(relPath)) {
      addCount += 1;
      entries.push({
        path: relPath,
        action: 'add',
        reason: 'New file — does not exist in project workspace.',
        incomingBytes,
      });
      continue;
    }

    const existingContent = existingFiles.get(relPath)!;
    const existingBytes = Buffer.byteLength(existingContent, 'utf8');

    if (existingContent === rawFile.content) {
      unchangedCount += 1;
      entries.push({
        path: relPath,
        action: 'unchanged',
        reason: 'Identical to existing file.',
        existingBytes,
        incomingBytes,
      });
      continue;
    }

    // Non-destructive package.json merge when enabled
    if (relPath === 'package.json' && options.mergePackageJsonDeps) {
      const merged = mergePackageJsonContent(existingContent, rawFile.content);
      if (merged.ok) {
        if (merged.result.content === existingContent) {
          unchangedCount += 1;
          entries.push({
            path: relPath,
            action: 'unchanged',
            reason: 'All incoming dependencies already present in package.json.',
            existingBytes,
            incomingBytes,
            conflictingDependencies: merged.result.conflictingDependencies,
          });
        } else {
          mergeCount += 1;
          entries.push({
            path: relPath,
            action: 'merge-json',
            reason: `Non-destructively merges ${merged.result.addedDependencies.length + merged.result.addedDevDependencies.length} new dependency entry(s); preserves existing.`,
            existingBytes,
            incomingBytes,
            mergedContent: merged.result.content,
            addedDependencies: [
              ...merged.result.addedDependencies,
              ...merged.result.addedDevDependencies,
            ],
            conflictingDependencies: merged.result.conflictingDependencies,
          });
        }
        continue;
      }
    }

    if (options.strategy === 'overwrite-changed') {
      updateCount += 1;
      entries.push({
        path: relPath,
        action: 'update',
        reason: 'Will replace existing file (automatic backup created first).',
        existingBytes,
        incomingBytes,
      });
    } else if (options.strategy === 'fail-on-conflict') {
      conflictSkipCount += 1;
      issues.push({
        severity: 'error',
        code: 'FILE_CONFLICT',
        path: relPath,
        message: `Conflict with existing file "${relPath}" under fail-on-conflict policy.`,
      });
      entries.push({
        path: relPath,
        action: 'conflict-skip',
        reason: 'Blocked by fail-on-conflict policy.',
        existingBytes,
        incomingBytes,
      });
    } else {
      conflictSkipCount += 1;
      entries.push({
        path: relPath,
        action: 'conflict-skip',
        reason: 'Preserved existing file (preserve-existing policy).',
        existingBytes,
        incomingBytes,
      });
    }
  }

  return {
    strategy: options.strategy,
    entries,
    summary: {
      addCount,
      updateCount,
      mergeCount,
      conflictSkipCount,
      protectedSkipCount,
      unchangedCount,
      blockedByConflict:
        options.strategy === 'fail-on-conflict' && conflictSkipCount > 0,
    },
    issues,
  };
}
