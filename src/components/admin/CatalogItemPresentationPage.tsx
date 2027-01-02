import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  LayoutGrid,
  Link2,
  Loader2,
  Maximize2,
  Package,
  Palette,
  Power,
  Puzzle,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from '@/src/valdevra/iconsReact';
import { useValdevraStore } from '@/src/core/store';
import { navigateWithValdevra, useValdevraSearch } from '@/src/core/navigation';
import { parseQueryString } from '@/src/core/routing';
import { cmsRoutes, resolveProjectBackTarget } from '@/src/core/routes';
import { getStudioAuthHeaders } from '@/src/valdevra/authBridge';
import {
  formatComponentBytes,
  formatComponentFileCount,
  lookupCatalogMetric,
  sumCatalogMetrics,
  useCatalogComponentMetrics,
} from '@/src/core/catalogComponentMetrics';

function authFetch(url: string, init?: RequestInit) {
  return fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...getStudioAuthHeaders(),
      ...(init?.headers ?? {}),
    },
  });
}
import {
  activateDashboardThemeWithDependencies,
  activateThemeWithDependencies,
} from '@/src/core/themeActivation';
import {
  autoCaptureComponentFeaturedImage,
  buildSnapshotKey,
  capturePresentationScreenshot,
  extractSettingsPreviewFields,
  getSnapshotActionVisibility,
  useComponentSnapshots,
  type ComponentSnapshotInput,
  type ComponentSnapshotKind,
} from '@/src/core/componentSnapshots';
import {
  buildDashboardThemePresentationModel,
  buildFrameworkPackagePresentationModel,
  buildMasterPluginPresentationModel,
  buildPluginPresentationModel,
  buildThemePresentationModel,
  buildWidgetPresentationModel,
  resolveDefaultTargetProjectId,
  type CatalogDependencyItem,
  type CatalogPresentationKind,
  type ProjectInstallStatus,
} from '@/src/catalog/catalogPresentation';
import {
  DASHBOARD_WIDGET_CATALOG,
  WEBSITE_WIDGET_CATALOG,
} from '@/src/catalog/widgetsCatalog';
import {
  FRAMEWORK_PACKAGES_CATALOG,
  VALDEVRA_ORGANIZATION_NAME,
  VALDEVRA_ORGANIZATION_SCOPE,
} from '@/src/catalog/frameworkPackagesCatalog';
import { DEFAULT_DASHBOARD_THEME_ID } from '@/src/catalog/dashboardThemesCatalog';
import { FeaturedImageBanner, FeaturedImageModal } from './snapshots/FeaturedImageBanner';
import { DashboardThemePreviewMini } from './DashboardThemePreviewMini';
import { DashboardWidgetPreview, WebsiteWidgetPreview, type PreviewPalette } from './widgets/WidgetCardPreview';

export interface CatalogItemPresentationPageProps {
  kind: CatalogPresentationKind;
  itemId: string;
  onClose?: () => void;
}

type PresentationTab = 'overview' | 'dependencies' | 'projects' | 'related';

interface ActionNotice {
  tone: 'success' | 'error';
  text: string;
}

function StatusBadge({ status }: { status: ProjectInstallStatus | 'external' | 'missing-from-catalog' }) {
  if (status === 'active') {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 whitespace-nowrap">
        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
        Active
      </span>
    );
  }
  if (status === 'installed-disabled') {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 whitespace-nowrap">
        <Download className="h-3 w-3 shrink-0" aria-hidden="true" />
        Installed
      </span>
    );
  }
  if (status === 'external') {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 whitespace-nowrap">
        NPM Package
      </span>
    );
  }
  if (status === 'missing-from-catalog') {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 whitespace-nowrap">
        <XCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
        Missing
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 whitespace-nowrap">
      Not Installed
    </span>
  );
}

function RoleBadge({ role }: { role: CatalogDependencyItem['role'] }) {
  if (role === 'required') {
    return (
      <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-800">
        Required
      </span>
    );
  }
  if (role === 'suite') {
    return (
      <span className="rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-800">
        Master Suite
      </span>
    );
  }
  if (role === 'internal') {
    return (
      <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-800">
        Internal
      </span>
    );
  }
  if (role === 'recommended') {
    return (
      <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
        Recommended
      </span>
    );
  }
  return (
    <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
      Optional
    </span>
  );
}

function resolveSnapshotKind(
  kind: CatalogPresentationKind,
  isDashboardPlugin: boolean
): ComponentSnapshotKind {
  if (kind === 'plugin') return isDashboardPlugin ? 'dashboard-plugin' : 'plugin';
  if (kind === 'theme') return 'website-theme';
  if (kind === 'dashboard-theme') return 'dashboard-theme';
  if (kind === 'master-plugin') return 'master-plugin';
  if (kind === 'website-widget') return 'website-widget';
  if (kind === 'dashboard-widget') return 'dashboard-widget';
  return 'framework-package';
}

export function CatalogItemPresentationPage({
  kind,
  itemId,
  onClose,
}: CatalogItemPresentationPageProps) {
  return (
    <CatalogItemPresentationInner
      key={`${kind}:${itemId}`}
      kind={kind}
      itemId={itemId}
      onClose={onClose}
    />
  );
}

