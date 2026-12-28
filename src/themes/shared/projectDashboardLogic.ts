/**
 * Pure, deterministic helpers for project-scoped dashboard redirects and
 * unified "Project Dashboard" button settings across all Valdevra themes.
 */

export const PROJECT_DASHBOARD_SETTINGS_KEY = '__projectDashboard' as const;
export const PROJECT_DASHBOARD_MENU_ITEM_ID = '__valdevra-project-dashboard' as const;

export type ThemeDashboardTargetSection =
  | 'overview'
  | 'content'
  | 'themes'
  | 'plugins'
  | 'settings';

export type ThemeDashboardButtonVariant = 'outline' | 'solid' | 'subtle';
export type ThemeDashboardButtonPlacement = 'header' | 'after-logo' | 'top-right' | 'both';
export type ThemeDashboardButtonSize = 'xs' | 'sm' | 'md';

export interface ThemeProjectDashboardSettings {
  enabled: boolean;
  label: string;
  targetSection: ThemeDashboardTargetSection;
  showProjectName: boolean;
  variant: ThemeDashboardButtonVariant;
  placement: ThemeDashboardButtonPlacement;
  size: ThemeDashboardButtonSize;
  iconOnly: boolean;
  offsetTopPx: number;
  offsetRightPx: number;
}

export const DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS: ThemeProjectDashboardSettings = {
  enabled: true,
  label: 'Dashboard',
  targetSection: 'overview',
  showProjectName: false,
  variant: 'outline',
  placement: 'header',
  size: 'sm',
  iconOnly: false,
  offsetTopPx: 12,
  offsetRightPx: 12,
};

const VALID_TARGET_SECTIONS = new Set<ThemeDashboardTargetSection>([
  'overview',
  'content',
  'themes',
  'plugins',
  'settings',
]);

const VALID_VARIANTS = new Set<ThemeDashboardButtonVariant>(['outline', 'solid', 'subtle']);
const VALID_PLACEMENTS = new Set<ThemeDashboardButtonPlacement>([
  'after-logo',
  'top-right',
  'header',
  'both',
]);
const VALID_SIZES = new Set<ThemeDashboardButtonSize>(['xs', 'sm', 'md']);

function clampOffsetPx(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(8, Math.min(96, Math.round(value)));
}

function encodeProjectSegment(projectId: string): string {
  const cleaned = (projectId || '').trim() || 'project-default';
  return encodeURIComponent(cleaned);
}

/**
 * Resolves the safe, canonical project dashboard root path for a theme.
 */
export function getProjectDashboardRoot(projectId: string | undefined | null): string {
  return `/admin/projects/${encodeProjectSegment(projectId ?? '')}`;
}

/**
 * Rewrites ANY `/admin` path (including Studio root `/admin`, global routes
 * like `/admin/content`, or cross-project URLs `/admin/projects/:other/...`)
 * strictly into the specified owning project `/admin/projects/:projectId/...`.
 *
 * Non-admin paths are returned unchanged.
 */
