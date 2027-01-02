/**
 * Separated Catalog Domain Routes for Valdevra MAP Studio.
 *
 * Strictly enforces three distinct domains:
 *  1. Studio Catalog  (`/api/studio/catalogs/studio/*`)
 *     - Superadmin-only, read-only.
 *     - Exposes ONLY Studio Core modules (`src/modules/core-*.tsx` + `src/core-plugins/*`).
 *     - Zero project plugins, themes, widgets, or master suites.
 *  2. Project Catalog (`/api/studio/catalogs/project/*`)
 *     - Independent repository of distributable project resources with real source code.
 *     - Zero Studio Core modules.
 *     - Copy-on-install writes an isolated copy strictly into the authorized project's
 *       workspace (`<dataRoot>/projects/<projectId>/workspace/<destFolder>/<resourceId>/`),
 *       records it inside that project's private `meta/installed-resources.json`, creates
 *       a safety backup, and never touches Catalog, Studio, or any sibling project.
 *  3. Project-Scoped Installed Resources (`/api/studio/projects/:projectId/source/installed-resources*`)
 *     - Independent per-project inventory and removal of private installed copies.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type Request, type Response } from 'express';
import type { ProjectPermission } from '../../packages/cms/projects/src/types.ts';
import {
  PROJECT_CATALOG_STRUCTURE,
  isSafeDomainResourceId,
  validateCatalogInstallRequest,
  validateStudioCatalogPurity,
  type ProjectCatalogResourceKind,
} from '../core/projectDomainPolicy.ts';
import { FRAMEWORK_PACKAGES_CATALOG } from '../catalog/frameworkPackagesCatalog.ts';
import { MASTER_PLUGIN_CATALOG } from '../catalog/masterPluginsCatalog.ts';
import {
  DASHBOARD_WIDGET_CATALOG,
  WEBSITE_WIDGET_CATALOG,
} from '../catalog/widgetsCatalog.ts';
import type { SourceOrigin } from '../core/projectSourceValidation.ts';
import type { ProjectSourceStorageBridge } from './projectSourceRoutes.ts';
import type { StudioAuthService } from './studioAuth.ts';

const MAX_SOURCE_FILES_PER_RESOURCE = 300;
const MAX_SOURCE_BYTES_PER_FILE = 1024 * 1024; // 1 MB safety cap per copied source file
const MAX_PREVIEW_BYTES = 128 * 1024;

export interface CatalogDomainRoutesOptions {
  repoRoot?: string;
  authService: StudioAuthService;
  projectExists: (projectId: string) => boolean;
  authorizeProjectPermission: (
    req: Request,
    res: Response,
    projectId: string,
    permission: ProjectPermission
  ) => { ok: true; actorId: string } | { ok: false };
  storageBridge: ProjectSourceStorageBridge;
  logger?: {
    info: (msg: string, meta?: Record<string, unknown>) => void;
    warn: (msg: string, meta?: Record<string, unknown>) => void;
  };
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

export interface StudioCoreFileRecord {
  id: string;
  moduleGroup: 'core-module' | 'core-plugin';
  path: string;
  name: string;
  sizeBytes: number;
  sha256: string;
  lines: number;
  readOnly: true;
}

function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

function humanizeId(id: string): string {
  return id
    .replace(/\.[^.]+$/, '')
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => (part.length <= 3 && /^(ai|ui|seo|cms|api|sdk|db|pro)$/i.test(part) ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1)))
    .join(' ');
}

function safeListDir(dir: string): fs.Dirent[] {
  try {
    if (!fs.existsSync(dir)) return [];
    const st = fs.lstatSync(dir);
    if (st.isSymbolicLink() || !st.isDirectory()) return [];
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function walkRealFiles(
  baseDir: string,
  repoRoot: string,
  options?: { maxFiles?: number }
): Array<{ relPath: string; absPath: string; sizeBytes: number; sha256: string }> {
  const maxFiles = options?.maxFiles ?? MAX_SOURCE_FILES_PER_RESOURCE;
  const out: Array<{ relPath: string; absPath: string; sizeBytes: number; sha256: string }> = [];
  const resolvedBase = path.resolve(baseDir);
  if (!resolvedBase.startsWith(path.resolve(repoRoot) + path.sep)) return out;
  if (!fs.existsSync(resolvedBase)) return out;

  const visit = (dir: string) => {
    if (out.length >= maxFiles) return;
    for (const dirent of safeListDir(dir)) {
      if (out.length >= maxFiles) return;
      if (dirent.isSymbolicLink()) continue;
      if (dirent.name === 'node_modules' || dirent.name === '.git' || dirent.name === 'dist') continue;
      const full = path.resolve(dir, dirent.name);
      if (!full.startsWith(resolvedBase + path.sep)) continue;
      if (dirent.isDirectory()) {
        visit(full);
      } else if (dirent.isFile()) {
        const st = fs.lstatSync(full);
        if (st.isSymbolicLink() || st.size > MAX_SOURCE_BYTES_PER_FILE) continue;
        const buf = fs.readFileSync(full);
        out.push({
          relPath: toPosix(path.relative(resolvedBase, full)),
          absPath: full,
          sizeBytes: st.size,
          sha256: sha256Hex(buf),
        });
      }
    }
  };
  visit(resolvedBase);
  return out;
}

function measureDir(dir: string, repoRoot: string): { fileCount: number; totalBytes: number } {
  const files = walkRealFiles(dir, repoRoot);
  return {
    fileCount: files.length,
    totalBytes: files.reduce((sum, f) => sum + f.sizeBytes, 0),
  };
}

function readInstalledRegistry(
  bridge: ProjectSourceStorageBridge,
  projectId: string
): InstalledProjectResourceRecord[] {
  const dirs = bridge.resolveProjectDirs(projectId);
  if (!dirs) return [];
  const saved = bridge.readJsonSafe<InstalledProjectResourceRecord[]>(dirs.installedResourcesFile);
  return Array.isArray(saved) ? saved : [];
}

function writeInstalledRegistry(
  bridge: ProjectSourceStorageBridge,
  projectId: string,
  records: InstalledProjectResourceRecord[]
): void {
  const dirs = bridge.resolveProjectDirs(projectId);
  if (!dirs) return;
  bridge.writeJsonAtomic(dirs.installedResourcesFile, records);
}

function isOriginKind(kind: ProjectCatalogResourceKind): SourceOrigin {
  if (kind === 'theme' || kind === 'dashboard-theme') return 'theme';
  if (kind === 'plugin' || kind === 'dashboard-plugin' || kind === 'master-plugin' || kind === 'extension') {
    return 'plugin';
  }
  return 'bundle';
}

export function mountCatalogDomainRoutes(
  app: Express,
  options: CatalogDomainRoutesOptions
): { routes: string[] } {
  const repoRoot = path.resolve(options.repoRoot ?? process.cwd());
  const jsonParser = express.json({ limit: '2mb' });

  const pluginsDir = path.join(repoRoot, 'src', 'plugins');
  const themesDir = path.join(repoRoot, 'src', 'themes');
  const dashboardThemesDir = path.join(repoRoot, 'src', 'catalog', 'dashboard-themes');
  const dashboardPluginsDir = path.join(repoRoot, 'src', 'catalog', 'dashboard-plugins');
  const coreModulesDir = path.join(repoRoot, 'src', 'modules');
  const corePluginsDir = path.join(repoRoot, 'src', 'core-plugins');

  const requireStudioSuperAdmin = (
    req: Request,
    res: Response
  ): { ok: true; actorId: string } | { ok: false } => {
    const actor = options.authService.resolveRequestActor(req);
    if (!actor) {
      res.status(401).json({
        error: 'Authentication required to access the protected Studio Catalog.',
        code: 'AUTH_REQUIRED',
      });
      return { ok: false };
    }
    if (!actor.isSuperAdmin) {
      res.status(403).json({
        error: 'Studio Catalog is restricted to Studio super administrators.',
        code: 'STUDIO_CATALOG_FORBIDDEN',
      });
      return { ok: false };
    }
    return { ok: true, actorId: actor.id };
  };

  const requireAuthenticatedProject = (
    req: Request,
    res: Response,
    projectId: string,
    permission: ProjectPermission
  ): { ok: true; actorId: string } | { ok: false } => {
    const actor = options.authService.resolveRequestActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
      return { ok: false };
    }
    if (!isSafeDomainResourceId(projectId)) {
      res.status(400).json({ error: 'Invalid project ID.', code: 'INVALID_PROJECT_ID' });
      return { ok: false };
    }
    if (!options.projectExists(projectId)) {
      res.status(404).json({ error: 'Project not found.', code: 'PROJECT_NOT_FOUND' });
      return { ok: false };
    }
    return options.authorizeProjectPermission(req, res, projectId, permission);
  };

  const collectProjectCatalogResources = (): ProjectCatalogResourceSummary[] => {
    const items: ProjectCatalogResourceSummary[] = [];

    for (const dirent of safeListDir(pluginsDir)) {
      if (!dirent.isDirectory() || dirent.isSymbolicLink()) continue;
      if (dirent.name.startsWith('valdevra-core-')) continue;
      const stats = measureDir(path.join(pluginsDir, dirent.name), repoRoot);
      items.push({
        id: dirent.name,
        kind: 'plugin',
        name: humanizeId(dirent.name),
        domain: 'project-catalog',
        sourceType: 'directory',
        sourcePath: `src/plugins/${dirent.name}`,
        installFolder: PROJECT_CATALOG_STRUCTURE.plugin.projectInstallFolder,
        fileCount: stats.fileCount,
        totalBytes: stats.totalBytes,
        category: 'Project Plugin',
      });
    }

    for (const dirent of safeListDir(themesDir)) {
      if (!dirent.isDirectory() || dirent.isSymbolicLink() || dirent.name === 'shared') continue;
      const stats = measureDir(path.join(themesDir, dirent.name), repoRoot);
      items.push({
        id: dirent.name,
        kind: 'theme',
        name: humanizeId(dirent.name),
        domain: 'project-catalog',
        sourceType: 'directory',
        sourcePath: `src/themes/${dirent.name}`,
        installFolder: PROJECT_CATALOG_STRUCTURE.theme.projectInstallFolder,
        fileCount: stats.fileCount,
        totalBytes: stats.totalBytes,
        category: 'Project Theme',
      });
    }

    const seenDashThemeIds = new Set<string>();
    for (const dirent of safeListDir(dashboardThemesDir)) {
      if (!dirent.isDirectory() || dirent.isSymbolicLink()) continue;
      seenDashThemeIds.add(dirent.name);
      const stats = measureDir(path.join(dashboardThemesDir, dirent.name), repoRoot);
      items.push({
        id: dirent.name,
        kind: 'dashboard-theme',
        name: humanizeId(dirent.name),
        domain: 'project-catalog',
        sourceType: 'directory',
        sourcePath: `src/catalog/dashboard-themes/${dirent.name}`,
        installFolder: PROJECT_CATALOG_STRUCTURE['dashboard-theme'].projectInstallFolder,
        fileCount: stats.fileCount,
        totalBytes: stats.totalBytes,
        category: 'Dashboard Theme',
      });
    }

    const builtInDashFile = path.join(repoRoot, 'src', 'catalog', 'dashboardThemesCatalog.ts');
    if (fs.existsSync(builtInDashFile)) {
      try {
        const raw = fs.readFileSync(builtInDashFile, 'utf8');
        const sections = raw.split(/\nexport const \w+: ValdevraDashboardTheme = \{/).slice(1);
        for (const rawSection of sections) {
          const endIdx = rawSection.indexOf('\n};');
          const section = endIdx >= 0 ? rawSection.slice(0, endIdx + 3) : rawSection;
          const idMatch = section.match(/\bid:\s*'(dashboard-[^']+)'/);
          if (!idMatch) continue;
          const dashId = idMatch[1];
          if (seenDashThemeIds.has(dashId)) continue;
          seenDashThemeIds.add(dashId);
          const nameMatch = section.match(/\bname:\s*'([^']+)'/);
          const catMatch = section.match(/\bcategory:\s*'([^']+)'/);
          const blockBytes = Buffer.byteLength(section, 'utf8');
          items.push({
            id: dashId,
            kind: 'dashboard-theme',
            name: nameMatch ? nameMatch[1] : humanizeId(dashId),
            domain: 'project-catalog',
            sourceType: 'catalog-descriptor',
            sourcePath: `src/catalog/dashboardThemesCatalog.ts#${dashId}`,
            installFolder: PROJECT_CATALOG_STRUCTURE['dashboard-theme'].projectInstallFolder,
            fileCount: 1,
            totalBytes: blockBytes,
            category: catMatch ? catMatch[1] : 'Dashboard Theme',
          });
        }
      } catch {
        // Ignore unreadable catalog file; directory-backed dashboard themes are still included.
      }
    }

    for (const dirent of safeListDir(dashboardPluginsDir)) {
      if (!dirent.isFile() || dirent.isSymbolicLink() || !dirent.name.endsWith('.tsx')) continue;
      const full = path.join(dashboardPluginsDir, dirent.name);
      const st = fs.lstatSync(full);
      const id = dirent.name.replace(/\.tsx$/, '');
      items.push({
        id,
        kind: 'dashboard-plugin',
        name: humanizeId(id),
        domain: 'project-catalog',
        sourceType: 'single-file',
        sourcePath: `src/catalog/dashboard-plugins/${dirent.name}`,
        installFolder: PROJECT_CATALOG_STRUCTURE['dashboard-plugin'].projectInstallFolder,
        fileCount: 1,
        totalBytes: st.size,
        category: 'Dashboard Plugin',
      });
    }

    for (const master of MASTER_PLUGIN_CATALOG) {
      const descriptorJson = JSON.stringify(master, null, 2);
      items.push({
        id: master.id,
        kind: 'master-plugin',
        name: master.name,
        domain: 'project-catalog',
        sourceType: 'catalog-descriptor',
        sourcePath: `src/catalog/masterPluginsCatalog.ts#${master.id}`,
        installFolder: PROJECT_CATALOG_STRUCTURE['master-plugin'].projectInstallFolder,
        fileCount: 1,
        totalBytes: Buffer.byteLength(descriptorJson, 'utf8'),
        category: master.category,
        description: master.description,
      });
    }

    for (const pkg of FRAMEWORK_PACKAGES_CATALOG) {
      const descriptorJson = JSON.stringify(pkg, null, 2);
      items.push({
        id: pkg.id,
        kind: 'framework-package',
        name: pkg.name,
        domain: 'project-catalog',
        sourceType: 'catalog-descriptor',
        sourcePath: `src/catalog/frameworkPackagesCatalog.ts#${pkg.id}`,
        installFolder: PROJECT_CATALOG_STRUCTURE['framework-package'].projectInstallFolder,
        fileCount: 1,
        totalBytes: Buffer.byteLength(descriptorJson, 'utf8'),
        version: pkg.version,
        category: pkg.category,
        description: pkg.description,
      });
    }

    for (const widget of WEBSITE_WIDGET_CATALOG) {
      const descriptorJson = JSON.stringify(widget, null, 2);
      items.push({
        id: widget.id,
        kind: 'website-widget',
        name: widget.title,
        domain: 'project-catalog',
        sourceType: 'catalog-descriptor',
        sourcePath: `src/catalog/widgetsCatalog.ts#${widget.id}`,
        installFolder: PROJECT_CATALOG_STRUCTURE['website-widget'].projectInstallFolder,
        fileCount: 1,
        totalBytes: Buffer.byteLength(descriptorJson, 'utf8'),
        category: widget.category,
        description: widget.description,
      });
    }

    for (const widget of DASHBOARD_WIDGET_CATALOG) {
      const descriptorJson = JSON.stringify(widget, null, 2);
      items.push({
        id: widget.id,
        kind: 'dashboard-widget',
        name: widget.title,
        domain: 'project-catalog',
        sourceType: 'catalog-descriptor',
        sourcePath: `src/catalog/widgetsCatalog.ts#${widget.id}`,
        installFolder: PROJECT_CATALOG_STRUCTURE['dashboard-widget'].projectInstallFolder,
        fileCount: 1,
        totalBytes: Buffer.byteLength(descriptorJson, 'utf8'),
        category: widget.category,
        description: widget.description,
      });
    }

    return items;
  };

  const collectStudioCoreFiles = (): {
    coreModules: StudioCoreFileRecord[];
    corePlugins: Array<{
      id: string;
      name: string;
      path: string;
      fileCount: number;
      totalBytes: number;
      sha256: string;
      readOnly: true;
    }>;
  } => {
    const coreModules: StudioCoreFileRecord[] = [];
    for (const dirent of safeListDir(coreModulesDir)) {
      if (!dirent.isFile() || dirent.isSymbolicLink()) continue;
      if (!dirent.name.startsWith('core-') || !dirent.name.endsWith('.tsx')) continue;
      const full = path.join(coreModulesDir, dirent.name);
      const buf = fs.readFileSync(full);
      const text = buf.toString('utf8');
      coreModules.push({
        id: dirent.name.replace(/\.tsx$/, ''),
        moduleGroup: 'core-module',
        path: `src/modules/${dirent.name}`,
        name: humanizeId(dirent.name),
        sizeBytes: buf.length,
        sha256: sha256Hex(buf),
        lines: text.split(/\r?\n/).length,
        readOnly: true,
      });
    }

    const corePlugins: Array<{
      id: string;
      name: string;
      path: string;
      fileCount: number;
      totalBytes: number;
      sha256: string;
      readOnly: true;
    }> = [];
    for (const dirent of safeListDir(corePluginsDir)) {
      if (!dirent.isDirectory() || dirent.isSymbolicLink()) continue;
      const dirPath = path.join(corePluginsDir, dirent.name);
      const files = walkRealFiles(dirPath, repoRoot);
      const digest = sha256Hex(files.map((f) => `${f.relPath}:${f.sha256}`).join('\n'));
      corePlugins.push({
        id: dirent.name,
        name: humanizeId(dirent.name),
        path: `src/core-plugins/${dirent.name}`,
        fileCount: files.length,
        totalBytes: files.reduce((s, f) => s + f.sizeBytes, 0),
        sha256: digest,
        readOnly: true,
      });
    }

    coreModules.sort((a, b) => a.id.localeCompare(b.id));
    corePlugins.sort((a, b) => a.id.localeCompare(b.id));
    return { coreModules, corePlugins };
  };

  const resolveProjectResourceSourceFiles = (
    kind: ProjectCatalogResourceKind,
    resourceId: string
  ): {
    ok: true;
    name: string;
    sourcePath: string;
    files: Array<{ relPath: string; content: Buffer; sizeBytes: number; sha256: string }>;
  } | { ok: false; error: string } => {
    if (!isSafeDomainResourceId(resourceId)) {
      return { ok: false, error: 'Invalid resource ID.' };
    }

    const readDirectoryResource = (rootDir: string, labelPrefix: string) => {
      const target = path.resolve(rootDir, resourceId);
      if (!target.startsWith(path.resolve(rootDir) + path.sep)) {
        return { ok: false as const, error: 'Resource path escapes Project Catalog boundary.' };
      }
      if (!fs.existsSync(target)) {
        return { ok: false as const, error: `Resource "${resourceId}" not found in Project Catalog.` };
      }
      const st = fs.lstatSync(target);
      if (st.isSymbolicLink() || !st.isDirectory()) {
        return { ok: false as const, error: 'Resource directory is invalid or symlinked.' };
      }
      const walked = walkRealFiles(target, repoRoot);
      return {
        ok: true as const,
        name: humanizeId(resourceId),
        sourcePath: `${labelPrefix}/${resourceId}`,
        files: walked.map((f) => ({
          relPath: f.relPath,
          content: fs.readFileSync(f.absPath),
          sizeBytes: f.sizeBytes,
          sha256: f.sha256,
        })),
      };
    };

    if (kind === 'plugin' || kind === 'extension') {
      return readDirectoryResource(pluginsDir, 'src/plugins');
    }
    if (kind === 'theme') {
      return readDirectoryResource(themesDir, 'src/themes');
    }
    if (kind === 'dashboard-theme') {
      return readDirectoryResource(dashboardThemesDir, 'src/catalog/dashboard-themes');
    }
    if (kind === 'dashboard-plugin') {
      const fileName = resourceId.endsWith('.tsx') ? resourceId : `${resourceId}.tsx`;
      const target = path.resolve(dashboardPluginsDir, fileName);
      if (!target.startsWith(path.resolve(dashboardPluginsDir) + path.sep) || !fs.existsSync(target)) {
        return { ok: false, error: `Dashboard plugin "${resourceId}" not found.` };
      }
      const st = fs.lstatSync(target);
      if (st.isSymbolicLink() || !st.isFile()) {
        return { ok: false, error: 'Dashboard plugin file is invalid or symlinked.' };
      }
      const buf = fs.readFileSync(target);
      return {
        ok: true,
        name: humanizeId(resourceId),
        sourcePath: `src/catalog/dashboard-plugins/${fileName}`,
        files: [{ relPath: fileName, content: buf, sizeBytes: buf.length, sha256: sha256Hex(buf) }],
      };
    }
    if (kind === 'master-plugin') {
      const item = MASTER_PLUGIN_CATALOG.find((m) => m.id === resourceId);
      if (!item) return { ok: false, error: `Master plugin "${resourceId}" not found.` };
      const buf = Buffer.from(`${JSON.stringify(item, null, 2)}\n`, 'utf8');
      return {
        ok: true,
        name: item.name,
        sourcePath: `src/catalog/masterPluginsCatalog.ts#${item.id}`,
        files: [
          { relPath: 'manifest.json', content: buf, sizeBytes: buf.length, sha256: sha256Hex(buf) },
        ],
      };
    }
    if (kind === 'framework-package' || kind === 'package') {
      const item = FRAMEWORK_PACKAGES_CATALOG.find((p) => p.id === resourceId);
      if (!item) return { ok: false, error: `Framework package "${resourceId}" not found.` };
      const buf = Buffer.from(`${JSON.stringify(item, null, 2)}\n`, 'utf8');
      return {
        ok: true,
        name: item.name,
        sourcePath: `src/catalog/frameworkPackagesCatalog.ts#${item.id}`,
        files: [
          { relPath: 'package.catalog.json', content: buf, sizeBytes: buf.length, sha256: sha256Hex(buf) },
        ],
      };
    }
    if (kind === 'website-widget' || kind === 'widget') {
      const item = WEBSITE_WIDGET_CATALOG.find((w) => w.id === resourceId);
      if (item) {
        const buf = Buffer.from(`${JSON.stringify(item, null, 2)}\n`, 'utf8');
        return {
          ok: true,
          name: item.title,
          sourcePath: `src/catalog/widgetsCatalog.ts#${item.id}`,
          files: [{ relPath: 'widget.json', content: buf, sizeBytes: buf.length, sha256: sha256Hex(buf) }],
        };
      }
      if (kind === 'website-widget') {
        return { ok: false, error: `Website widget "${resourceId}" not found.` };
      }
    }
    if (kind === 'dashboard-widget' || kind === 'widget') {
      const item = DASHBOARD_WIDGET_CATALOG.find((w) => w.id === resourceId);
      if (!item) return { ok: false, error: `Dashboard widget "${resourceId}" not found.` };
      const buf = Buffer.from(`${JSON.stringify(item, null, 2)}\n`, 'utf8');
      return {
        ok: true,
        name: item.title,
        sourcePath: `src/catalog/widgetsCatalog.ts#${item.id}`,
        files: [{ relPath: 'widget.json', content: buf, sizeBytes: buf.length, sha256: sha256Hex(buf) }],
      };
    }
    return { ok: false, error: `Unsupported Project Catalog resource kind "${kind}".` };
  };

  // =========================================================================
  // 1. STUDIO CATALOG API (Superadmin ONLY · Read-Only · Core Module ONLY)
  // =========================================================================

  app.get('/api/studio/catalogs/studio/overview', (req: Request, res: Response) => {
    const actor = requireStudioSuperAdmin(req, res);
    if (!actor.ok) return;
    const { coreModules, corePlugins } = collectStudioCoreFiles();
    const purity = validateStudioCatalogPurity({
      studioFileNames: [
        ...coreModules.map((m) => path.basename(m.path)),
        ...corePlugins.map((p) => p.id),
      ],
      projectCatalogKinds: Array.from(new Set(collectProjectCatalogResources().map((r) => r.kind))),
    });
    res.json({
      ok: true,
      domain: 'studio-catalog',
      readOnly: true,
      projectInstallable: false,
      coreModuleCount: coreModules.length,
      corePluginCount: corePlugins.length,
      totalBytes:
        coreModules.reduce((s, m) => s + m.sizeBytes, 0) +
        corePlugins.reduce((s, p) => s + p.totalBytes, 0),
      purityValid: purity.ok,
      violations: purity.violations,
      coreModules,
      corePlugins,
    });
  });

  app.get('/api/studio/catalogs/studio/files', (req: Request, res: Response) => {
    const actor = requireStudioSuperAdmin(req, res);
    if (!actor.ok) return;
    const { coreModules, corePlugins } = collectStudioCoreFiles();
    const pluginFiles: StudioCoreFileRecord[] = [];
    for (const cp of corePlugins) {
      const files = walkRealFiles(path.join(repoRoot, cp.path), repoRoot);
      for (const f of files) {
        pluginFiles.push({
          id: `${cp.id}/${f.relPath}`,
          moduleGroup: 'core-plugin',
          path: `${cp.path}/${f.relPath}`,
          name: f.relPath,
          sizeBytes: f.sizeBytes,
          sha256: f.sha256,
          lines: 0,
          readOnly: true,
        });
      }
    }
    res.json({
      ok: true,
      domain: 'studio-catalog',
      readOnly: true,
      files: [...coreModules, ...pluginFiles],
    });
  });

  app.get('/api/studio/catalogs/studio/validation', (req: Request, res: Response) => {
    const actor = requireStudioSuperAdmin(req, res);
    if (!actor.ok) return;
    const { coreModules, corePlugins } = collectStudioCoreFiles();
    const projectResources = collectProjectCatalogResources();
    const purity = validateStudioCatalogPurity({
      studioFileNames: [
        ...coreModules.map((m) => path.basename(m.path)),
        ...corePlugins.map((p) => p.id),
      ],
      projectCatalogKinds: Array.from(new Set(projectResources.map((r) => r.kind))),
    });
    const studioCoreIds = new Set([
      ...coreModules.map((m) => m.id.toLowerCase()),
      ...corePlugins.map((p) => p.id.toLowerCase()),
    ]);
    const coreLeakIntoProject = projectResources.filter((r) =>
      studioCoreIds.has(r.id.toLowerCase())
    );
    res.json({
      ok: true,
      domain: 'studio-catalog',
      purityValid: purity.ok && coreLeakIntoProject.length === 0,
      studioCoreCount: coreModules.length + corePlugins.length,
      projectCatalogCount: projectResources.length,
      projectCoreLeakCount: coreLeakIntoProject.length,
      violations: [
        ...purity.violations,
        ...coreLeakIntoProject.map((l) => `Core resource "${l.id}" leaked into Project Catalog.`),
      ],
      checkedAt: new Date().toISOString(),
    });
  });

  // Public read-only aggregate footprint metrics (file counts + byte sizes only;
  // zero source code, zero filesystem paths, zero project data).
  let cachedPublicMetrics: {
    expiresAt: number;
    payload: {
      ok: true;
      domain: 'project-catalog';
      total: number;
      metrics: Array<{
        id: string;
        kind: ProjectCatalogResourceKind;
        fileCount: number;
        totalBytes: number;
        sourceType: 'directory' | 'single-file' | 'catalog-descriptor';
      }>;
    };
  } | null = null;

  app.get('/api/studio/catalogs/metrics', (_req: Request, res: Response) => {
    const now = Date.now();
    if (!cachedPublicMetrics || now >= cachedPublicMetrics.expiresAt) {
      const items = collectProjectCatalogResources();
      cachedPublicMetrics = {
        expiresAt: now + 30_000,
        payload: {
          ok: true,
          domain: 'project-catalog',
          total: items.length,
          metrics: items.map((item) => ({
            id: item.id,
            kind: item.kind,
            fileCount: item.fileCount,
            totalBytes: item.totalBytes,
            sourceType: item.sourceType,
          })),
        },
      };
    }
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.json(cachedPublicMetrics.payload);
  });

  // =========================================================================
  // 2. PROJECT CATALOG API (Independent Repository for Projects ONLY)
  // =========================================================================

  app.get('/api/studio/catalogs/project/overview', (req: Request, res: Response) => {
    const actor = options.authService.resolveRequestActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
      return;
    }
    const items = collectProjectCatalogResources();
    const countsByKind: Record<string, number> = {};
    for (const item of items) {
      countsByKind[item.kind] = (countsByKind[item.kind] ?? 0) + 1;
    }
    res.json({
      ok: true,
      domain: 'project-catalog',
      studioCoreCount: 0,
      totalResources: items.length,
      totalBytes: items.reduce((s, i) => s + i.totalBytes, 0),
      countsByKind,
      structure: PROJECT_CATALOG_STRUCTURE,
    });
  });

  app.get('/api/studio/catalogs/project/resources', (req: Request, res: Response) => {
    const actor = options.authService.resolveRequestActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
      return;
    }
    const kindFilter = typeof req.query.kind === 'string' ? req.query.kind.trim().toLowerCase() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    let items = collectProjectCatalogResources();
    if (kindFilter && kindFilter !== 'all') {
      items = items.filter((item) => item.kind === kindFilter);
    }
    if (q) {
      items = items.filter(
        (item) =>
          item.id.toLowerCase().includes(q) ||
          item.name.toLowerCase().includes(q) ||
          (item.category ?? '').toLowerCase().includes(q) ||
          (item.description ?? '').toLowerCase().includes(q)
      );
    }
    res.json({
      ok: true,
      domain: 'project-catalog',
      total: items.length,
      resources: items,
    });
  });

  app.get('/api/studio/catalogs/project/resources/:kind/:resourceId/source', (req: Request, res: Response) => {
    const actor = options.authService.resolveRequestActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
      return;
    }
    const rawKind = String(req.params.kind ?? '');
    const rawId = String(req.params.resourceId ?? '');
    const policy = validateCatalogInstallRequest({
      projectId: 'preview-check',
      kind: rawKind,
      resourceId: rawId,
    });
    if (!policy.ok) {
      const status = policy.code === 'STUDIO_CORE_PROTECTED' ? 403 : 400;
      res.status(status).json({ error: policy.error, code: policy.code });
      return;
    }
    const resolved = resolveProjectResourceSourceFiles(policy.resourceKind, policy.resourceId);
    if (!resolved.ok) {
      res.status(404).json({ error: resolved.error, code: 'RESOURCE_NOT_FOUND' });
      return;
    }
    const previewFile = typeof req.query.file === 'string' ? req.query.file.trim() : '';
    let preview: { path: string; content: string; truncated: boolean } | null = null;
    if (previewFile) {
      const found = resolved.files.find((f) => f.relPath === previewFile);
      if (found) {
        const sliced = found.content.subarray(0, MAX_PREVIEW_BYTES);
        preview = {
          path: found.relPath,
          content: sliced.toString('utf8'),
          truncated: found.content.length > MAX_PREVIEW_BYTES,
        };
      }
    }
    res.json({
      ok: true,
      domain: 'project-catalog',
      kind: policy.resourceKind,
      id: policy.resourceId,
      name: resolved.name,
      sourcePath: resolved.sourcePath,
      fileCount: resolved.files.length,
      totalBytes: resolved.files.reduce((s, f) => s + f.sizeBytes, 0),
      files: resolved.files.map((f) => ({
        path: f.relPath,
        sizeBytes: f.sizeBytes,
        sha256: f.sha256,
      })),
      preview,
    });
  });

  app.post('/api/studio/catalogs/project/install', jsonParser, (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const projectId = typeof body.projectId === 'string' ? body.projectId.trim() : '';
    const kind = typeof body.kind === 'string' ? body.kind.trim() : '';
    const resourceId = typeof body.resourceId === 'string' ? body.resourceId.trim() : '';
    const targetProjectId =
      typeof body.targetProjectId === 'string' ? body.targetProjectId.trim() : undefined;

    const actor = options.authService.resolveRequestActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
      return;
    }

    const policy = validateCatalogInstallRequest({
      projectId,
      targetProjectId,
      kind,
      resourceId,
    });
    if (!policy.ok) {
      const status =
        policy.code === 'STUDIO_CORE_PROTECTED' || policy.code === 'CROSS_PROJECT_DENIED'
          ? 403
          : 400;
      res.status(status).json({ error: policy.error, code: policy.code });
      return;
    }

    if (!options.projectExists(policy.projectId)) {
      res.status(404).json({ error: 'Target project not found.', code: 'PROJECT_NOT_FOUND' });
      return;
    }
    const auth = options.authorizeProjectPermission(req, res, policy.projectId, 'projects:write');
    if (!auth.ok) return;

    const resolved = resolveProjectResourceSourceFiles(policy.resourceKind, policy.resourceId);
    if (!resolved.ok) {
      res.status(404).json({ error: resolved.error, code: 'RESOURCE_NOT_FOUND' });
      return;
    }

    const dirs = options.storageBridge.resolveProjectDirs(policy.projectId);
    if (!dirs) {
      res.status(400).json({ error: 'Could not resolve isolated project workspace.' });
      return;
    }

    const backup = options.storageBridge.createSafetyBackup(
      policy.projectId,
      auth.actorId,
      `Pre-install ${policy.resourceId}`,
      `Safety snapshot before installing ${policy.resourceKind} "${policy.resourceId}" from Project Catalog.`
    );

    const origins = options.storageBridge.loadOrigins(policy.projectId);
    const originKind = isOriginKind(policy.resourceKind);
    const writtenPaths: string[] = [];
    let totalBytes = 0;

    for (const file of resolved.files) {
      const destRel = `${policy.targetSubpath}/${file.relPath}`;
      const checked = options.storageBridge.resolveWorkspaceFile(policy.projectId, destRel);
      if (!checked.ok) {
        res.status(400).json({ error: checked.error, code: 'FORBIDDEN_DESTINATION' });
        return;
      }
      options.storageBridge.writeFileAtomic(checked.absPath, file.content);
      origins[checked.relPath] = originKind;
      writtenPaths.push(checked.relPath);
      totalBytes += file.sizeBytes;
    }

    options.storageBridge.saveOrigins(policy.projectId, origins);

    const digest = sha256Hex(
      resolved.files.map((f) => `${f.relPath}:${f.sha256}`).join('\n')
    );
    const record: InstalledProjectResourceRecord = {
      id: policy.resourceId,
      kind: policy.resourceKind,
      name: resolved.name,
      sourcePath: resolved.sourcePath,
      installedPath: policy.targetSubpath,
      fileCount: resolved.files.length,
      totalBytes,
      sha256: digest,
      installedAt: new Date().toISOString(),
      installedBy: auth.actorId,
      backupId: backup?.id,
      isolated: true,
    };

    const existing = readInstalledRegistry(options.storageBridge, policy.projectId);
    const next = existing.filter(
      (r) => !(r.id === record.id && r.kind === record.kind)
    );
    next.unshift(record);
    writeInstalledRegistry(options.storageBridge, policy.projectId, next);

    options.storageBridge.appendHistory(policy.projectId, auth.actorId, {
      operation: 'catalog-install',
      summary: `Installed ${policy.resourceKind} "${policy.resourceId}" as an isolated project copy (${writtenPaths.length} files).`,
      filesAdded: writtenPaths,
      filesUpdated: [],
      filesMerged: [],
      filesSkipped: [],
      filesDeleted: [],
      backupId: backup?.id,
    });

    options.logger?.info('Installed Project Catalog resource into isolated project', {
      projectId: policy.projectId,
      kind: policy.resourceKind,
      resourceId: policy.resourceId,
      fileCount: writtenPaths.length,
    });

    res.status(201).json({
      ok: true,
      isolated: true,
      projectId: policy.projectId,
      installed: record,
      writtenFiles: writtenPaths.length,
      backupId: backup?.id,
    });
  });

  // =========================================================================
  // 3. PROJECT-SCOPED INSTALLED RESOURCES API
  // =========================================================================

  app.get(
    '/api/studio/projects/:projectId/source/installed-resources',
    (req: Request, res: Response) => {
      const projectId = String(req.params.projectId ?? '');
      const auth = requireAuthenticatedProject(req, res, projectId, 'projects:read');
      if (!auth.ok) return;
      const resources = readInstalledRegistry(options.storageBridge, projectId);
      res.json({
        ok: true,
        projectId,
        isolated: true,
        total: resources.length,
        resources,
      });
    }
  );

  app.delete(
    '/api/studio/projects/:projectId/source/installed-resources/:kind/:resourceId',
    (req: Request, res: Response) => {
      const projectId = String(req.params.projectId ?? '');
      const auth = requireAuthenticatedProject(req, res, projectId, 'projects:write');
      if (!auth.ok) return;

      const rawKind = String(req.params.kind ?? '');
      const rawId = String(req.params.resourceId ?? '');
      const policy = validateCatalogInstallRequest({
        projectId,
        kind: rawKind,
        resourceId: rawId,
      });
      if (!policy.ok) {
        res.status(400).json({ error: policy.error, code: policy.code });
        return;
      }

      const dirs = options.storageBridge.resolveProjectDirs(projectId);
      if (!dirs) {
        res.status(400).json({ error: 'Invalid project workspace.' });
        return;
      }

      const targetDir = path.resolve(dirs.workspace, policy.targetSubpath);
      if (!targetDir.startsWith(dirs.workspace + path.sep)) {
        res.status(400).json({ error: 'Uninstall target escapes project workspace.' });
        return;
      }

      const backup = options.storageBridge.createSafetyBackup(
        projectId,
        auth.actorId,
        `Pre-remove ${policy.resourceId}`,
        `Safety snapshot before removing isolated ${policy.resourceKind} "${policy.resourceId}".`
      );

      let removed = false;
      if (fs.existsSync(targetDir)) {
        options.storageBridge.assertNoSymlinkInside(dirs.workspace, targetDir);
        fs.rmSync(targetDir, { recursive: true, force: true });
        removed = true;
      }

      const origins = options.storageBridge.loadOrigins(projectId);
      const prefix = `${policy.targetSubpath}/`;
      const deletedPaths: string[] = [];
      for (const key of Object.keys(origins)) {
        if (key.startsWith(prefix)) {
          delete origins[key];
          deletedPaths.push(key);
        }
      }
      options.storageBridge.saveOrigins(projectId, origins);

      const existing = readInstalledRegistry(options.storageBridge, projectId);
      const remaining = existing.filter(
        (r) => !(r.id === policy.resourceId && r.kind === policy.resourceKind)
      );
      writeInstalledRegistry(options.storageBridge, projectId, remaining);

      options.storageBridge.appendHistory(projectId, auth.actorId, {
        operation: 'catalog-uninstall',
        summary: `Removed isolated ${policy.resourceKind} "${policy.resourceId}" from project workspace.`,
        filesAdded: [],
        filesUpdated: [],
        filesMerged: [],
        filesSkipped: [],
        filesDeleted: deletedPaths,
        backupId: backup?.id,
      });

      res.json({
        ok: true,
        projectId,
        removed: removed || deletedPaths.length > 0,
        backupId: backup?.id,
        remaining: remaining.length,
      });
    }
  );

  return {
    routes: [
      'GET /api/studio/catalogs/studio/overview',
      'GET /api/studio/catalogs/studio/files',
      'GET /api/studio/catalogs/studio/validation',
      'GET /api/studio/catalogs/metrics',
      'GET /api/studio/catalogs/project/overview',
      'GET /api/studio/catalogs/project/resources',
      'GET /api/studio/catalogs/project/resources/:kind/:resourceId/source',
      'POST /api/studio/catalogs/project/install',
      'GET /api/studio/projects/:projectId/source/installed-resources',
      'DELETE /api/studio/projects/:projectId/source/installed-resources/:kind/:resourceId',
    ],
  };
}
