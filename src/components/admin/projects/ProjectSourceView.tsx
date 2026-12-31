import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Code2,
  Cpu,
  Download,
  FileCode2,
  FileJson,
  FolderOpen,
  History,
  Layers,
  Lock,
  Palette,
  Plus,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
} from '@/src/valdevra/iconsReact';
import {
  DEFAULT_PROJECT_IMPORT_CONFIG,
  type IntegrationPlan,
  type ProjectImportConfig,
  type ProjectSourceFileInput,
  type SourceConflictStrategy,
} from '@/src/core/projectSourceValidation';
import {
  createProjectSourceBackup,
  deleteProjectSourceBackup,
  deleteProjectSourceFile,
  downloadProjectSourceBackup,
  fetchProjectBlueprints,
  fetchProjectSourceBackups,
  fetchProjectSourceFile,
  fetchProjectSourceFiles,
  fetchProjectSourceHistory,
  fetchProjectSourceOverview,
  fileToBase64,
  importProjectBlueprintJson,
  importProjectExtensionSource,
  importProjectSourceBundle,
  planProjectSourceIntegration,
  renameProjectSourceFile,
  rollbackProjectSourceBackup,
  saveProjectImportConfig,
  saveProjectSourceFile,
  writeProjectSourceBatch,
  type ProjectBlueprintItem,
  type ProjectSourceBackupItem,
  type ProjectSourceFileEntry,
  type ProjectSourceHistoryItem,
  type ProjectSourceOverview,
} from '@/src/core/projectSourceClient';
import {
  getStudioAuthState,
  refreshStudioAuthSession,
  subscribeStudioAuth,
  type StudioAuthSessionState,
} from '@/src/core/studioAuthClient';
import { navigateWithValdevra } from '@/src/core/navigation';
import { cmsRoutes } from '@/src/core/routes';
import { useValdevraStore } from '@/src/core/store';
import { ProjectReconstructionTab } from './ProjectReconstructionTab';
import { StudioAuthPanel } from '../StudioAuthPanel';

export type ProjectSourceTab =
  | 'files'
  | 'reconstruct'
  | 'writer'
  | 'blueprints'
  | 'plugins'
  | 'themes'
  | 'integrate'
  | 'backups';

interface ProjectSourceViewProps {
  projectId: string;
  initialTab?: ProjectSourceTab;
}

const VALID_TABS: readonly { id: ProjectSourceTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'files', label: 'Files & Editor', icon: FileCode2 },
  { id: 'reconstruct', label: 'Reconstruction Engine', icon: Cpu },
  { id: 'writer', label: 'Source Writer', icon: Code2 },
  { id: 'blueprints', label: 'Blueprints (JSON)', icon: FileJson },
  { id: 'plugins', label: 'Plugin Importer', icon: Puzzle },
  { id: 'themes', label: 'Theme Importer', icon: Palette },
  { id: 'integrate', label: 'Complete Source & Integrate', icon: Layers },
  { id: 'backups', label: 'Backups & History', icon: History },
];