export function resolveThemeProjectHref(
  projectId: string | undefined | null,
  rawHref?: string | null
): string {
  const projectRoot = getProjectDashboardRoot(projectId);
  const trimmed = (rawHref ?? '').trim();
  if (!trimmed || trimmed === '/admin' || trimmed === '/admin/') {
    return projectRoot;
  }

  // Only rewrite /admin routes; leave public/external URLs alone
  if (!trimmed.startsWith('/admin')) {
    return trimmed;
  }

  const qIndex = trimmed.indexOf('?');
  const hIndex = trimmed.indexOf('#');
  let splitAt = trimmed.length;
  if (qIndex >= 0 && qIndex < splitAt) splitAt = qIndex;
  if (hIndex >= 0 && hIndex < splitAt) splitAt = hIndex;

  const pathPart = trimmed.slice(0, splitAt).replace(/\/+$/, '') || '/admin';
  const suffix = trimmed.slice(splitAt);

  if (pathPart === '/admin') {
    return `${projectRoot}${suffix}`;
  }

  const rest = pathPart.slice('/admin/'.length);

  // If URL already targets /admin/projects/:someId(/...), force it back to THIS projectId
  if (rest === 'projects' || rest === 'projects/new') {
    return `${projectRoot}${suffix}`;
  }
  if (rest.startsWith('projects/')) {
    const segs = rest.slice('projects/'.length).split('/').filter(Boolean);
    const tail = segs.slice(1).join('/');
    return `${tail ? `${projectRoot}/${tail}` : projectRoot}${suffix}`;
  }

  // Map known global admin sections cleanly to their project-scoped equivalents
  if (
    rest === 'content' ||
    rest.startsWith('content/') ||
    rest === 'media' ||
    rest === 'menus' ||
    rest === 'themes' ||
    rest.startsWith('themes/') ||
    rest === 'dashboard-themes' ||
    rest.startsWith('dashboard-themes/') ||
    rest === 'dashboard-theme' ||
    rest.startsWith('dashboard-theme/') ||
    rest === 'plugins' ||
    rest.startsWith('plugins/') ||
    rest === 'catalog' ||
    rest.startsWith('catalog/') ||
    rest === 'core' ||
    rest.startsWith('core/') ||
    rest === 'api' ||
    rest.startsWith('api/') ||
    rest === 'databases' ||
    rest === 'settings' ||
    rest.startsWith('settings/') ||
    rest === 'users' ||
    rest === 'domains' ||
    rest === 'dns' ||
    rest === 'deployments' ||
    rest === 'environments' ||
    rest === 'backups' ||
    rest === 'monitoring' ||
    rest.startsWith('ext/')
  ) {
    if (rest.startsWith('settings/')) {
      return `${projectRoot}/settings${suffix}`;
    }
    return `${projectRoot}/${rest}${suffix}`;
  }

  // Known plugin console shorthand route -> keep inside this project
  if (rest === 'social-master' || rest.startsWith('social-master/')) {
    return `${projectRoot}/plugins/valdevra-social-master${suffix}`;
  }

  // Never fall back to Studio root or another project
  return `${projectRoot}${suffix}`;
}

/**
 * Extracts validated per-theme Project Dashboard redirect settings from a
 * theme customizer map, always defaulting strictly to the owning project overview.
 */
export function resolveThemeProjectDashboardSettings(
  customizer?: Record<string, unknown> | null
): ThemeProjectDashboardSettings {
  const raw =
    customizer &&
    typeof customizer[PROJECT_DASHBOARD_SETTINGS_KEY] === 'object' &&
    customizer[PROJECT_DASHBOARD_SETTINGS_KEY] !== null
      ? (customizer[PROJECT_DASHBOARD_SETTINGS_KEY] as Record<string, unknown>)
      : {};

  const enabled =
    typeof raw.enabled === 'boolean'
      ? raw.enabled
      : DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS.enabled;

  const label =
    typeof raw.label === 'string' && raw.label.trim().length > 0
      ? raw.label.trim().slice(0, 36)
      : DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS.label;

  const targetSection =
    typeof raw.targetSection === 'string' &&
    VALID_TARGET_SECTIONS.has(raw.targetSection as ThemeDashboardTargetSection)
      ? (raw.targetSection as ThemeDashboardTargetSection)
      : DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS.targetSection;

  const showProjectName =
    typeof raw.showProjectName === 'boolean'
      ? raw.showProjectName
      : DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS.showProjectName;

  const variant =
    typeof raw.variant === 'string' && VALID_VARIANTS.has(raw.variant as ThemeDashboardButtonVariant)
      ? (raw.variant as ThemeDashboardButtonVariant)
      : DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS.variant;

  const placement =
    typeof raw.placement === 'string' &&
    VALID_PLACEMENTS.has(raw.placement as ThemeDashboardButtonPlacement)
      ? (raw.placement as ThemeDashboardButtonPlacement)
      : DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS.placement;

  const size =
    typeof raw.size === 'string' && VALID_SIZES.has(raw.size as ThemeDashboardButtonSize)
      ? (raw.size as ThemeDashboardButtonSize)
      : DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS.size;

  const iconOnly =
    typeof raw.iconOnly === 'boolean'
      ? raw.iconOnly
      : DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS.iconOnly;

  const offsetTopPx = clampOffsetPx(
    raw.offsetTopPx,
    DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS.offsetTopPx
  );
  const offsetRightPx = clampOffsetPx(
    raw.offsetRightPx,
    DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS.offsetRightPx
  );

  return {
    enabled,
    label,
    targetSection,
    showProjectName,
    variant,
    placement,
    size,
    iconOnly,
    offsetTopPx,
    offsetRightPx,
  };
}