function CatalogItemPresentationInner({
  kind,
  itemId,
  onClose,
}: CatalogItemPresentationPageProps) {
  const { kernel, snapshot } = useValdevraStore();
  const rawSearch = useValdevraSearch();
  const query = useMemo(() => parseQueryString(rawSearch), [rawSearch]);
  const snapshots = useComponentSnapshots();
  const componentMetrics = useCatalogComponentMetrics();
  const captureRef = useRef<HTMLDivElement | null>(null);
  const autoCapturedKeyRef = useRef<string | null>(null);

  const urlProjectId = query.projectId?.trim() || null;
  const [userSelectedProjectId, setUserSelectedProjectId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PresentationTab>('overview');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const [capturingShot, setCapturingShot] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const selectedProjectId = useMemo(() => {
    if (!snapshot) return null;
    if (userSelectedProjectId && snapshot.projects.some((p) => p.id === userSelectedProjectId)) {
      return userSelectedProjectId;
    }
    return resolveDefaultTargetProjectId(snapshot, urlProjectId);
  }, [snapshot, userSelectedProjectId, urlProjectId]);

  const model = useMemo(() => {
    if (!kernel || !snapshot) return null;
    if (kind === 'plugin') {
      return buildPluginPresentationModel(kernel, snapshot, itemId, selectedProjectId);
    }
    if (kind === 'theme') {
      return buildThemePresentationModel(kernel, snapshot, itemId, selectedProjectId);
    }
    if (kind === 'dashboard-theme') {
      return buildDashboardThemePresentationModel(kernel, snapshot, itemId, selectedProjectId);
    }
    if (kind === 'master-plugin') {
      return buildMasterPluginPresentationModel(kernel, snapshot, itemId, selectedProjectId);
    }
    if (kind === 'website-widget') {
      return buildWidgetPresentationModel(snapshot, 'website', itemId, selectedProjectId);
    }
    if (kind === 'dashboard-widget') {
      return buildWidgetPresentationModel(snapshot, 'dashboard', itemId, selectedProjectId);
    }
    return buildFrameworkPackagePresentationModel(snapshot, itemId, selectedProjectId);
  }, [kernel, snapshot, kind, itemId, selectedProjectId]);

  const handleClose = useCallback(() => {
    if (onClose) {
      onClose();
      return;
    }
    const fallbackHref =
      model?.backToCatalogHref ??
      (kind === 'theme'
        ? cmsRoutes.catalog('themes')
        : kind === 'dashboard-theme'
          ? cmsRoutes.catalog('dashboard-themes')
          : kind === 'master-plugin'
            ? cmsRoutes.catalog('master-plugins')
            : kind === 'website-widget'
              ? cmsRoutes.catalog('website-widgets')
              : kind === 'dashboard-widget'
                ? cmsRoutes.catalog('dashboard-widgets')
                : kind === 'framework-package'
                  ? cmsRoutes.catalog('framework-packages')
                  : cmsRoutes.catalog('plugins'));
    const backTarget = resolveProjectBackTarget(query.from, urlProjectId, {
      label: 'Back to Catalog',
      href: fallbackHref,
    });
    navigateWithValdevra(backTarget.href);
  }, [onClose, model, kind, query.from, urlProjectId]);

  // Close full-screen window on Escape (unless screenshot lightbox is open).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !lightboxOpen) {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose, lightboxOpen]);

  // Lock background scroll while full-screen presentation overlay is open.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const snapshotKind = resolveSnapshotKind(kind, Boolean(model?.isDashboardPlugin));
  const snapKey = buildSnapshotKey(snapshotKind, model?.id ?? itemId);
  const snapshotRecord = snapshots[snapKey];

  const snapshotInput: ComponentSnapshotInput | null = useMemo(() => {
    if (!kernel || !snapshot || !model) return null;
    if (kind === 'plugin') {
      const entry = kernel.getCatalogPluginEntry(itemId);
      if (!entry) return null;
      const settingsCfg = kernel.getPluginSettingsConfig(itemId);
      const values = snapshot.pluginSettings?.[itemId] as Record<string, unknown> | undefined;
      return {
        kind: snapshotKind,
        id: entry.id,
        title: entry.plugin.manifest.name,
        description: entry.plugin.manifest.description,
        version: entry.plugin.manifest.version,
        category: entry.category,
        tags: entry.tags,
        permissions: entry.plugin.manifest.permissions,
        palette: {
          background: '#f8fafc',
          surface: '#ffffff',
          text: '#0f172a',
          border: '#e2e8f0',
          accent: '#0f172a',
        },
        settingsFields: extractSettingsPreviewFields(settingsCfg?.schema, values),
      };
    }
    if (kind === 'theme') {
      const entry = kernel.getCatalogThemeEntry(itemId);
      if (!entry) return null;
      const t = entry.theme;
      return {
        kind: 'website-theme',
        id: entry.id,
        title: t.manifest.name,
        description: t.manifest.description,
        version: t.manifest.version,
        category: entry.category,
        tags: entry.tags,
        palette: {
          background: t.tokens.colors.background,
          surface: t.tokens.colors.surface,
          surfaceMuted: t.tokens.colors.surfaceMuted,
          text: t.tokens.colors.text,
          textMuted: t.tokens.colors.textMuted,
          border: t.tokens.colors.border,
          accent: t.tokens.colors.accent,
          accentText: t.tokens.colors.accentText,
          cardRadius: t.tokens.radii.card,
        },
      };
    }
    if (kind === 'dashboard-theme') {
      const dt = kernel.getDashboardThemeById(itemId);
      if (!dt) return null;
      return {
        kind: 'dashboard-theme',
        id: dt.manifest.id,
        title: dt.manifest.name,
        description: dt.manifest.description,
        version: dt.manifest.version,
        category: model.category,
        navStyle: dt.manifest.navStyle,
        appearance: dt.manifest.appearance,
        palette: {
          background: dt.tokens.colors.background,
          surface: dt.tokens.colors.surface,
          surfaceMuted: dt.tokens.colors.surfaceMuted,
          text: dt.tokens.colors.text,
          textMuted: dt.tokens.colors.textMuted,
          border: dt.tokens.colors.border,
          accent: dt.tokens.colors.accent,
          accentText: dt.tokens.colors.accentText,
          cardRadius: dt.tokens.radii.card,
        },
      };
    }
    return {
      kind: snapshotKind,
      id: model.id,
      title: model.name,
      description: model.description,
      version: model.version,
      category: model.category,
      badge: model.surfaceLabel,
      tags: model.tags,
      palette: {
        background: '#f8fafc',
        surface: '#ffffff',
        text: '#0f172a',
        border: '#e2e8f0',
        accent: '#0f172a',
      },
    };
  }, [kernel, snapshot, model, kind, itemId, snapshotKind]);

  // Automatically create a clean Title-downward default screenshot once if no real live-dom capture exists yet.
  useEffect(() => {
    if (!snapshotInput || !model || !kernel || !snapshot) return;
    if (!getSnapshotActionVisibility(kernel, snapshot).showFeaturedImages) return;
    if (snapshotRecord && snapshotRecord.source === 'live-dom') return;
    if (autoCapturedKeyRef.current === snapKey) return;
    autoCapturedKeyRef.current = snapKey;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled || !captureRef.current) return;
      void capturePresentationScreenshot(captureRef.current, snapshotInput, {
        format: 'png',
      });
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [snapKey, snapshotInput, snapshotRecord, model, kernel, snapshot]);

  if (!kernel || !snapshot) return null;

  const websiteWidget =
    kind === 'website-widget'
      ? WEBSITE_WIDGET_CATALOG.find((w) => w.id === itemId)
      : undefined;
  const dashboardWidget =
    kind === 'dashboard-widget'
      ? DASHBOARD_WIDGET_CATALOG.find((w) => w.id === itemId)
      : undefined;
  const frameworkPkg =
    kind === 'framework-package'
      ? FRAMEWORK_PACKAGES_CATALOG.find(
          (p) => p.id === itemId || p.npmName === itemId || p.canonicalNpmName === itemId
        )
      : undefined;

  const activeSiteTheme = kernel.getThemeById(snapshot.activeThemeId);
  const sitePreviewPalette: PreviewPalette = activeSiteTheme
    ? {
        background: activeSiteTheme.tokens.colors.background,
        surface: activeSiteTheme.tokens.colors.surface,
        surfaceMuted: activeSiteTheme.tokens.colors.surfaceMuted,
        text: activeSiteTheme.tokens.colors.text,
        textMuted: activeSiteTheme.tokens.colors.textMuted,
        border: activeSiteTheme.tokens.colors.border,
        accent: activeSiteTheme.tokens.colors.accent,
        accentText: activeSiteTheme.tokens.colors.accentText,
        cardRadius: activeSiteTheme.tokens.radii.card,
        displayFont: activeSiteTheme.tokens.typography.displayFont,
      }
    : {
        background: '#ffffff',
        surface: '#f8fafc',
        surfaceMuted: '#f1f5f9',
        text: '#0f172a',
        textMuted: '#475569',
        border: '#e2e8f0',
        accent: '#0f172a',
        accentText: '#ffffff',
        cardRadius: '0.5rem',
      };

  const activeDashTheme = kernel.getDashboardThemeById(
    snapshot.activeDashboardThemeId || DEFAULT_DASHBOARD_THEME_ID
  );
  const dashPreviewPalette: PreviewPalette = activeDashTheme
    ? {
        background: activeDashTheme.tokens.colors.background,
        surface: activeDashTheme.tokens.colors.surface,
        surfaceMuted: activeDashTheme.tokens.colors.surfaceMuted,
        text: activeDashTheme.tokens.colors.text,
        textMuted: activeDashTheme.tokens.colors.textMuted,
        border: activeDashTheme.tokens.colors.border,
        accent: activeDashTheme.tokens.colors.accent,
        accentText: activeDashTheme.tokens.colors.accentText,
        cardRadius: activeDashTheme.tokens.radii.card,
      }
    : sitePreviewPalette;

  if (!model) {
    const fallbackHref =
      kind === 'theme'
        ? cmsRoutes.catalog('themes')
        : kind === 'dashboard-theme'
          ? cmsRoutes.catalog('dashboard-themes')
          : kind === 'master-plugin'
            ? cmsRoutes.catalog('master-plugins')
            : kind === 'website-widget'
              ? cmsRoutes.catalog('website-widgets')
              : kind === 'dashboard-widget'
                ? cmsRoutes.catalog('dashboard-widgets')
                : kind === 'framework-package'
                  ? cmsRoutes.catalog('framework-packages')
                  : cmsRoutes.catalog('plugins');
    const notFoundBackTarget = resolveProjectBackTarget(query.from, urlProjectId, {
      label: 'Back to Catalog',
      href: fallbackHref,
    });
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-6 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
      >
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 space-y-4 shadow-2xl">
          <div className="flex items-center gap-2 text-slate-900">
            <Package className="h-5 w-5 text-slate-500" aria-hidden="true" />
            <h1 className="text-lg font-bold">Catalog item not found</h1>
          </div>
          <p className="text-sm text-slate-600">
            Could not locate <span className="font-mono">{itemId}</span> in the repository catalog.
          </p>
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {notFoundBackTarget.label === 'Back to Catalog'
              ? notFoundBackTarget.label
              : `Back to ${notFoundBackTarget.label}`}
          </button>
        </div>
      </div>
    );
  }

  const canManage = kernel.can('settings:write');
  const backTarget = resolveProjectBackTarget(query.from, urlProjectId, {
    label: 'Back to Catalog',
    href: model.backToCatalogHref,
  });

  const targetProject = model.targetProject;
  const targetProjectName = targetProject?.name ?? 'Project';

  const missingRequiredDeps = model.internalDependencies.filter(
    (d) =>
      d.kind === 'plugin' &&
      (d.role === 'required' || d.role === 'internal') &&
      d.inCatalog &&
      d.statusInProject === 'not-installed'
  );

  const dashboardThemeObj =
    kind === 'dashboard-theme' ? kernel.getDashboardThemeById(itemId) : undefined;

  const installedProjectsCount = model.projectMatrix.filter((r) => r.installed).length;
  const activeProjectsCount = model.projectMatrix.filter((r) => r.active).length;

  const handleCapturePresentationPage = async () => {
    if (!snapshotInput || capturingShot) return;
    setCapturingShot(true);
    setNotice(null);
    try {
      const saved = await capturePresentationScreenshot(captureRef.current, snapshotInput, {
        format: 'png',
      });
      if (saved) {
        const kb = (saved.sizeBytes / 1024).toFixed(1);
        setNotice({
          tone: 'success',
          text: `Screenshot captured from this presentation page (${saved.width}×${saved.height}, ${kb} KB) and saved to the catalog card.`,
        });
      } else {
        setNotice({
          tone: 'error',
          text: 'Could not capture a screenshot of this presentation page. Try again once the page finishes rendering.',
        });
      }
    } finally {
      setCapturingShot(false);
    }
  };

  const handleInstallInProject = async (projectId: string, projectName: string) => {
    setBusyAction(`install:${projectId}`);
    setNotice(null);
    try {
      let ok = false;
      if (kind === 'plugin') {
        ok = await kernel.installPluginInProject(projectId, itemId);
      } else if (kind === 'theme') {
        ok = await kernel.installThemeInProject(projectId, itemId);
      } else if (kind === 'dashboard-theme') {
        ok = await kernel.installDashboardThemeInProject(projectId, itemId);
      } else if (kind === 'master-plugin') {
        let installedCount = 0;
        for (const dep of model.internalDependencies) {
          if (dep.kind === 'plugin' && dep.inCatalog) {
            const didInstall = await kernel.installPluginInProject(projectId, dep.id);
            if (didInstall) installedCount += 1;
          }
        }
        ok = installedCount > 0;
      } else if (kind === 'dashboard-widget' && dashboardWidget) {
        const bucket = snapshot.projectData?.[projectId];
        const dashId = bucket?.activeDashboardThemeId ?? DEFAULT_DASHBOARD_THEME_ID;
        const prefs = kernel.getDashboardPreferences(dashId);
        const existingIdx = prefs.widgetOrder.findIndex((w) => w.id === dashboardWidget.id);
        const nextOrder =
          existingIdx >= 0
            ? prefs.widgetOrder.map((w) =>
                w.id === dashboardWidget.id ? { ...w, visible: true } : w
              )
            : [
                ...prefs.widgetOrder,
                { id: dashboardWidget.id, size: dashboardWidget.defaultSize, visible: true },
              ];
        await kernel.updateDashboardPreferences(dashId, { ...prefs, widgetOrder: nextOrder });
        ok = true;
      } else if (kind === 'framework-package' && frameworkPkg) {
        const scope = frameworkPkg.isFirstParty
          ? VALDEVRA_ORGANIZATION_SCOPE
          : frameworkPkg.npmName.startsWith('@')
            ? frameworkPkg.npmName.split('/')[0]!
            : VALDEVRA_ORGANIZATION_SCOPE;
        const accRes = await authFetch('/api/studio/packages/account/add-from-catalog', {
          method: 'POST',
          body: JSON.stringify({ packageId: frameworkPkg.id }),
        });
        await authFetch(`/api/studio/projects/${encodeURIComponent(projectId)}/packages/repositories`, {
          method: 'POST',
          body: JSON.stringify({
            name: `${VALDEVRA_ORGANIZATION_NAME} Internal (${scope})`,
            scopes: [scope],
            authMode: 'none',
          }),
        });
        ok = accRes.ok;
        if (!ok) {
          const data = await accRes.json().catch(() => ({}));
          setNotice({
            tone: 'error',
            text: data.error || 'Sign in as an authorized account to install packages into this project.',
          });
          return;
        }
      }

      if (ok) {
        setNotice({
          tone: 'success',
          text: `Installed ${model.name} v${model.version} into "${projectName}". It is isolated to this project.`,
        });
        if (snapshotInput && captureRef.current && !snapshotRecord) {
          void autoCaptureComponentFeaturedImage(kernel, snapshotInput, {
            element: captureRef.current,
            quiet: true,
            isAutoTrigger: true,
          });
        }
      } else {
        setNotice({
          tone: 'error',
          text: `Could not install ${model.name} into "${projectName}". Check your permissions and project state.`,
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleActivateInProject = async (projectId: string, projectName: string) => {
    setBusyAction(`activate:${projectId}`);
    setNotice(null);
    try {
      let ok = false;
      if (kind === 'plugin') {
        ok = await kernel.activatePluginInProject(projectId, itemId, {
          linkToActiveTheme: !model.isDashboardPlugin,
        });
      } else if (kind === 'theme') {
        const res = await activateThemeWithDependencies(kernel, itemId, { projectId });
        ok = Boolean(res.switched);
      } else if (kind === 'dashboard-theme') {
        const res = await activateDashboardThemeWithDependencies(kernel, itemId, { projectId });
        ok = Boolean(res.switched);
      } else if (kind === 'master-plugin') {
        let activatedCount = 0;
        for (const dep of model.internalDependencies) {
          if (dep.kind === 'plugin' && dep.inCatalog) {
            const res = await kernel.activatePluginInProject(projectId, dep.id);
            if (res) activatedCount += 1;
          }
        }
        ok = activatedCount > 0;
      }
      setNotice(
        ok
          ? { tone: 'success', text: `Activated ${model.name} inside "${projectName}".` }
          : { tone: 'error', text: `Failed to activate ${model.name} inside "${projectName}".` }
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeactivateInProject = async (projectId: string, projectName: string) => {
    setBusyAction(`deactivate:${projectId}`);
    setNotice(null);
    try {
      let ok = false;
      if (kind === 'plugin') {
        ok = await kernel.deactivatePluginInProject(projectId, itemId);
      } else if (kind === 'dashboard-widget' && dashboardWidget) {
        const bucket = snapshot.projectData?.[projectId];
        const dashId = bucket?.activeDashboardThemeId ?? DEFAULT_DASHBOARD_THEME_ID;
        const prefs = kernel.getDashboardPreferences(dashId);
        const nextOrder = prefs.widgetOrder.map((w) =>
          w.id === dashboardWidget.id ? { ...w, visible: false } : w
        );
        await kernel.updateDashboardPreferences(dashId, { ...prefs, widgetOrder: nextOrder });
        ok = true;
      }
      setNotice(
        ok
          ? { tone: 'success', text: `Deactivated ${model.name} in "${projectName}".` }
          : { tone: 'error', text: `Could not deactivate ${model.name} in "${projectName}".` }
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleUninstallFromProject = async (projectId: string, projectName: string) => {
    setBusyAction(`uninstall:${projectId}`);
    setNotice(null);
    try {
      let ok = false;
      if (kind === 'plugin') {
        ok = await kernel.uninstallPluginFromProject(projectId, itemId);
      } else if (kind === 'theme') {
        ok = await kernel.uninstallThemeFromProject(projectId, itemId);
      } else if (kind === 'dashboard-theme') {
        ok = await kernel.uninstallDashboardThemeFromProject(projectId, itemId);
      }
      setNotice(
        ok
          ? { tone: 'success', text: `Removed ${model.name} from "${projectName}".` }
          : {
              tone: 'error',
              text: `Cannot remove ${model.name} from "${projectName}" while it is active or protected.`,
            }
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleInstallDependency = async (dep: CatalogDependencyItem) => {
    if (!targetProject || dep.kind !== 'plugin' || !dep.inCatalog) return;
    setBusyAction(`dep:${dep.id}`);
    setNotice(null);
    try {
      const ok = await kernel.installPluginInProject(targetProject.projectId, dep.id);
      setNotice(
        ok
          ? { tone: 'success', text: `Installed "${dep.name}" into "${targetProject.name}".` }
          : { tone: 'error', text: `Could not install "${dep.name}" into "${targetProject.name}".` }
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleInstallAllMissingDeps = async () => {
    if (!targetProject || missingRequiredDeps.length === 0) return;
    setBusyAction('deps:all');
    setNotice(null);
    try {
      let installedCount = 0;
      for (const dep of missingRequiredDeps) {
        const ok = await kernel.installPluginInProject(targetProject.projectId, dep.id);
        if (ok) installedCount += 1;
      }
      setNotice({
        tone: installedCount === missingRequiredDeps.length ? 'success' : 'error',
        text: `Installed ${installedCount}/${missingRequiredDeps.length} required dependencies into "${targetProject.name}".`,
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyWidgetSnippet = async () => {
    if (!websiteWidget) return;
    try {
      await navigator.clipboard.writeText(websiteWidget.usageSnippet);
      setCopiedSnippet(true);
      window.setTimeout(() => setCopiedSnippet(false), 1800);
      setNotice({ tone: 'success', text: 'Widget snippet copied to clipboard.' });
    } catch {
      setNotice({ tone: 'error', text: 'Clipboard unavailable in this browser context.' });
    }
  };

  const kindIcon =
    kind === 'theme' || kind === 'dashboard-theme' ? (
      <Palette className="h-4 w-4 text-slate-700" aria-hidden="true" />
    ) : kind === 'master-plugin' ? (
      <Boxes className="h-4 w-4 text-slate-700" aria-hidden="true" />
    ) : kind === 'website-widget' || kind === 'dashboard-widget' ? (
      <LayoutGrid className="h-4 w-4 text-slate-700" aria-hidden="true" />
    ) : kind === 'framework-package' ? (
      <Package className="h-4 w-4 text-slate-700" aria-hidden="true" />
    ) : (
      <Puzzle className="h-4 w-4 text-slate-700" aria-hidden="true" />
    );

  const tabs: { id: PresentationTab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview & Dimensions', count: model.dimensions.length },
    {
      id: 'dependencies',
      label: kind === 'master-plugin' ? 'Included Plugins' : 'Dependencies',
      count:
        model.internalDependencies.length +
        model.packageDependencies.length +
        model.dependents.length,
    },
    { id: 'projects', label: 'Projects Status', count: model.projectMatrix.length },
    {
      id: 'related',
      label:
        kind === 'plugin'
          ? 'Other Plugins'
          : kind === 'master-plugin'
            ? 'Other Suites'
            : kind === 'website-widget' || kind === 'dashboard-widget'
              ? 'Other Widgets'
              : kind === 'framework-package'
                ? 'Other Packages'
                : 'Other Themes',
      count: model.relatedItems.length,
    },
  ];

  const groupedDimensions = {
    layout: model.dimensions.filter((d) => d.group === 'layout'),
    footprint: model.dimensions.filter((d) => d.group === 'footprint'),
    runtime: model.dimensions.filter((d) => d.group === 'runtime'),
    identity: model.dimensions.filter((d) => d.group === 'identity'),
  };

  const liveFallback = dashboardThemeObj ? (
    <DashboardThemePreviewMini
      theme={dashboardThemeObj}
      active={Boolean(targetProject?.active)}
      fillContainer
    />
  ) : dashboardWidget ? (
    <div className="flex h-full items-center justify-center bg-slate-50 p-4">
      <DashboardWidgetPreview kind={dashboardWidget.previewKind} palette={dashPreviewPalette} />
    </div>
  ) : websiteWidget ? (
    <div className="flex h-full items-center justify-center bg-slate-50 p-4">
      <WebsiteWidgetPreview kind={websiteWidget.previewKind} palette={sitePreviewPalette} />
    </div>
  ) : undefined;

  const snapshotVisibility = getSnapshotActionVisibility(kernel, snapshot);
  const showPreviewSection =
    Boolean(liveFallback) ||
    (Boolean(snapshotInput) && snapshotVisibility.active && snapshotVisibility.showFeaturedImages);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-50 text-slate-900 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`${model.name} full-screen presentation`}
    >
      {/* Full-Screen Window Chrome (excluded from presentation print-screen) */}
      <header
        data-snapshot-ignore="true"
        className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6 shadow-xs"
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 cursor-pointer shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{backTarget.label}</span>
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-slate-50 shrink-0">
              {kindIcon}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-bold text-slate-900">{model.name}</span>
                <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 shrink-0">
                  v{model.version}
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-500">
                {model.surfaceLabel} · {model.category}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {snapshotInput && snapshotVisibility.showCaptureButtons ? (
            <button
              type="button"
              disabled={capturingShot}
              onClick={() => void handleCapturePresentationPage()}
              aria-label={`Capture screenshot of ${model.name} presentation page`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
            >
              {capturingShot ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{capturingShot ? 'Capturing…' : 'Capture Screenshot'}</span>
            </button>
          ) : null}

          {snapshotRecord && snapshotVisibility.showInspectButton ? (
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label={`View screenshot for ${model.name}`}
              title="Inspect, download, or save captured screenshot to Media Library"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">View Screenshot</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close full-screen presentation"
            title="Close (Esc)"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Scrollable Full-Screen Presentation Body */}
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1440px] p-4 sm:p-6 lg:p-8 space-y-6">
          {/* Print-Screen Capture Stage: Starts directly at Title and flows down through presentation info */}
          <section
            ref={captureRef}
            data-presentation-capture-root="true"
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Left: Title FIRST, then description, tags, KPIs & key specs (top-cropped for default presentation screenshot) */}
              <div className="lg:col-span-8 p-5 sm:p-7 space-y-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                          {model.name}
                        </h1>
                        <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                          v{model.version}
                        </span>
                        <span className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
                          {model.surfaceLabel}
                        </span>
                        {model.isCore ? (
                          <span className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                            Core
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs text-slate-500">
                        {model.category} · by{' '}
                        <span className="font-medium text-slate-700">{model.author}</span> · API{' '}
                        <span className="font-mono">v{model.apiVersion}</span>
                        {(() => {
                          const footprint =
                            kind === 'master-plugin'
                              ? sumCatalogMetrics(
                                  componentMetrics,
                                  model.internalDependencies
                                    .filter((d) => d.kind === 'plugin')
                                    .map((d) => ({ kind: 'plugin' as const, id: d.id }))
                                ) ?? lookupCatalogMetric(componentMetrics, 'master-plugin', model.id)
                              : lookupCatalogMetric(
                                  componentMetrics,
                                  kind === 'plugin'
                                    ? model.isDashboardPlugin
                                      ? 'dashboard-plugin'
                                      : 'plugin'
                                    : kind,
                                  model.id,
                                  frameworkPkg ? [frameworkPkg.id, frameworkPkg.npmName] : undefined
                                );
                          return footprint ? (
                            <span className="font-mono text-slate-600">
                              {' · '}
                              {formatComponentFileCount(footprint.fileCount)} ·{' '}
                              {formatComponentBytes(footprint.totalBytes)}
                            </span>
                          ) : null;
                        })()}
                      </p>
                    </div>

                    {model.colorTokens ? (
                      <div
                        className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1.5 shrink-0"
                        title="Theme color palette tokens"
                      >
                        {[
                          { label: 'Background', color: model.colorTokens.background },
                          { label: 'Surface', color: model.colorTokens.surface },
                          { label: 'Accent', color: model.colorTokens.accent },
                          { label: 'Text', color: model.colorTokens.text },
                        ].map((swatch) => (
                          <span
                            key={swatch.label}
                            title={`${swatch.label}: ${swatch.color}`}
                            className="h-5 w-5 rounded border border-black/10"
                            style={{ backgroundColor: swatch.color }}
                          />
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <p className="text-sm leading-relaxed text-slate-700">{model.description}</p>

                  {model.tags.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {model.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      <p className="text-[11px] font-medium text-slate-500">Installed Projects</p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
                        {installedProjectsCount}/{model.projectMatrix.length}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      <p className="text-[11px] font-medium text-slate-500">Active Projects</p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums text-emerald-700">
                        {activeProjectsCount}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      <p className="text-[11px] font-medium text-slate-500">
                        {kind === 'master-plugin' ? 'Suite Members' : 'Internal Deps'}
                      </p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
                        {model.internalDependencies.length}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      <p className="text-[11px] font-medium text-slate-500">
                        {kind === 'plugin'
                          ? 'Used By'
                          : kind === 'theme'
                            ? 'Presets'
                            : kind === 'dashboard-theme'
                              ? 'Widgets'
                              : kind === 'framework-package'
                                ? 'NPM Deps'
                                : 'Specs'}
                      </p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
                        {kind === 'plugin'
                          ? model.dependents.length
                          : kind === 'theme'
                            ? model.presets.length
                            : kind === 'dashboard-theme'
                              ? (model.defaultWidgetCount ?? 0)
                              : kind === 'framework-package'
                                ? model.packageDependencies.length
                                : model.dimensions.length}
                      </p>
                    </div>
                  </div>
                  {(() => {
                    const footprint =
                      kind === 'master-plugin'
                        ? sumCatalogMetrics(
                            componentMetrics,
                            model.internalDependencies
                              .filter((d) => d.kind === 'plugin')
                              .map((d) => ({ kind: 'plugin' as const, id: d.id }))
                          ) ?? lookupCatalogMetric(componentMetrics, 'master-plugin', model.id)
                        : lookupCatalogMetric(
                            componentMetrics,
                            kind === 'plugin'
                              ? model.isDashboardPlugin
                                ? 'dashboard-plugin'
                                : 'plugin'
                              : kind,
                            model.id,
                            frameworkPkg ? [frameworkPkg.id, frameworkPkg.npmName] : undefined
                          );
                    if (!footprint) return null;
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
                        <span className="font-medium text-slate-600">
                          Isolated Catalog Footprint
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-slate-900">
                          {formatComponentFileCount(footprint.fileCount)} ·{' '}
                          {formatComponentBytes(footprint.totalBytes)}
                        </span>
                      </div>
                    );
                  })()}

                  {/* Key Presentation Specifications Strip (included cleanly inside Title-downward screenshot) */}
                  {model.dimensions.length > 0 ? (
                    <div className="pt-2 space-y-2 border-t border-slate-100">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Key Specifications
                      </p>
                      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {model.dimensions.slice(0, 6).map((spec) => (
                          <div
                            key={`hero-${spec.group}-${spec.label}`}
                            className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-2"
                          >
                            <dt className="text-[10px] text-slate-500 truncate">{spec.label}</dt>
                            <dd className="mt-0.5 font-mono text-[11px] font-semibold text-slate-900 truncate">
                              {spec.value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Right: Real Repository → Project Install Console */}
              <aside className="lg:col-span-4 bg-slate-50/70 p-5 sm:p-7 flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Install to Project</h2>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Every catalog component acts as an isolated repository item. Installing applies strictly to the selected project.
                    </p>
                  </div>

                  {model.projectMatrix.length === 0 ? (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 space-y-2.5">
                      <p className="text-xs font-medium text-amber-900">
                        No projects exist yet. Create a project before installing this item.
                      </p>
                      <button
                        type="button"
                        onClick={() => navigateWithValdevra(cmsRoutes.projectNew())}
                        className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        Create Project
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Target Project
                        </span>
                        <select
                          aria-label="Target project"
                          value={targetProject?.projectId ?? ''}
                          onChange={(e) => {
                            setUserSelectedProjectId(e.target.value);
                            setNotice(null);
                          }}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-slate-900 focus:outline-none"
                        >
                          {model.projectMatrix.map((row) => (
                            <option key={row.projectId} value={row.projectId}>
                              {row.name}
                              {row.isRootProject ? ' (Root)' : ''} —{' '}
                              {row.status === 'active'
                                ? 'Active'
                                : row.status === 'installed-disabled'
                                  ? 'Installed'
                                  : 'Not Installed'}
                            </option>
                          ))}
                        </select>
                      </label>

                      {targetProject ? (
                        <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-800 truncate">
                              {targetProject.name}
                            </span>
                            <StatusBadge status={targetProject.status} />
                          </div>
                          <p className="font-mono text-[10px] text-slate-500 truncate">
                            id: {targetProject.projectId}
                          </p>
                          {missingRequiredDeps.length > 0 ? (
                            <div className="rounded-md border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900 space-y-1.5">
                              <p className="font-semibold">
                                {missingRequiredDeps.length} required dependenc
                                {missingRequiredDeps.length === 1 ? 'y' : 'ies'} missing
                              </p>
                              <button
                                type="button"
                                disabled={!canManage || busyAction !== null}
                                onClick={() => void handleInstallAllMissingDeps()}
                                className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-2 py-1 text-[10px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-40 cursor-pointer"
                              >
                                {busyAction === 'deps:all' ? (
                                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Download className="h-3 w-3" aria-hidden="true" />
                                )}
                                Install Missing Dependencies
                              </button>
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      {/* Primary Install / Action Buttons */}
                      {targetProject ? (
                        <div className="space-y-2">
                          {kind === 'website-widget' && websiteWidget ? (
                            <button
                              type="button"
                              onClick={() => void handleCopyWidgetSnippet()}
                              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                            >
                              {copiedSnippet ? (
                                <>
                                  <Check className="h-4 w-4" aria-hidden="true" />
                                  Snippet Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-4 w-4" aria-hidden="true" />
                                  Install Snippet to {targetProjectName}
                                </>
                              )}
                            </button>
                          ) : !targetProject.installed ? (
                            <button
                              type="button"
                              disabled={!canManage || busyAction !== null}
                              onClick={() =>
                                void handleInstallInProject(
                                  targetProject.projectId,
                                  targetProject.name
                                )
                              }
                              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                            >
                              {busyAction === `install:${targetProject.projectId}` ? (
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                              ) : (
                                <Download className="h-4 w-4" aria-hidden="true" />
                              )}
                              {kind === 'master-plugin'
                                ? `Install Suite to ${targetProjectName}`
                                : `Install to ${targetProjectName}`}
                            </button>
                          ) : !targetProject.active ? (
                            <button
                              type="button"
                              disabled={!canManage || busyAction !== null}
                              onClick={() =>
                                void handleActivateInProject(
                                  targetProject.projectId,
                                  targetProject.name
                                )
                              }
                              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                            >
                              {busyAction === `activate:${targetProject.projectId}` ? (
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                              ) : (
                                <Power className="h-4 w-4" aria-hidden="true" />
                              )}
                              {kind === 'master-plugin'
                                ? `Activate Suite in ${targetProjectName}`
                                : `Activate in ${targetProjectName}`}
                            </button>
                          ) : (
                            <div className="flex items-center gap-2">
                              <span className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                                Active in Project
                              </span>
                              {(kind === 'plugin' || kind === 'dashboard-widget') && !model.isCore ? (
                                <button
                                  type="button"
                                  disabled={!canManage || busyAction !== null}
                                  onClick={() =>
                                    void handleDeactivateInProject(
                                      targetProject.projectId,
                                      targetProject.name
                                    )
                                  }
                                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40 cursor-pointer"
                                >
                                  {kind === 'dashboard-widget' ? 'Hide' : 'Deactivate'}
                                </button>
                              ) : null}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2">
                            {model.settingsHref ? (
                              <button
                                type="button"
                                onClick={() => navigateWithValdevra(model.settingsHref!)}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                              >
                                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                                Open Settings
                              </button>
                            ) : null}
                            {model.previewHref ? (
                              <button
                                type="button"
                                onClick={() => navigateWithValdevra(model.previewHref!)}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                Live Preview
                              </button>
                            ) : null}
                            {kind === 'framework-package' && frameworkPkg ? (
                              <button
                                type="button"
                                onClick={() =>
                                  navigateWithValdevra(
                                    cmsRoutes.projectPackages(targetProject.projectId, {
                                      pkg: frameworkPkg.canonicalNpmName,
                                    })
                                  )
                                }
                                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                              >
                                <Package className="h-3.5 w-3.5" aria-hidden="true" />
                                Project Packages
                              </button>
                            ) : null}
                          </div>

                          {targetProject.installed &&
                          !targetProject.active &&
                          !model.isCore &&
                          (kind === 'plugin' || kind === 'theme' || kind === 'dashboard-theme') ? (
                            <button
                              type="button"
                              disabled={!canManage || busyAction !== null}
                              onClick={() =>
                                void handleUninstallFromProject(
                                  targetProject.projectId,
                                  targetProject.name
                                )
                              }
                              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Uninstall from {targetProjectName}
                            </button>
                          ) : null}
                        </div>
                      ) : null}

                      {notice ? (
                        <div
                          role="status"
                          data-snapshot-ignore="true"
                          className={`rounded-lg border p-3 text-xs leading-relaxed ${
                            notice.tone === 'success'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                              : 'border-red-200 bg-red-50 text-red-900'
                          }`}
                        >
                          {notice.text}
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>

                {model.conflicts.length > 0 ? (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-red-900">
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      Declared Conflicts ({model.conflicts.length})
                    </div>
                    <ul className="space-y-1 text-[11px] text-red-800">
                      {model.conflicts.map((conflict) => (
                        <li key={conflict.id}>
                          <span className="font-semibold">{conflict.name}</span>: {conflict.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                    Isolated per project — installing here never modifies other projects.
                  </div>
                )}
              </aside>
            </div>
          </section>

          {/* Saved Presentation Screenshot Preview (outside captureRef to prevent nested screenshots) */}
          {showPreviewSection ? (
            <section
              data-snapshot-ignore="true"
              className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                    Presentation Screenshot Preview
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Captured starting from the title downward so catalog cards display the component heading and specs cleanly.
                  </p>
                </div>
                {snapshotRecord && snapshotVisibility.showInspectButton ? (
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <Maximize2 className="h-3 w-3" aria-hidden="true" />
                    Inspect Full Image
                  </button>
                ) : null}
              </div>
              {snapshotInput && snapshotVisibility.active && snapshotVisibility.showFeaturedImages ? (
                <div className="max-w-3xl overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  <FeaturedImageBanner
                    kernel={kernel}
                    input={snapshotInput}
                    snapshotRecord={snapshotRecord}
                    fallback={liveFallback}
                    onCaptureOverride={handleCapturePresentationPage}
                  />
                </div>
              ) : liveFallback ? (
                <div className="max-w-3xl overflow-hidden rounded-xl border border-slate-200 bg-slate-50 aspect-[16/9]">
                  {liveFallback}
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Section Tabs */}
          <div
            role="tablist"
            aria-label="Package presentation sections"
            className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2"
          >
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' ? (
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                        isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {tab.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Tab 1: Overview & Dimensions */}
          {activeTab === 'overview' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 space-y-5">
                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <Maximize2 className="h-4 w-4 text-slate-700" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-slate-900">
                      Dimensions, Layout & Technical Specs
                    </h2>
                  </div>

                  {(['layout', 'footprint', 'runtime', 'identity'] as const).map((groupKey) => {
                    const items = groupedDimensions[groupKey];
                    if (items.length === 0) return null;
                    const heading =
                      groupKey === 'layout'
                        ? 'Layout & Viewport Dimensions'
                        : groupKey === 'footprint'
                          ? 'Component Footprint'
                          : groupKey === 'runtime'
                            ? 'Runtime & Surface'
                            : 'Package Identity';
                    return (
                      <div key={groupKey} className="space-y-2">
                        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          {heading}
                        </h3>
                        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {items.map((spec) => (
                            <div
                              key={`${spec.group}-${spec.label}`}
                              className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5"
                            >
                              <dt className="text-[11px] text-slate-500">{spec.label}</dt>
                              <dd className="mt-0.5 font-mono text-xs font-semibold text-slate-900 break-words">
                                {spec.value}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    );
                  })}
                </section>

                {websiteWidget ? (
                  <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                    <h2 className="text-sm font-bold text-slate-900">Usage Snippet</h2>
                    <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-slate-100">
                      {websiteWidget.usageSnippet}
                    </pre>
                  </section>
                ) : null}

                {model.presets.length > 0 ? (
                  <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-slate-700" aria-hidden="true" />
                      <h2 className="text-sm font-bold text-slate-900">
                        Included Theme Presets ({model.presets.length})
                      </h2>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {model.presets.map((preset) => (
                        <div
                          key={preset.id}
                          className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-1"
                        >
                          <p className="text-xs font-semibold text-slate-900">{preset.name}</p>
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            {preset.description}
                          </p>
                          <p className="font-mono text-[10px] text-slate-500 pt-1">
                            {preset.requiredCount} required · {preset.recommendedCount} optional
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null}
              </div>

              <div className="lg:col-span-5 space-y-5">
                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <h2 className="text-sm font-bold text-slate-900">
                    Capabilities & Permissions
                  </h2>

                  {model.permissions.length > 0 ? (
                    <div className="space-y-1.5">
                      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Declared Permissions
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {model.permissions.map((perm) => (
                          <span
                            key={perm}
                            className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-800"
                          >
                            {perm}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {model.supports.length > 0 ? (
                    <div className="space-y-1.5">
                      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Supported Features
                      </h3>
                      <ul className="space-y-1 text-xs text-slate-700">
                        {model.supports.map((item) => (
                          <li key={item} className="flex items-center gap-2">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {model.targetSlots.length > 0 ? (
                    <div className="space-y-1.5">
                      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        {kind === 'theme' ? 'Widget Areas' : 'Target Slots'}
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {model.targetSlots.map((slot) => (
                          <span
                            key={slot}
                            className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700"
                          >
                            {slot}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {model.typography ? (
                    <div className="space-y-1.5">
                      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Typography Tokens
                      </h3>
                      <dl className="space-y-1 text-xs">
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Display</dt>
                          <dd className="font-mono text-slate-800 truncate">{model.typography.displayFont}</dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Body</dt>
                          <dd className="font-mono text-slate-800 truncate">{model.typography.bodyFont}</dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Mono</dt>
                          <dd className="font-mono text-slate-800 truncate">{model.typography.monoFont}</dd>
                        </div>
                      </dl>
                    </div>
                  ) : null}
                </section>

                {model.masterMemberships.length > 0 ? (
                  <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <Boxes className="h-4 w-4 text-slate-700" aria-hidden="true" />
                      <h2 className="text-sm font-bold text-slate-900">
                        Part of Master Suites ({model.masterMemberships.length})
                      </h2>
                    </div>
                    <div className="space-y-2">
                      {model.masterMemberships.map((suite) => (
                        <div
                          key={suite.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">{suite.name}</p>
                            {suite.version ? (
                              <p className="font-mono text-[10px] text-slate-500">v{suite.version}</p>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              navigateWithValdevra(
                                cmsRoutes.catalogMasterPlugin(suite.id, {
                                  from: 'catalog-master-plugins',
                                  projectId: targetProject?.projectId ?? undefined,
                                })
                              )
                            }
                            className="text-xs font-semibold text-slate-700 hover:text-slate-900 hover:underline shrink-0 cursor-pointer"
                          >
                            View Suite
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Tab 2: Dependencies */}
          {activeTab === 'dependencies' ? (
            <div className="space-y-5">
              <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Link2 className="h-4 w-4 text-slate-700" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-slate-900">
                      {kind === 'master-plugin'
                        ? `Included Suite Plugins (${model.internalDependencies.length})`
                        : `Internal Plugin & Suite Dependencies (${model.internalDependencies.length})`}
                    </h2>
                  </div>
                  {targetProject ? (
                    <span className="text-xs text-slate-500">
                      Checked against <strong className="text-slate-700">{targetProject.name}</strong>
                    </span>
                  ) : null}
                </div>

                {model.internalDependencies.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No internal plugin dependencies declared. This component can be installed standalone.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                    {model.internalDependencies.map((dep) => (
                      <div
                        key={`${dep.kind}-${dep.id}`}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900">{dep.name}</span>
                            <RoleBadge role={dep.role} />
                            {dep.version ? (
                              <span className="font-mono text-[11px] text-slate-500">
                                {dep.version}
                              </span>
                            ) : null}
                          </div>
                          <p className="font-mono text-[11px] text-slate-500">{dep.id}</p>
                          {dep.note ? <p className="text-xs text-slate-600">{dep.note}</p> : null}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <StatusBadge status={dep.statusInProject} />
                          {targetProject &&
                          dep.kind === 'plugin' &&
                          dep.inCatalog &&
                          dep.statusInProject === 'not-installed' ? (
                            <button
                              type="button"
                              disabled={!canManage || busyAction !== null}
                              onClick={() => void handleInstallDependency(dep)}
                              className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                            >
                              {busyAction === `dep:${dep.id}` ? (
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <Download className="h-3 w-3" aria-hidden="true" />
                              )}
                              Install
                            </button>
                          ) : null}
                          {dep.href ? (
                            <button
                              type="button"
                              onClick={() => navigateWithValdevra(dep.href!)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              Details
                              <ArrowRight className="h-3 w-3" aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {model.packageDependencies.length > 0 ? (
                <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Package className="h-4 w-4 text-slate-700" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-slate-900">
                      Package Dependencies ({model.packageDependencies.length})
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {model.packageDependencies.map((pkg) => (
                      <div
                        key={pkg.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2"
                      >
                        <span className="font-mono text-xs font-semibold text-slate-900 truncate">
                          {pkg.name}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 shrink-0">
                          {pkg.version ?? pkg.role}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">
                  Used By Other Plugins & Themes ({model.dependents.length})
                </h2>
                {model.dependents.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No other plugins or themes currently declare this component as a dependency.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {model.dependents.map((dep) => (
                      <button
                        key={`${dep.kind}-${dep.id}-${dep.relation}`}
                        type="button"
                        onClick={() => dep.href && navigateWithValdevra(dep.href)}
                        className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 text-left hover:border-slate-300 hover:bg-white cursor-pointer"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {dep.name}
                            </span>
                            <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600 shrink-0">
                              {dep.relation.replace(/-/g, ' ')}
                            </span>
                          </div>
                          <p className="font-mono text-[10px] text-slate-500 truncate">{dep.id}</p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                          Open presentation
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          ) : null}

          {/* Tab 3: Independent Projects Status Matrix */}
          {activeTab === 'projects' ? (
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Independent Project Installation Matrix ({model.projectMatrix.length})
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Each project keeps its own installed copy, configuration, and activation state. Installing or removing here affects only that project.
                </p>
              </div>

              {model.projectMatrix.length === 0 ? (
                <p className="text-xs text-slate-500">No projects configured yet.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5">Project</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {model.projectMatrix.map((row) => (
                        <tr
                          key={row.projectId}
                          className={
                            row.projectId === targetProject?.projectId ? 'bg-sky-50/40' : 'bg-white'
                          }
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-900">{row.name}</span>
                              {row.isRootProject ? (
                                <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                  Root
                                </span>
                              ) : null}
                            </div>
                            <div className="font-mono text-[10px] text-slate-500">{row.slug}</div>
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={row.status} />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1.5">
                              {kind !== 'website-widget' && !row.installed ? (
                                <button
                                  type="button"
                                  disabled={!canManage || busyAction !== null}
                                  onClick={() =>
                                    void handleInstallInProject(row.projectId, row.name)
                                  }
                                  className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                                >
                                  Install
                                </button>
                              ) : !row.active &&
                                (kind === 'plugin' ||
                                  kind === 'theme' ||
                                  kind === 'dashboard-theme' ||
                                  kind === 'master-plugin') ? (
                                <button
                                  type="button"
                                  disabled={!canManage || busyAction !== null}
                                  onClick={() =>
                                    void handleActivateInProject(row.projectId, row.name)
                                  }
                                  className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                                >
                                  Activate
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-500">
                                  {row.active ? 'Configured' : 'Available'}
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}

          {/* Tab 4: Related Items */}
          {activeTab === 'related' ? (
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900">
                Related {model.surfaceLabel}s ({model.relatedItems.length})
              </h2>
              {model.relatedItems.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No related items found in the same category or suite.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {model.relatedItems.map((rel) => (
                    <button
                      key={`${rel.kind}-${rel.id}`}
                      type="button"
                      onClick={() => navigateWithValdevra(rel.href)}
                      className="flex flex-col justify-between gap-2.5 rounded-lg border border-slate-200 bg-slate-50/50 p-4 text-left hover:border-slate-300 hover:bg-white cursor-pointer"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900">{rel.name}</span>
                          <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 shrink-0">
                            v{rel.version}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {rel.category} · {rel.surfaceLabel}
                        </p>
                        <p className="text-xs text-slate-600 line-clamp-2">{rel.description}</p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-800">
                        View & Install
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          ) : null}
        </div>
      </div>

      {/* Screenshot Lightbox Modal */}
      {lightboxOpen && snapshotRecord && snapshotInput ? (
        <FeaturedImageModal
          kernel={kernel}
          input={snapshotInput}
          record={snapshotRecord}
          onClose={() => setLightboxOpen(false)}
          onRecapture={handleCapturePresentationPage}
        />
      ) : null}
    </div>
  );
}