const SCAFFOLD_TEMPLATES: Record<string, { label: string; defaultPath: string; content: string }> = {
  component: {
    label: 'React Component',
    defaultPath: 'src/components/FeatureCard.tsx',
    content: `import React from 'react';\n\nexport interface FeatureCardProps {\n  title: string;\n  description: string;\n}\n\nexport function FeatureCard({ title, description }: FeatureCardProps) {\n  return (\n    <section className="rounded-xl border border-slate-200 p-5">\n      <h2 className="text-lg font-semibold">{title}</h2>\n      <p className="mt-1 text-sm text-slate-600">{description}</p>\n    </section>\n  );\n}\n`,
  },
  plugin: {
    label: 'Plugin Skeleton',
    defaultPath: 'plugins/custom-feature/index.ts',
    content: `export const manifest = {\n  id: 'custom-feature',\n  name: 'Custom Feature Plugin',\n  version: '1.0.0',\n  description: 'Project-scoped ValdevraCMS plugin module.',\n};\n\nexport function register() {\n  return {\n    id: manifest.id,\n    hooks: {},\n  };\n}\n`,
  },
  theme: {
    label: 'Theme Config Skeleton',
    defaultPath: 'themes/custom-theme/theme.json',
    content: `{\n  "id": "custom-theme",\n  "name": "Custom Project Theme",\n  "version": "1.0.0",\n  "tokens": {\n    "primary": "#0f172a",\n    "accent": "#2563eb"\n  }\n}\n`,
  },
  api: {
    label: 'Route Handler',
    defaultPath: 'src/routes/hello.ts',
    content: `export async function handleHello() {\n  return {\n    ok: true,\n    message: 'Hello from this isolated project workspace.',\n  };\n}\n`,
  },
  packageJson: {
    label: 'package.json Fragment',
    defaultPath: 'package.json',
    content: `{\n  "name": "project-app",\n  "private": true,\n  "version": "0.1.0",\n  "dependencies": {\n    "zod": "^3.24.0"\n  }\n}\n`,
  },
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getActionTone(action: string): string {
  if (action === 'add') return 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800';
  if (action === 'update') return 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800';
  if (action === 'merge-json') return 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800';
  if (action === 'protected-skip' || action === 'conflict-skip') return 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700';
  return 'text-slate-500 dark:text-slate-400 bg-transparent border-slate-200 dark:border-slate-800';
}

export function ProjectSourceView({ projectId, initialTab = 'files' }: ProjectSourceViewProps) {
  const { snapshot } = useValdevraStore();
  const project = (snapshot?.projects ?? []).find((p) => p.id === projectId);

  const [auth, setAuth] = useState<StudioAuthSessionState>(getStudioAuthState());
  const [tab, setTab] = useState<ProjectSourceTab>(initialTab);
  const [overview, setOverview] = useState<ProjectSourceOverview | null>(null);
  const [files, setFiles] = useState<ProjectSourceFileEntry[]>([]);
  const [blueprints, setBlueprints] = useState<ProjectBlueprintItem[]>([]);
  const [backups, setBackups] = useState<ProjectSourceBackupItem[]>([]);
  const [history, setHistory] = useState<ProjectSourceHistoryItem[]>([]);
  const [config, setConfig] = useState<ProjectImportConfig>(DEFAULT_PROJECT_IMPORT_CONFIG);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Files & Editor state
  const [fileFilter, setFileFilter] = useState('');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [editorContent, setEditorContent] = useState('');
  const [editorEncoding, setEditorEncoding] = useState<'utf8' | 'base64'>('utf8');
  const [editorSha, setEditorSha] = useState<string | undefined>(undefined);
  const [editorDirty, setEditorDirty] = useState(false);
  const [newFilePath, setNewFilePath] = useState('');
  const [renameTarget, setRenameTarget] = useState('');
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);

  // Source Writer state
  const [writerPath, setWriterPath] = useState('src/components/FeatureCard.tsx');
  const [writerContent, setWriterContent] = useState(SCAFFOLD_TEMPLATES.component.content);
  const [writerStrategy, setWriterStrategy] = useState<SourceConflictStrategy>('preserve-existing');
  const [writerSummary, setWriterSummary] = useState('');

  // Blueprint JSON Import state
  const [bpJsonText, setBpJsonText] = useState(
    JSON.stringify(
      {
        id: 'project-starter',
        name: 'Project Starter Blueprint',
        version: '1.0.0',
        category: 'Custom',
        description: 'Project-only JSON blueprint with starter source files.',
        dependencies: { zod: '^3.24.0' },
        sourceFiles: [
          {
            path: 'src/starter/index.ts',
            content: "export const starterReady = true;\n",
          },
        ],
      },
      null,
      2
    )
  );
  const [bpWriteStarter, setBpWriteStarter] = useState(true);
  const [bpStrategy, setBpStrategy] = useState<SourceConflictStrategy>('preserve-existing');

  // Plugin / Theme Importer state
  const [pluginManifestJson, setPluginManifestJson] = useState(
    JSON.stringify(
      {
        id: 'my-project-plugin',
        name: 'My Project Plugin',
        version: '1.0.0',
        description: 'Imported solely into this project source directory.',
        dependencies: {},
      },
      null,
      2
    )
  );
  const [pluginFilesJson, setPluginFilesJson] = useState(
    JSON.stringify(
      [
        {
          path: 'index.ts',
          content: "export function init() { return { active: true }; }\n",
        },
      ],
      null,
      2
    )
  );
  const [pluginTarFile, setPluginTarFile] = useState<File | null>(null);

  const [themeManifestJson, setThemeManifestJson] = useState(
    JSON.stringify(
      {
        id: 'my-project-theme',
        name: 'My Project Theme',
        version: '1.0.0',
        description: 'Imported solely into this project source directory.',
      },
      null,
      2
    )
  );
  const [themeFilesJson, setThemeFilesJson] = useState(
    JSON.stringify(
      [
        {
          path: 'styles.css',
          content: ":root { --theme-accent: #0f172a; }\n",
        },
      ],
      null,
      2
    )
  );
  const [themeTarFile, setThemeTarFile] = useState<File | null>(null);

  // Complete Source & Integration state
  const [bundleFilesJson, setBundleFilesJson] = useState(
    JSON.stringify(
      [
        { path: 'src/feature/banner.tsx', content: 'export const Banner = () => null;\n' },
        { path: 'package.json', content: '{"dependencies":{"date-fns":"^4.1.0"}}\n' },
      ],
      null,
      2
    )
  );
  const [bundleTarFile, setBundleTarFile] = useState<File | null>(null);
  const [bundleStrategy, setBundleStrategy] = useState<SourceConflictStrategy>('preserve-existing');
  const [bundleMergeDeps, setBundleMergeDeps] = useState(true);
  const [bundleLabel, setBundleLabel] = useState('');
  const [integrationPlan, setIntegrationPlan] = useState<IntegrationPlan | null>(null);
  const [protectedPathsText, setProtectedPathsText] = useState(
    DEFAULT_PROJECT_IMPORT_CONFIG.protectedPaths.join(', ')
  );

  // Backup state
  const [backupLabel, setBackupLabel] = useState('');
  const [confirmRollbackId, setConfirmRollbackId] = useState<string | null>(null);
  const [confirmDeleteBackupId, setConfirmDeleteBackupId] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeStudioAuth(setAuth);
    void refreshStudioAuthSession();
    return unsub;
  }, []);

  const loadAll = useCallback(async () => {
    if (!auth.authenticated) return;
    setBusy(true);
    const [ovRes, filesRes, bpRes, bkRes, histRes] = await Promise.all([
      fetchProjectSourceOverview(projectId),
      fetchProjectSourceFiles(projectId),
      fetchProjectBlueprints(projectId),
      fetchProjectSourceBackups(projectId),
      fetchProjectSourceHistory(projectId),
    ]);
    setBusy(false);

    if (ovRes.ok) {
      setOverview(ovRes);
      setConfig(ovRes.config);
      setWriterStrategy(ovRes.config.defaultConflictStrategy);
      setBpStrategy(ovRes.config.defaultConflictStrategy);
      setBundleStrategy(ovRes.config.defaultConflictStrategy);
      setBundleMergeDeps(ovRes.config.mergePackageJsonDeps);
      setProtectedPathsText(ovRes.config.protectedPaths.join(', '));
    } else {
      setStatusMsg({ kind: 'err', text: ovRes.error });
    }
    if (filesRes.ok) setFiles(filesRes.files);
    if (bpRes.ok) setBlueprints(bpRes.blueprints);
    if (bkRes.ok) setBackups(bkRes.backups);
    if (histRes.ok) setHistory(histRes.history);
  }, [auth.authenticated, projectId]);

  useEffect(() => {
    if (!auth.authenticated) return;
    let cancelled = false;
    const run = async () => {
      const [ovRes, filesRes, bpRes, bkRes, histRes] = await Promise.all([
        fetchProjectSourceOverview(projectId),
        fetchProjectSourceFiles(projectId),
        fetchProjectBlueprints(projectId),
        fetchProjectSourceBackups(projectId),
        fetchProjectSourceHistory(projectId),
      ]);
      if (cancelled) return;
      if (ovRes.ok) {
        setOverview(ovRes);
        setConfig(ovRes.config);
        setWriterStrategy(ovRes.config.defaultConflictStrategy);
        setBpStrategy(ovRes.config.defaultConflictStrategy);
        setBundleStrategy(ovRes.config.defaultConflictStrategy);
        setBundleMergeDeps(ovRes.config.mergePackageJsonDeps);
        setProtectedPathsText(ovRes.config.protectedPaths.join(', '));
      } else {
        setStatusMsg({ kind: 'err', text: ovRes.error });
      }
      if (filesRes.ok) setFiles(filesRes.files);
      if (bpRes.ok) setBlueprints(bpRes.blueprints);
      if (bkRes.ok) setBackups(bkRes.backups);
      if (histRes.ok) setHistory(histRes.history);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [auth.authenticated, projectId]);

  const filteredFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    return q ? files.filter((f) => f.path.toLowerCase().includes(q)) : files;
  }, [fileFilter, files]);

  const openFile = async (relPath: string) => {
    setStatusMsg(null);
    const res = await fetchProjectSourceFile(projectId, relPath);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error });
      return;
    }
    setSelectedPath(res.file.path);
    setEditorContent(res.file.content);
    setEditorEncoding(res.file.encoding === 'base64' ? 'base64' : 'utf8');
    setEditorSha(res.file.sha256);
    setRenameTarget(res.file.path);
    setEditorDirty(false);
    setConfirmDeletePath(null);
  };

  const handleSaveFile = async () => {
    if (!selectedPath || editorEncoding === 'base64') return;
    setBusy(true);
    setStatusMsg(null);
    const res = await saveProjectSourceFile(projectId, {
      path: selectedPath,
      content: editorContent,
      expectedSha256: editorSha,
      origin: 'manual',
    });
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error });
      return;
    }
    setEditorSha(res.file.sha256);
    setEditorDirty(false);
    setStatusMsg({ kind: 'ok', text: `Saved ${res.file.path} (${res.file.sha256.slice(0, 10)}).` });
    await loadAll();
  };

  const handleCreateFile = async () => {
    const target = newFilePath.trim();
    if (!target) return;
    setBusy(true);
    setStatusMsg(null);
    const res = await saveProjectSourceFile(projectId, {
      path: target,
      content: '',
      origin: 'manual',
    });
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error });
      return;
    }
    setNewFilePath('');
    await loadAll();
    await openFile(res.file.path);
    setStatusMsg({ kind: 'ok', text: `Created ${res.file.path} inside project workspace.` });
  };

  const handleRenameFile = async () => {
    if (!selectedPath || !renameTarget.trim() || renameTarget.trim() === selectedPath) return;
    setBusy(true);
    setStatusMsg(null);
    const res = await renameProjectSourceFile(projectId, selectedPath, renameTarget.trim());
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error });
      return;
    }
    setSelectedPath(res.toPath);
    setRenameTarget(res.toPath);
    setStatusMsg({ kind: 'ok', text: `Moved ${res.fromPath} → ${res.toPath}.` });
    await loadAll();
  };

  const handleDeleteFile = async (relPath: string) => {
    setBusy(true);
    setStatusMsg(null);
    const res = await deleteProjectSourceFile(projectId, relPath);
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error });
      return;
    }
    setConfirmDeletePath(null);
    if (selectedPath === relPath) {
      setSelectedPath(null);
      setEditorContent('');
      setEditorEncoding('utf8');
      setEditorSha(undefined);
      setEditorDirty(false);
    }
    setStatusMsg({
      kind: 'ok',
      text: `Deleted ${relPath}.${res.backupId ? ` Safety backup: ${res.backupId}.` : ''}`,
    });
    await loadAll();
  };

  const handleWriterSubmit = async () => {
    setBusy(true);
    setStatusMsg(null);
    const res = await writeProjectSourceBatch(projectId, {
      files: [{ path: writerPath.trim(), content: writerContent }],
      strategy: writerStrategy,
      summary: writerSummary.trim() || `Source writer wrote ${writerPath.trim()}`,
    });
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error });
      return;
    }
    setStatusMsg({
      kind: 'ok',
      text: `Applied: ${res.filesAdded.length} added, ${res.filesUpdated.length} updated, ${res.filesMerged.length} merged, ${res.filesSkipped.length} skipped.${res.backupId ? ` Backup: ${res.backupId}` : ''}`,
    });
    await loadAll();
  };

  const handleImportBlueprint = async () => {
    setBusy(true);
    setStatusMsg(null);
    const res = await importProjectBlueprintJson(projectId, {
      blueprintJson: bpJsonText,
      strategy: bpStrategy,
      writeStarterFiles: bpWriteStarter,
    });
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error });
      return;
    }
    const addedCount = res.applied?.filesAdded.length ?? 0;
    const skippedCount = res.applied?.filesSkipped.length ?? 0;
    setStatusMsg({
      kind: 'ok',
      text: `Imported project blueprint "${res.blueprint.name}" (${res.blueprint.id}). ${addedCount} file(s) added, ${skippedCount} preserved/skipped.`,
    });
    await loadAll();
  };

  const handleExtensionImport = async (kind: 'plugin' | 'theme') => {
    setBusy(true);
    setStatusMsg(null);
    const tarFile = kind === 'plugin' ? pluginTarFile : themeTarFile;
    let payload: {
      manifest?: Record<string, unknown>;
      files?: ProjectSourceFileInput[];
      tarballBase64?: string;
      strategy?: SourceConflictStrategy;
    };

    if (tarFile) {
      const b64 = await fileToBase64(tarFile);
      payload = { tarballBase64: b64, strategy: config.defaultConflictStrategy };
    } else {
      try {
        const mf = JSON.parse(kind === 'plugin' ? pluginManifestJson : themeManifestJson) as Record<string, unknown>;
        const filesArr = JSON.parse(kind === 'plugin' ? pluginFilesJson : themeFilesJson) as ProjectSourceFileInput[];
        payload = { manifest: mf, files: filesArr, strategy: config.defaultConflictStrategy };
      } catch {
        setBusy(false);
        setStatusMsg({ kind: 'err', text: 'Invalid JSON in manifest or files array.' });
        return;
      }
    }

    const res = await importProjectExtensionSource(projectId, kind, payload);
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error });
      return;
    }
    if (kind === 'plugin') setPluginTarFile(null);
    else setThemeTarFile(null);
    setStatusMsg({
      kind: 'ok',
      text: `Imported ${kind} "${res.name}" v${res.version} into ${res.targetDir}/ (${res.applied.filesAdded.length} added, ${res.applied.filesSkipped.length} preserved).${
        res.lifecycleScriptsDetected.length > 0
          ? ` Lifecycle scripts flagged & NOT executed: ${res.lifecycleScriptsDetected.join(', ')}.`
          : ''
      }`,
    });
    await loadAll();
  };

  const buildBundlePayload = async () => {
    if (bundleTarFile) {
      return {
        tarballBase64: await fileToBase64(bundleTarFile),
        strategy: bundleStrategy,
        mergePackageJsonDeps: bundleMergeDeps,
        label: bundleLabel.trim() || bundleTarFile.name,
      };
    }
    const parsedFiles = JSON.parse(bundleFilesJson) as ProjectSourceFileInput[];
    return {
      files: parsedFiles,
      strategy: bundleStrategy,
      mergePackageJsonDeps: bundleMergeDeps,
      label: bundleLabel.trim() || undefined,
    };
  };

  const handlePreviewPlan = async () => {
    setBusy(true);
    setStatusMsg(null);
    let payload;
    try {
      payload = await buildBundlePayload();
    } catch {
      setBusy(false);
      setStatusMsg({ kind: 'err', text: 'Invalid JSON in bundle files payload.' });
      return;
    }
    const res = await planProjectSourceIntegration(projectId, payload);
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error });
      return;
    }
    setIntegrationPlan(res.plan);
    setStatusMsg({
      kind: 'ok',
      text: `Dry-run plan ready: ${res.plan.summary.addCount} add, ${res.plan.summary.mergeCount} merge, ${res.plan.summary.updateCount} update, ${res.plan.summary.conflictSkipCount} preserved/conflict, ${res.plan.summary.protectedSkipCount} protected.`,
    });
  };

  const handleApplyBundle = async () => {
    setBusy(true);
    setStatusMsg(null);
    let payload;
    try {
      payload = await buildBundlePayload();
    } catch {
      setBusy(false);
      setStatusMsg({ kind: 'err', text: 'Invalid JSON in bundle files payload.' });
      return;
    }
    const res = await importProjectSourceBundle(projectId, payload);
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error });
      if (res.plan) setIntegrationPlan(res.plan);
      return;
    }
    setBundleTarFile(null);
    setIntegrationPlan(null);
    setStatusMsg({
      kind: 'ok',
      text: `Integration complete: ${res.filesAdded.length} added, ${res.filesMerged.length} merged, ${res.filesUpdated.length} updated, ${res.filesSkipped.length} preserved/skipped.${res.backupId ? ` Safety backup: ${res.backupId}` : ''}`,
    });
    await loadAll();
  };

  const handleSaveConfig = async () => {
    setBusy(true);
    setStatusMsg(null);
    const protectedList = protectedPathsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await saveProjectImportConfig(projectId, {
      ...config,
      protectedPaths: protectedList,
    });
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error });
      return;
    }
    setConfig(res.config);
    setStatusMsg({ kind: 'ok', text: 'Saved project-independent import configuration.' });
    await loadAll();
  };

  const handleCreateBackup = async () => {
    setBusy(true);
    setStatusMsg(null);
    const res = await createProjectSourceBackup(projectId, backupLabel.trim() || undefined);
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error });
      return;
    }
    setBackupLabel('');
    setStatusMsg({
      kind: 'ok',
      text: `Created backup "${res.backup.label}" (${res.backup.fileCount} files, SHA-256 ${res.backup.sha256.slice(0, 12)}).`,
    });
    await loadAll();
  };

  const handleRollback = async (backupId: string) => {
    setBusy(true);
    setStatusMsg(null);
    const res = await rollbackProjectSourceBackup(projectId, backupId);
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error });
      return;
    }
    setConfirmRollbackId(null);
    setStatusMsg({
      kind: 'ok',
      text: `Rolled back to ${res.restoredBackupId}. Safety snapshot created: ${res.safetyBackupId}. (${res.filesAdded.length} restored, ${res.filesUpdated.length} reverted, ${res.filesDeleted.length} removed.)`,
    });
    await loadAll();
  };

  const handleDeleteBackup = async (backupId: string) => {
    setBusy(true);
    setStatusMsg(null);
    const res = await deleteProjectSourceBackup(projectId, backupId);
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error });
      return;
    }
    setConfirmDeleteBackupId(null);
    setStatusMsg({ kind: 'ok', text: `Deleted backup ${res.deleted}.` });
    await loadAll();
  };

  const handleUploadJsonInto = (file: File | null, setter: (val: string) => void) => {
    if (!file) return;
    void file.text().then((text) => setter(text));
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <button
            type="button"
            onClick={() => navigateWithValdevra(cmsRoutes.project(projectId))}
            className="inline-flex items-center gap-1 text-xs font-medium opacity-70 hover:opacity-100 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {project?.name ?? projectId}
          </button>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Source &amp; Imports</h1>
            <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              <Lock className="h-3 w-3" />
              Project-Only: {project?.slug ?? projectId}
            </span>
          </div>
          <p className="mt-0.5 text-xs opacity-70">
            Author, import, integrate, edit, and roll back source files strictly inside{' '}
            <code className="font-mono">projects/{projectId}/workspace</code>. Zero writes touch Valdevra Studio or other projects.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={busy || !auth.authenticated}
          className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Auth Gate */}
      {!auth.authenticated ? (
        <StudioAuthPanel
          title="Sign in to manage project source code"
        />
      ) : (
        <>
          {/* Overview Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Source Files', value: overview?.stats.fileCount ?? 0 },
              { label: 'Workspace Size', value: formatBytes(overview?.stats.totalBytes ?? 0) },
              { label: 'Plugin Sources', value: overview?.stats.pluginSourceCount ?? 0 },
              { label: 'Theme Sources', value: overview?.stats.themeSourceCount ?? 0 },
              { label: 'JSON Blueprints', value: overview?.stats.blueprintCount ?? 0 },
              { label: 'Source Backups', value: overview?.stats.backupCount ?? 0 },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border px-3.5 py-3"
                style={{
                  borderColor: 'var(--dash-border, #e2e8f0)',
                  backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                }}
              >
                <p className="text-[11px] font-medium opacity-60">{item.label}</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums">{item.value}</p>
              </div>
            ))}
          </div>

          {/* Status banner */}
          {statusMsg ? (
            <div
              role="status"
              className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                statusMsg.kind === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
              }`}
            >
              {statusMsg.kind === 'ok' ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          ) : null}

          {/* Tabs */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {VALID_TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setStatusMsg(null);
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                  style={
                    !active
                      ? {
                          borderColor: 'var(--dash-border, #e2e8f0)',
                          backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                        }
                      : undefined
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: FILES & EDITOR */}
          {tab === 'files' && (
            <div className="grid gap-4 lg:grid-cols-12">
              <section
                className="rounded-xl border p-4 space-y-3 lg:col-span-4"
                style={{
                  borderColor: 'var(--dash-border, #e2e8f0)',
                  backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                }}
              >
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newFilePath}
                    onChange={(e) => setNewFilePath(e.target.value)}
                    placeholder="src/new-file.ts"
                    aria-label="New source file path"
                    className="min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 font-mono text-xs"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  />
                  <button
                    type="button"
                    onClick={() => void handleCreateFile()}
                    disabled={!newFilePath.trim() || busy}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900 disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New
                  </button>
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 opacity-45" />
                  <input
                    type="text"
                    value={fileFilter}
                    onChange={(e) => setFileFilter(e.target.value)}
                    placeholder="Filter workspace files..."
                    aria-label="Filter workspace files"
                    className="w-full rounded-lg border pl-8 pr-2.5 py-1.5 text-xs"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  />
                </div>
                <div className="max-h-[420px] space-y-1 overflow-y-auto pr-1">
                  {filteredFiles.length === 0 ? (
                    <p className="py-6 text-center text-xs opacity-60">
                      No source files yet. Use Source Writer, Blueprints, or Importers to populate this project.
                    </p>
                  ) : (
                    filteredFiles.map((f) => (
                      <button
                        key={f.path}
                        type="button"
                        onClick={() => void openFile(f.path)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                          selectedPath === f.path
                            ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                            : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-mono font-medium">{f.path}</p>
                          <p className="text-[10px] opacity-60">
                            {formatBytes(f.sizeBytes)} · {f.origin}
                          </p>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </section>

              <section
                className="rounded-xl border p-4 space-y-3 lg:col-span-8"
                style={{
                  borderColor: 'var(--dash-border, #e2e8f0)',
                  backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                }}
              >
                {selectedPath ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <input
                          type="text"
                          value={renameTarget}
                          onChange={(e) => setRenameTarget(e.target.value)}
                          aria-label="Rename or move file path"
                          className="min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 font-mono text-xs"
                          style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                        />
                        {renameTarget.trim() !== selectedPath && (
                          <button
                            type="button"
                            onClick={() => void handleRenameFile()}
                            disabled={busy}
                            className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                            style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                          >
                            Move
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveFile()}
                          disabled={busy || !editorDirty || editorEncoding === 'base64'}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 cursor-pointer"
                        >
                          <Save className="h-3.5 w-3.5" />
                          Save
                        </button>
                        {confirmDeletePath === selectedPath ? (
                          <button
                            type="button"
                            onClick={() => void handleDeleteFile(selectedPath)}
                            className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                          >
                            Confirm Delete
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePath(selectedPath)}
                            aria-label={`Delete ${selectedPath}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                    {editorEncoding === 'base64' && (
                      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                        Binary asset (read-only Base64 preview). Use Reconstruction or Backups to replace or restore this file without corrupting it.
                      </p>
                    )}
                    <textarea
                      rows={18}
                      value={editorContent}
                      readOnly={editorEncoding === 'base64'}
                      onChange={(e) => {
                        if (editorEncoding === 'base64') return;
                        setEditorContent(e.target.value);
                        setEditorDirty(true);
                      }}
                      aria-label={`Code editor for ${selectedPath}`}
                      spellCheck={false}
                      className="w-full rounded-lg border p-3 font-mono text-xs leading-relaxed outline-none focus:ring-2 focus:ring-indigo-500/30"
                      style={{
                        borderColor: 'var(--dash-border, #cbd5e1)',
                        backgroundColor: 'var(--dash-card-bg, #f8fafc)',
                      }}
                    />
                    <p className="font-mono text-[10px] opacity-60">
                      SHA-256: {editorSha ?? 'new'} · {editorEncoding} {editorDirty ? '· Unsaved changes' : '· Clean'}
                    </p>
                  </>
                ) : (
                  <div className="flex h-72 flex-col items-center justify-center text-center text-xs opacity-60">
                    <FolderOpen className="mb-2 h-6 w-6 opacity-50" />
                    <p>Select a file from the left tree or create a new file to start editing.</p>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: SOURCE CODE WRITER */}
          {tab === 'writer' && (
            <section
              className="rounded-xl border p-5 space-y-4"
              style={{
                borderColor: 'var(--dash-border, #e2e8f0)',
                backgroundColor: 'var(--dash-surface-bg, #ffffff)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">Source Code Writer</h2>
                  <p className="text-xs opacity-70">
                    Write or scaffold new files directly into this project&apos;s workspace with automatic conflict checks and backup snapshots.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(SCAFFOLD_TEMPLATES).map(([key, tpl]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setWriterPath(tpl.defaultPath);
                        setWriterContent(tpl.content);
                      }}
                      className="rounded-md border px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-xs sm:col-span-2">
                  <span className="font-semibold">Destination Path (relative to project workspace)</span>
                  <input
                    type="text"
                    value={writerPath}
                    onChange={(e) => setWriterPath(e.target.value)}
                    className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-xs"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  />
                </label>
                <label className="text-xs">
                  <span className="font-semibold">Conflict Policy</span>
                  <select
                    value={writerStrategy}
                    onChange={(e) => setWriterStrategy(e.target.value as SourceConflictStrategy)}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-xs"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  >
                    <option value="preserve-existing">Preserve existing</option>
                    <option value="overwrite-changed">Overwrite (auto-backup)</option>
                    <option value="fail-on-conflict">Fail on conflict</option>
                  </select>
                </label>
              </div>
              <label className="block text-xs">
                <span className="font-semibold">Source Code Content</span>
                <textarea
                  rows={14}
                  value={writerContent}
                  onChange={(e) => setWriterContent(e.target.value)}
                  spellCheck={false}
                  className="mt-1 w-full rounded-lg border p-3 font-mono text-xs"
                  style={{
                    borderColor: 'var(--dash-border, #cbd5e1)',
                    backgroundColor: 'var(--dash-card-bg, #f8fafc)',
                  }}
                />
              </label>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  value={writerSummary}
                  onChange={(e) => setWriterSummary(e.target.value)}
                  placeholder="Optional changelog note..."
                  className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-xs"
                  style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                />
                <button
                  type="button"
                  onClick={() => void handleWriterSubmit()}
                  disabled={busy || !writerPath.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900 disabled:opacity-45 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  Write to Project Workspace
                </button>
              </div>
            </section>
          )}

          {/* TAB 3: PROJECT-ONLY BLUEPRINTS (JSON) */}
          {tab === 'blueprints' && (
            <div className="grid gap-4 lg:grid-cols-12">
              <section
                className="rounded-xl border p-5 space-y-4 lg:col-span-7"
                style={{
                  borderColor: 'var(--dash-border, #e2e8f0)',
                  backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold">Import Blueprint (JSON)</h2>
                    <p className="text-xs opacity-70">
                      Stored exclusively inside this project. Never added to the global Studio blueprint registry.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer" style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}>
                    <Upload className="h-3.5 w-3.5" />
                    Load .json
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(e) => handleUploadJsonInto(e.target.files?.[0] ?? null, setBpJsonText)}
                    />
                  </label>
                </div>
                <textarea
                  rows={14}
                  value={bpJsonText}
                  onChange={(e) => setBpJsonText(e.target.value)}
                  spellCheck={false}
                  aria-label="Blueprint JSON payload"
                  className="w-full rounded-lg border p-3 font-mono text-xs"
                  style={{
                    borderColor: 'var(--dash-border, #cbd5e1)',
                    backgroundColor: 'var(--dash-card-bg, #f8fafc)',
                  }}
                />
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bpWriteStarter}
                        onChange={(e) => setBpWriteStarter(e.target.checked)}
                      />
                      Write starter source files into workspace
                    </label>
                    <select
                      value={bpStrategy}
                      onChange={(e) => setBpStrategy(e.target.value as SourceConflictStrategy)}
                      className="rounded-lg border px-2.5 py-1.5 text-xs"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                    >
                      <option value="preserve-existing">Preserve existing</option>
                      <option value="overwrite-changed">Overwrite (auto-backup)</option>
                      <option value="fail-on-conflict">Fail on conflict</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleImportBlueprint()}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900 disabled:opacity-45 cursor-pointer"
                  >
                    <FileJson className="h-3.5 w-3.5" />
                    Import Blueprint into Project
                  </button>
                </div>
              </section>

              <section
                className="rounded-xl border p-5 space-y-3 lg:col-span-5"
                style={{
                  borderColor: 'var(--dash-border, #e2e8f0)',
                  backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                }}
              >
                <h2 className="text-base font-bold">Project Imported Blueprints ({blueprints.length})</h2>
                {blueprints.length === 0 ? (
                  <p className="py-6 text-xs opacity-60">No blueprints imported into this project yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {blueprints.map((bp) => (
                      <div
                        key={bp.id}
                        className="rounded-lg border p-3 text-xs space-y-1"
                        style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold">{bp.name}</span>
                          <span className="font-mono text-[10px] opacity-60">v{bp.version}</span>
                        </div>
                        <p className="font-mono text-[10px] opacity-60">{bp.id} · {bp.category}</p>
                        {bp.description ? <p className="opacity-75">{bp.description}</p> : null}
                        <p className="text-[10px] opacity-60">
                          {bp.sourceFileCount} starter file(s) · {new Date(bp.importedAt).toLocaleString()}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 4: PLUGIN SOURCE IMPORTER */}
          {tab === 'plugins' && (
            <section
              className="rounded-xl border p-5 space-y-4"
              style={{
                borderColor: 'var(--dash-border, #e2e8f0)',
                backgroundColor: 'var(--dash-surface-bg, #ffffff)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">Plugin Source Importer</h2>
                  <p className="text-xs opacity-70">
                    Writes strictly to <code className="font-mono">plugins/&lt;pluginId&gt;/</code> inside this project. Lifecycle scripts are flagged and never executed.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer" style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}>
                  <Upload className="h-3.5 w-3.5" />
                  {pluginTarFile ? pluginTarFile.name : 'Upload .tgz Archive'}
                  <input
                    type="file"
                    accept=".tgz,.tar.gz,application/gzip"
                    className="hidden"
                    onChange={(e) => setPluginTarFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
              {!pluginTarFile && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <label className="block text-xs">
                    <span className="font-semibold">Plugin Manifest (JSON)</span>
                    <textarea
                      rows={10}
                      value={pluginManifestJson}
                      onChange={(e) => setPluginManifestJson(e.target.value)}
                      spellCheck={false}
                      className="mt-1 w-full rounded-lg border p-3 font-mono text-xs"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)', backgroundColor: 'var(--dash-card-bg, #f8fafc)' }}
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-semibold">Source Files Array (JSON)</span>
                    <textarea
                      rows={10}
                      value={pluginFilesJson}
                      onChange={(e) => setPluginFilesJson(e.target.value)}
                      spellCheck={false}
                      className="mt-1 w-full rounded-lg border p-3 font-mono text-xs"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)', backgroundColor: 'var(--dash-card-bg, #f8fafc)' }}
                    />
                  </label>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs opacity-65">
                  Existing project plugin sources: {overview?.pluginIds.length ? overview.pluginIds.join(', ') : 'none yet'}
                </p>
                <div className="flex gap-2">
                  {pluginTarFile ? (
                    <button
                      type="button"
                      onClick={() => setPluginTarFile(null)}
                      className="rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                    >
                      Clear Archive
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void handleExtensionImport('plugin')}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900 disabled:opacity-45 cursor-pointer"
                  >
                    <Puzzle className="h-3.5 w-3.5" />
                    Import Plugin Source
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* TAB 5: THEME SOURCE IMPORTER */}
          {tab === 'themes' && (
            <section
              className="rounded-xl border p-5 space-y-4"
              style={{
                borderColor: 'var(--dash-border, #e2e8f0)',
                backgroundColor: 'var(--dash-surface-bg, #ffffff)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">Theme Source Importer</h2>
                  <p className="text-xs opacity-70">
                    Writes strictly to <code className="font-mono">themes/&lt;themeId&gt;/</code> inside this project without modifying global themes.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer" style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}>
                  <Upload className="h-3.5 w-3.5" />
                  {themeTarFile ? themeTarFile.name : 'Upload .tgz Archive'}
                  <input
                    type="file"
                    accept=".tgz,.tar.gz,application/gzip"
                    className="hidden"
                    onChange={(e) => setThemeTarFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
              {!themeTarFile && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <label className="block text-xs">
                    <span className="font-semibold">Theme Manifest (JSON)</span>
                    <textarea
                      rows={10}
                      value={themeManifestJson}
                      onChange={(e) => setThemeManifestJson(e.target.value)}
                      spellCheck={false}
                      className="mt-1 w-full rounded-lg border p-3 font-mono text-xs"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)', backgroundColor: 'var(--dash-card-bg, #f8fafc)' }}
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-semibold">Source Files Array (JSON)</span>
                    <textarea
                      rows={10}
                      value={themeFilesJson}
                      onChange={(e) => setThemeFilesJson(e.target.value)}
                      spellCheck={false}
                      className="mt-1 w-full rounded-lg border p-3 font-mono text-xs"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)', backgroundColor: 'var(--dash-card-bg, #f8fafc)' }}
                    />
                  </label>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs opacity-65">
                  Existing project theme sources: {overview?.themeIds.length ? overview.themeIds.join(', ') : 'none yet'}
                </p>
                <div className="flex gap-2">
                  {themeTarFile ? (
                    <button
                      type="button"
                      onClick={() => setThemeTarFile(null)}
                      className="rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                    >
                      Clear Archive
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void handleExtensionImport('theme')}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900 disabled:opacity-45 cursor-pointer"
                  >
                    <Palette className="h-3.5 w-3.5" />
                    Import Theme Source
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* TAB 6: COMPLETE SOURCE IMPORTER & INTEGRATION */}
          {tab === 'integrate' && (
            <div className="space-y-4">
              <section
                className="rounded-xl border p-5 space-y-4"
                style={{
                  borderColor: 'var(--dash-border, #e2e8f0)',
                  backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold">Complete Source Importer &amp; Integration</h2>
                    <p className="text-xs opacity-70">
                      Preview how incoming files integrate with existing project source before applying. Preserves custom code and merges <code className="font-mono">package.json</code> dependencies safely.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer" style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}>
                    <Upload className="h-3.5 w-3.5" />
                    {bundleTarFile ? bundleTarFile.name : 'Upload .tgz Bundle'}
                    <input
                      type="file"
                      accept=".tgz,.tar.gz,application/gzip"
                      className="hidden"
                      onChange={(e) => {
                        setBundleTarFile(e.target.files?.[0] ?? null);
                        setIntegrationPlan(null);
                      }}
                    />
                  </label>
                </div>
                {!bundleTarFile && (
                  <label className="block text-xs">
                    <span className="font-semibold">Source Bundle Files (JSON array of &#123; path, content &#125;)</span>
                    <textarea
                      rows={9}
                      value={bundleFilesJson}
                      onChange={(e) => {
                        setBundleFilesJson(e.target.value);
                        setIntegrationPlan(null);
                      }}
                      spellCheck={false}
                      className="mt-1 w-full rounded-lg border p-3 font-mono text-xs"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)', backgroundColor: 'var(--dash-card-bg, #f8fafc)' }}
                    />
                  </label>
                )}
                <div className="grid gap-3 sm:grid-cols-3 text-xs">
                  <label>
                    <span className="font-semibold">Conflict Policy</span>
                    <select
                      value={bundleStrategy}
                      onChange={(e) => setBundleStrategy(e.target.value as SourceConflictStrategy)}
                      className="mt-1 w-full rounded-lg border px-3 py-2 text-xs"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                    >
                      <option value="preserve-existing">Preserve existing files</option>
                      <option value="overwrite-changed">Overwrite changed (auto-backup)</option>
                      <option value="fail-on-conflict">Fail on any conflict</option>
                    </select>
                  </label>
                  <label>
                    <span className="font-semibold">Import Label</span>
                    <input
                      type="text"
                      value={bundleLabel}
                      onChange={(e) => setBundleLabel(e.target.value)}
                      placeholder="e.g. v2 feature integration"
                      className="mt-1 w-full rounded-lg border px-3 py-2 text-xs"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                    />
                  </label>
                  <label className="flex items-end pb-2 gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bundleMergeDeps}
                      onChange={(e) => setBundleMergeDeps(e.target.checked)}
                    />
                    <span className="font-medium">Non-destructively merge package.json deps</span>
                  </label>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => void handlePreviewPlan()}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  >
                    Preview Integration Plan
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleApplyBundle()}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    Apply Source Integration
                  </button>
                </div>

                {integrationPlan && (
                  <div className="mt-3 space-y-2 border-t pt-4" style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}>
                    <p className="text-xs font-bold">
                      Dry-Run Plan: {integrationPlan.summary.addCount} add · {integrationPlan.summary.mergeCount} merge · {integrationPlan.summary.updateCount} update · {integrationPlan.summary.conflictSkipCount} preserved/conflict · {integrationPlan.summary.protectedSkipCount} protected
                    </p>
                    <div className="max-h-64 space-y-1.5 overflow-y-auto">
                      {integrationPlan.entries.map((entry) => (
                        <div
                          key={entry.path}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                          style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
                        >
                          <div className="min-w-0">
                            <p className="truncate font-mono font-semibold">{entry.path}</p>
                            <p className="text-[11px] opacity-70">{entry.reason}</p>
                          </div>
                          <span className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${getActionTone(entry.action)}`}>
                            {entry.action}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Independent Per-Project Import Configuration */}
              <section
                className="rounded-xl border p-5 space-y-3"
                style={{
                  borderColor: 'var(--dash-border, #e2e8f0)',
                  backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                }}
              >
                <h2 className="text-base font-bold">Project Import Configuration</h2>
                <p className="text-xs opacity-70">
                  Independent settings saved solely for <strong>{project?.name ?? projectId}</strong>.
                </p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                  <label>
                    <span className="font-semibold">Default Strategy</span>
                    <select
                      value={config.defaultConflictStrategy}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          defaultConflictStrategy: e.target.value as SourceConflictStrategy,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border px-3 py-2 text-xs"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                    >
                      <option value="preserve-existing">Preserve existing</option>
                      <option value="overwrite-changed">Overwrite changed</option>
                      <option value="fail-on-conflict">Fail on conflict</option>
                    </select>
                  </label>
                  <label>
                    <span className="font-semibold">Backup Retention</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={config.maxBackupRetention}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          maxBackupRetention: Math.max(1, Number(e.target.value) || 20),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border px-3 py-2 text-xs"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                    />
                  </label>
                  <label className="sm:col-span-2">
                    <span className="font-semibold">Protected Paths (comma-separated globs)</span>
                    <input
                      type="text"
                      value={protectedPathsText}
                      onChange={(e) => setProtectedPathsText(e.target.value)}
                      className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-xs"
                      style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
                  <div className="flex flex-wrap gap-4">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.autoBackupBeforeWrite}
                        onChange={(e) => setConfig((p) => ({ ...p, autoBackupBeforeWrite: e.target.checked }))}
                      />
                      Auto-backup before writes
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.mergePackageJsonDeps}
                        onChange={(e) => setConfig((p) => ({ ...p, mergePackageJsonDeps: e.target.checked }))}
                      />
                      Merge package.json deps
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.blockCoreImports}
                        onChange={(e) => setConfig((p) => ({ ...p, blockCoreImports: e.target.checked }))}
                      />
                      Block Studio src/core imports
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSaveConfig()}
                    disabled={busy}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
                  >
                    Save Config
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* TAB 7: BACKUPS, ROLLBACK & HISTORY */}
          {tab === 'backups' && (
            <div className="grid gap-4 lg:grid-cols-12">
              <section
                className="rounded-xl border p-5 space-y-4 lg:col-span-6"
                style={{
                  borderColor: 'var(--dash-border, #e2e8f0)',
                  backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                }}
              >
                <h2 className="text-base font-bold">Source Backups &amp; Rollback</h2>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={backupLabel}
                    onChange={(e) => setBackupLabel(e.target.value)}
                    placeholder="Optional snapshot label..."
                    className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-xs"
                    style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                  />
                  <button
                    type="button"
                    onClick={() => void handleCreateBackup()}
                    disabled={busy}
                    className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
                  >
                    Create Snapshot
                  </button>
                </div>
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
                  {backups.length === 0 ? (
                    <p className="py-6 text-xs opacity-60">No source backups recorded yet.</p>
                  ) : (
                    backups.map((bk) => (
                      <div
                        key={bk.id}
                        className="rounded-lg border p-3 text-xs space-y-2"
                        style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
                      >
                        <div>
                          <p className="font-bold">{bk.label}</p>
                          <p className="font-mono text-[10px] opacity-60">
                            {bk.fileCount} file(s) · {formatBytes(bk.totalBytes)} · SHA-256 {bk.sha256.slice(0, 12)}
                          </p>
                          <p className="text-[10px] opacity-60">
                            {new Date(bk.createdAt).toLocaleString()} · {bk.reason}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {confirmRollbackId === bk.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleRollback(bk.id)}
                                className="rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 cursor-pointer"
                              >
                                Confirm Rollback
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRollbackId(null)}
                                className="rounded-md border px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                                style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRollbackId(bk.id)}
                              className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                            >
                              <RotateCcw className="h-3 w-3" />
                              Rollback
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void downloadProjectSourceBackup(projectId, bk.id)}
                            className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                            style={{ borderColor: 'var(--dash-border, #cbd5e1)' }}
                          >
                            <Download className="h-3 w-3" />
                            .tgz
                          </button>
                          {confirmDeleteBackupId === bk.id ? (
                            <button
                              type="button"
                              onClick={() => void handleDeleteBackup(bk.id)}
                              className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBackupId(bk.id)}
                              aria-label={`Delete backup ${bk.label}`}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section
                className="rounded-xl border p-5 space-y-3 lg:col-span-6"
                style={{
                  borderColor: 'var(--dash-border, #e2e8f0)',
                  backgroundColor: 'var(--dash-surface-bg, #ffffff)',
                }}
              >
                <h2 className="text-base font-bold">Project Change History ({history.length})</h2>
                <div className="space-y-2 max-h-[460px] overflow-y-auto">
                  {history.length === 0 ? (
                    <p className="py-6 text-xs opacity-60">No source changes recorded for this project yet.</p>
                  ) : (
                    history.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border p-3 text-xs space-y-1"
                        style={{ borderColor: 'var(--dash-border, #e2e8f0)' }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-semibold uppercase opacity-75">
                            {item.operation}
                          </span>
                          <span className="text-[10px] opacity-55">
                            {new Date(item.timestamp).toLocaleString()}
                          </span>
                        </div>
                        <p className="font-medium">{item.summary}</p>
                        <p className="text-[10px] opacity-60">
                          Actor: {item.actorId}
                          {item.backupId ? ` · Backup: ${item.backupId}` : ''}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          )}

          {/* TAB: PROJECT-INDEPENDENT SOURCE RECONSTRUCTION ENGINE */}
          {tab === 'reconstruct' && (
            <ProjectReconstructionTab
              projectId={projectId}
              onReconstructed={() => void loadAll()}
              onNavigateTab={(nextTab) => {
                setTab(nextTab);
                setStatusMsg(null);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