export interface ReturnToProjectPluginConfigInput {
  enforceTopRight?: boolean;
  requireDashboardPermission?: boolean;
  allowThemeOverrides?: boolean;
  defaultLabel?: string;
  defaultSize?: ThemeDashboardButtonSize;
  defaultVariant?: ThemeDashboardButtonVariant;
  defaultOffsetTopPx?: number;
  defaultOffsetRightPx?: number;
}

/**
 * Resolves the effective button settings for a theme by combining global
 * Return to Project plugin defaults with per-theme overrides (when permitted).
 */
export function resolveEffectiveDashboardSettings(
  customizer?: Record<string, unknown> | null,
  pluginConfig?: ReturnToProjectPluginConfigInput | null
): ThemeProjectDashboardSettings {
  const rawTheme =
    customizer &&
    typeof customizer[PROJECT_DASHBOARD_SETTINGS_KEY] === 'object' &&
    customizer[PROJECT_DASHBOARD_SETTINGS_KEY] !== null
      ? (customizer[PROJECT_DASHBOARD_SETTINGS_KEY] as Record<string, unknown>)
      : {};

  const pluginDefaults: Partial<ThemeProjectDashboardSettings> = {};
  if (pluginConfig) {
    if (typeof pluginConfig.defaultLabel === 'string' && pluginConfig.defaultLabel.trim()) {
      pluginDefaults.label = pluginConfig.defaultLabel.trim().slice(0, 36);
    }
    if (pluginConfig.defaultSize && VALID_SIZES.has(pluginConfig.defaultSize)) {
      pluginDefaults.size = pluginConfig.defaultSize;
    }
    if (pluginConfig.defaultVariant && VALID_VARIANTS.has(pluginConfig.defaultVariant)) {
      pluginDefaults.variant = pluginConfig.defaultVariant;
    }
    if (pluginConfig.defaultOffsetTopPx !== undefined) {
      pluginDefaults.offsetTopPx = clampOffsetPx(
        pluginConfig.defaultOffsetTopPx,
        DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS.offsetTopPx
      );
    }
    if (pluginConfig.defaultOffsetRightPx !== undefined) {
      pluginDefaults.offsetRightPx = clampOffsetPx(
        pluginConfig.defaultOffsetRightPx,
        DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS.offsetRightPx
      );
    }
  }

  const allowOverrides = pluginConfig?.allowThemeOverrides !== false;
  const mergedRaw = allowOverrides ? { ...pluginDefaults, ...rawTheme } : { ...pluginDefaults };
  const resolved = resolveThemeProjectDashboardSettings({
    [PROJECT_DASHBOARD_SETTINGS_KEY]: mergedRaw,
  });

  if (pluginConfig?.enforceTopRight) {
    // Global enforcement guarantees EVERY theme places the Return to Project
    // Dashboard link inside its menu (not floating over the logo), even if the
    // theme does not declare or render <ProjectDashboardButton /> itself.
    return {
      ...resolved,
      enabled: true,
      iconOnly: false,
      placement: 'header',
    };
  }
  return resolved;
}

export interface AfterLogoAnchorRect {
  top: number;
  right: number;
  height: number;
}

export interface AfterLogoButtonPosition {
  top: number;
  left: number;
  anchored: boolean;
}

/**
 * Pure geometry helper computing fixed viewport coordinates for the icon-only
 * Return to Project Dashboard button immediately after the theme logo on the left.
 */
export function computeAfterLogoButtonPosition(
  logoRect: AfterLogoAnchorRect | null,
  viewport: { width: number; height: number },
  buttonSizePx: number,
  fallback: { topPx: number; leftPx?: number } = { topPx: 12, leftPx: 12 },
  gapPx = 8
): AfterLogoButtonPosition {
  const safeSize = Math.max(24, Math.min(48, Math.round(buttonSizePx)));
  const maxLeft = Math.max(8, Math.round(viewport.width - safeSize - 8));
  const maxTop = Math.max(4, Math.round(viewport.height - safeSize - 4));

  if (!logoRect || logoRect.height <= 0 || logoRect.right <= 0) {
    const left = Math.max(8, Math.min(maxLeft, Math.round(fallback.leftPx ?? 12)));
    const top = Math.max(4, Math.min(maxTop, Math.round(fallback.topPx)));
    return { top, left, anchored: false };
  }

  const desiredLeft = Math.round(logoRect.right + gapPx);
  const desiredTop = Math.round(logoRect.top + (logoRect.height - safeSize) / 2);
  return {
    top: Math.max(4, Math.min(maxTop, desiredTop)),
    left: Math.max(8, Math.min(maxLeft, desiredLeft)),
    anchored: true,
  };
}

const PROJECT_ADMIN_ROLE_IDS = new Set([
  'owner',
  'admin',
  'role-superadmin',
  'role-admin',
  'project-owner',
  'project-admin',
]);

const PROJECT_ADMIN_PERMISSIONS = new Set([
  '*',
  'settings:read',
  'settings:write',
  'projects:settings:read',
  'projects:settings:write',
  'projects:users:manage',
  'projects:root:manage',
]);

/**
 * Pure RBAC guard deciding whether the current user is allowed to see the
 * "Return to Project Dashboard" menu link on a frontend theme.
 *
 * Strictly restricted to authorized users who administrate the owning project:
 * - Anonymous / signed-out visitors: denied.
 * - Read-only viewers, editors, authors, or non-admin project members: denied.
 * - Platform SuperAdmins / Admins (with settings:write): allowed.
 * - Project members with `owner`/`admin` role or explicit admin custom permissions: allowed.
 */
export function canUserAccessProjectDashboard(options: {
  projectId: string | undefined | null;
  activeUserId: string | undefined | null;
  isPlatformSuperAdmin: boolean;
  hasWriteOrSettingsAccess: boolean;
  projectMembers?: ReadonlyArray<{
    projectId: string;
    userId: string;
    roleId: string;
    customPermissions?: ReadonlyArray<string>;
  }>;
  requireDashboardPermission?: boolean;
}): boolean {
  const userId = (options.activeUserId ?? '').trim();
  if (!userId) return false;

  // If the plugin explicitly disabled strict RBAC, any signed-in user may see it.
  if (options.requireDashboardPermission === false) return true;

  // Platform superadmins always administrate every project.
  if (options.isPlatformSuperAdmin) return true;

  const projectId = (options.projectId ?? '').trim();
  if (projectId && Array.isArray(options.projectMembers)) {
    const member = options.projectMembers.find(
      (m) => m.projectId === projectId && m.userId === userId
    );
    if (member) {
      if (PROJECT_ADMIN_ROLE_IDS.has(member.roleId)) {
        return true;
      }
      if (
        Array.isArray(member.customPermissions) &&
        member.customPermissions.some((perm: string) => PROJECT_ADMIN_PERMISSIONS.has(perm))
      ) {
        return true;
      }
    }
  }

  // Global admin fallback (caller passes platform admin / settings:write access only).
  return options.hasWriteOrSettingsAccess;
}

/**
 * Returns a shallow copy of `customizer` with updated Project Dashboard settings
 * stored under the reserved key without mutating existing schema fields.
 */
export function mergeThemeProjectDashboardSettings(
  customizer: Record<string, unknown> | undefined | null,
  patch: Partial<ThemeProjectDashboardSettings>
): Record<string, unknown> {
  const base = customizer ? { ...customizer } : {};
  const current = resolveThemeProjectDashboardSettings(base);
  const next = resolveThemeProjectDashboardSettings({
    [PROJECT_DASHBOARD_SETTINGS_KEY]: {
      ...current,
      ...patch,
    },
  });
  return {
    ...base,
    [PROJECT_DASHBOARD_SETTINGS_KEY]: next,
  };
}

/**
 * Resolves the default redirect href for a theme's Project Dashboard button.
 */
export function getDefaultDashboardHrefForSettings(
  projectId: string | undefined | null,
  settings: ThemeProjectDashboardSettings
): string {
  const root = getProjectDashboardRoot(projectId);
  if (settings.targetSection === 'overview') return root;
  return `${root}/${settings.targetSection}`;
}

/**
 * Rewrites any menu links targeting `/admin...` so they strictly navigate to the
 * owning project dashboard instead of Studio root or another project.
 */
export function scopeMenusToProject<
  TMenu extends { items: ReadonlyArray<{ href: string }> },
>(menus: ReadonlyArray<TMenu>, projectId: string | undefined | null): TMenu[] {
  return menus.map((menu) => ({
    ...menu,
    items: menu.items.map((item) =>
      typeof item.href === 'string' && item.href.startsWith('/admin')
        ? { ...item, href: resolveThemeProjectHref(projectId, item.href) }
        : item
    ),
  }));
}

export interface DashboardMenuItemLike {
  id: string;
  label: string;
  href: string;
  order?: number;
}

export function isDashboardMenuItem(item: { id?: string; href?: string }): boolean {
  if (item.id === PROJECT_DASHBOARD_MENU_ITEM_ID) return true;
  return false;
}

function isAdminHref(href: unknown): boolean {
  if (typeof href !== 'string') return false;
  const trimmed = href.trim();
  return (
    trimmed === '/admin' ||
    trimmed.startsWith('/admin/') ||
    trimmed.startsWith('/admin?') ||
    trimmed.startsWith('/admin#')
  );
}

/**
 * Ensures the "Return to Project Dashboard" item is present inside EVERY menu
 * across all themes when `allowed` is true — even for themes that do not render
 * `<ProjectDashboardButton />` themselves.
 *
 * When `allowed` is false (anonymous users, viewers, editors, or non-admin
 * members), strips the synthetic dashboard item and any `/admin` links so
 * unauthorized visitors never see administrative navigation entries.
 */
export function injectDashboardMenuItem<
  TItem extends DashboardMenuItemLike,
  TMenu extends { id: string; name: string; location: string; items: TItem[]; updatedAt: string },
>(
  menus: ReadonlyArray<TMenu>,
  options: {
    allowed: boolean;
    label: string;
    href: string;
  }
): TMenu[] {
  if (!options.allowed) {
    return menus.map((menu) => ({
      ...menu,
      items: menu.items.filter(
        (item) => item.id !== PROJECT_DASHBOARD_MENU_ITEM_ID && !isAdminHref(item.href)
      ),
    }));
  }

  const label = options.label.trim() || 'Dashboard';
  const href = options.href.trim() || '/admin/projects/project-default';
  const dashboardItem = {
    id: PROJECT_DASHBOARD_MENU_ITEM_ID,
    label,
    href,
    order: 9999,
  } as TItem;

  if (menus.length === 0) {
    return [
      {
        id: 'menu-primary-auto',
        name: 'Primary Menu',
        location: 'primary',
        items: [dashboardItem],
        updatedAt: new Date(0).toISOString(),
      } as TMenu,
    ];
  }

  return menus.map((menu) => {
    const cleaned = menu.items.filter((item) => item.id !== PROJECT_DASHBOARD_MENU_ITEM_ID);
    const alreadyLinksToSameHref = cleaned.some((item) => item.href === href);
    if (alreadyLinksToSameHref) {
      return { ...menu, items: cleaned };
    }
    return {
      ...menu,
      items: [...cleaned, dashboardItem],
    };
  });
}

/**
 * Slices regular menu items to `maxRegularItems` for compact desktop nav bars
 * while ALWAYS preserving the injected Project Dashboard menu item at the end.
 */
export function sliceMenuItemsPreservingDashboard<TItem extends { id: string; href?: string }>(
  items: ReadonlyArray<TItem>,
  maxRegularItems: number
): TItem[] {
  const regular = items.filter((item) => !isDashboardMenuItem(item));
  const dashboard = items.filter((item) => isDashboardMenuItem(item));
  return [...regular.slice(0, maxRegularItems), ...dashboard];
}

