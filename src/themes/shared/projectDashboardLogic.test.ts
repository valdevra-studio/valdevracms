import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS,
  PROJECT_DASHBOARD_MENU_ITEM_ID,
  PROJECT_DASHBOARD_SETTINGS_KEY,
  canUserAccessProjectDashboard,
  computeAfterLogoButtonPosition,
  getDefaultDashboardHrefForSettings,
  getProjectDashboardRoot,
  injectDashboardMenuItem,
  mergeThemeProjectDashboardSettings,
  resolveEffectiveDashboardSettings,
  resolveThemeProjectDashboardSettings,
  resolveThemeProjectHref,
  scopeMenusToProject,
  sliceMenuItemsPreservingDashboard,
} from './projectDashboardLogic';

test('getProjectDashboardRoot always returns canonical project route', () => {
  assert.equal(getProjectDashboardRoot('proj-alpha'), '/admin/projects/proj-alpha');
  assert.equal(getProjectDashboardRoot('my project/1'), '/admin/projects/my%20project%2F1');
  assert.equal(getProjectDashboardRoot(''), '/admin/projects/project-default');
  assert.equal(getProjectDashboardRoot(undefined), '/admin/projects/project-default');
});

test('resolveThemeProjectHref never escapes to Studio root or another project', () => {
  assert.equal(resolveThemeProjectHref('proj-a', '/admin'), '/admin/projects/proj-a');
  assert.equal(resolveThemeProjectHref('proj-a', '/admin/'), '/admin/projects/proj-a');
  assert.equal(resolveThemeProjectHref('proj-a', undefined), '/admin/projects/proj-a');
  assert.equal(resolveThemeProjectHref('proj-a', '/admin/projects'), '/admin/projects/proj-a');
  assert.equal(resolveThemeProjectHref('proj-a', '/admin/projects/new'), '/admin/projects/proj-a');

  // Cross-project escape attempts are rewritten back to the owning project
  assert.equal(
    resolveThemeProjectHref('proj-a', '/admin/projects/proj-b'),
    '/admin/projects/proj-a'
  );
  assert.equal(
    resolveThemeProjectHref('proj-a', '/admin/projects/proj-b/themes/valdevra-store-pro'),
    '/admin/projects/proj-a/themes/valdevra-store-pro'
  );
  assert.equal(
    resolveThemeProjectHref('proj-a', '/admin/projects/proj-b/content?tab=posts#top'),
    '/admin/projects/proj-a/content?tab=posts#top'
  );

  // Global admin subpaths map strictly inside owning project
  assert.equal(
    resolveThemeProjectHref('proj-a', '/admin/content'),
    '/admin/projects/proj-a/content'
  );
  assert.equal(
    resolveThemeProjectHref('proj-a', '/admin/themes/valdevra-store-pro'),
    '/admin/projects/proj-a/themes/valdevra-store-pro'
  );
  assert.equal(
    resolveThemeProjectHref('proj-a', '/admin/plugins'),
    '/admin/projects/proj-a/plugins'
  );
  assert.equal(
    resolveThemeProjectHref('proj-a', '/admin/catalog/master-plugins'),
    '/admin/projects/proj-a/catalog/master-plugins'
  );
  assert.equal(
    resolveThemeProjectHref('proj-a', '/admin/social-master'),
    '/admin/projects/proj-a/plugins/valdevra-social-master'
  );
  assert.equal(
    resolveThemeProjectHref('proj-a', '/admin/settings/general'),
    '/admin/projects/proj-a/settings'
  );
  // Unknown Studio-only path safely falls back to owning project dashboard
  assert.equal(
    resolveThemeProjectHref('proj-a', '/admin/extensions/health'),
    '/admin/projects/proj-a'
  );

  // Non-admin links remain untouched
  assert.equal(resolveThemeProjectHref('proj-a', '/about'), '/about');
  assert.equal(resolveThemeProjectHref('proj-a', 'https://example.com'), 'https://example.com');
});

test('resolveThemeProjectDashboardSettings provides safe defaults and sanitizes overrides', () => {
  assert.deepEqual(
    resolveThemeProjectDashboardSettings(undefined),
    DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS
  );

  const custom = resolveThemeProjectDashboardSettings({
    [PROJECT_DASHBOARD_SETTINGS_KEY]: {
      enabled: false,
      label: '  Studio Back  ',
      targetSection: 'themes',
      showProjectName: true,
      variant: 'solid',
      placement: 'both',
      size: 'xs',
      iconOnly: true,
      offsetTopPx: 4,
      offsetRightPx: 250,
    },
  });
  assert.deepEqual(custom, {
    enabled: false,
    label: 'Studio Back',
    targetSection: 'themes',
    showProjectName: true,
    variant: 'solid',
    placement: 'both',
    size: 'xs',
    iconOnly: true,
    offsetTopPx: 8,
    offsetRightPx: 96,
  });

  const invalid = resolveThemeProjectDashboardSettings({
    [PROJECT_DASHBOARD_SETTINGS_KEY]: {
      label: '   ',
      targetSection: 'studio-root',
      variant: 'neon-glow',
    },
  });
  assert.deepEqual(invalid, DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS);
});

test('mergeThemeProjectDashboardSettings preserves existing theme fields', () => {
  const original = { accentColor: '#2563eb', showSidebar: true };
  const updated = mergeThemeProjectDashboardSettings(original, {
    targetSection: 'content',
    variant: 'subtle',
  });
  assert.equal(updated.accentColor, '#2563eb');
  assert.equal(updated.showSidebar, true);
  assert.deepEqual(resolveThemeProjectDashboardSettings(updated), {
    ...DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS,
    targetSection: 'content',
    variant: 'subtle',
  });
});

test('getDefaultDashboardHrefForSettings maps targets strictly inside owning project', () => {
  assert.equal(
    getDefaultDashboardHrefForSettings('proj-1', {
      ...DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS,
      targetSection: 'overview',
    }),
    '/admin/projects/proj-1'
  );
  assert.equal(
    getDefaultDashboardHrefForSettings('proj-1', {
      ...DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS,
      targetSection: 'plugins',
    }),
    '/admin/projects/proj-1/plugins'
  );
});

test('scopeMenusToProject rewrites /admin menu links without altering site links', () => {
  const menus = [
    {
      id: 'footer',
      items: [
        { id: '1', label: 'Home', href: '/' },
        { id: '2', label: 'Admin Console', href: '/admin' },
        { id: '3', label: 'Other Project', href: '/admin/projects/other/content' },
        { id: '4', label: 'Docs', href: 'https://example.com' },
      ],
    },
  ];
  const scoped = scopeMenusToProject(menus, 'proj-beta');
  assert.deepEqual(
    scoped[0].items.map((i) => i.href),
    [
      '/',
      '/admin/projects/proj-beta',
      '/admin/projects/proj-beta/content',
      'https://example.com',
    ]
  );
});

test('canUserAccessProjectDashboard strictly gates menu link visibility to project administrators', () => {
  const members = [
    { projectId: 'proj-a', userId: 'u-viewer', roleId: 'viewer' },
    { projectId: 'proj-a', userId: 'u-editor', roleId: 'editor' },
    { projectId: 'proj-a', userId: 'u-owner', roleId: 'owner' },
    { projectId: 'proj-a', userId: 'u-admin', roleId: 'admin' },
    {
      projectId: 'proj-a',
      userId: 'u-delegated',
      roleId: 'contributor',
      customPermissions: ['projects:settings:write'],
    },
  ];

  // Anonymous / signed-out visitors never see the link
  assert.equal(
    canUserAccessProjectDashboard({
      projectId: 'proj-a',
      activeUserId: null,
      isPlatformSuperAdmin: false,
      hasWriteOrSettingsAccess: false,
      projectMembers: members,
    }),
    false
  );

  // Platform superadmin always sees it
  assert.equal(
    canUserAccessProjectDashboard({
      projectId: 'proj-a',
      activeUserId: 'u-super',
      isPlatformSuperAdmin: true,
      hasWriteOrSettingsAccess: false,
      projectMembers: [],
    }),
    true
  );

  // Viewer and editor members of a project do NOT administrate it -> denied
  assert.equal(
    canUserAccessProjectDashboard({
      projectId: 'proj-a',
      activeUserId: 'u-viewer',
      isPlatformSuperAdmin: false,
      hasWriteOrSettingsAccess: false,
      projectMembers: members,
    }),
    false
  );
  assert.equal(
    canUserAccessProjectDashboard({
      projectId: 'proj-a',
      activeUserId: 'u-editor',
      isPlatformSuperAdmin: false,
      hasWriteOrSettingsAccess: false,
      projectMembers: members,
    }),
    false
  );

  // Project owner, project admin, and delegated settings-admin member -> allowed
  assert.equal(
    canUserAccessProjectDashboard({
      projectId: 'proj-a',
      activeUserId: 'u-owner',
      isPlatformSuperAdmin: false,
      hasWriteOrSettingsAccess: false,
      projectMembers: members,
    }),
    true
  );
  assert.equal(
    canUserAccessProjectDashboard({
      projectId: 'proj-a',
      activeUserId: 'u-admin',
      isPlatformSuperAdmin: false,
      hasWriteOrSettingsAccess: false,
      projectMembers: members,
    }),
    true
  );
  assert.equal(
    canUserAccessProjectDashboard({
      projectId: 'proj-a',
      activeUserId: 'u-delegated',
      isPlatformSuperAdmin: false,
      hasWriteOrSettingsAccess: false,
      projectMembers: members,
    }),
    true
  );

  // Owner of proj-a does NOT automatically get dashboard link on proj-b
  assert.equal(
    canUserAccessProjectDashboard({
      projectId: 'proj-b',
      activeUserId: 'u-owner',
      isPlatformSuperAdmin: false,
      hasWriteOrSettingsAccess: false,
      projectMembers: members,
    }),
    false
  );

  // Global platform admin with settings:write access -> allowed
  assert.equal(
    canUserAccessProjectDashboard({
      projectId: 'proj-b',
      activeUserId: 'u-platform-admin',
      isPlatformSuperAdmin: false,
      hasWriteOrSettingsAccess: true,
      projectMembers: [],
    }),
    true
  );
});

test('resolveEffectiveDashboardSettings enforces in-menu placement across all themes', () => {
  const customizer = {
    [PROJECT_DASHBOARD_SETTINGS_KEY]: {
      enabled: false,
      label: 'Custom Back',
      placement: 'after-logo',
      iconOnly: true,
      size: 'md',
    },
  };

  // When enforceTopRight is active, EVERY theme places the readable link inside its menu
  const allowed = resolveEffectiveDashboardSettings(customizer, {
    enforceTopRight: true,
    allowThemeOverrides: true,
    defaultLabel: 'Plugin Back',
    defaultSize: 'xs',
  });
  assert.equal(allowed.enabled, true);
  assert.equal(allowed.label, 'Custom Back');
  assert.equal(allowed.placement, 'header');
  assert.equal(allowed.iconOnly, false);
  assert.equal(allowed.size, 'md');

  // When enforcement is disabled, theme overrides including enabled: false are honored.
  const unenforced = resolveEffectiveDashboardSettings(customizer, {
    enforceTopRight: false,
    allowThemeOverrides: true,
    defaultLabel: 'Plugin Back',
    defaultSize: 'xs',
  });
  assert.equal(unenforced.enabled, false);
  assert.equal(unenforced.placement, 'after-logo');
  assert.equal(unenforced.iconOnly, true);

  // When overrides are locked, plugin defaults and enforced in-menu placement win.
  const locked = resolveEffectiveDashboardSettings(customizer, {
    enforceTopRight: true,
    allowThemeOverrides: false,
    defaultLabel: 'Plugin Back',
    defaultSize: 'xs',
    defaultVariant: 'solid',
    defaultOffsetTopPx: 20,
    defaultOffsetRightPx: 24,
  });
  assert.equal(locked.label, 'Plugin Back');
  assert.equal(locked.placement, 'header');
  assert.equal(locked.iconOnly, false);
  assert.equal(locked.enabled, true);
  assert.equal(locked.size, 'xs');
  assert.equal(locked.variant, 'solid');
  assert.equal(locked.offsetTopPx, 20);
  assert.equal(locked.offsetRightPx, 24);
});

test('injectDashboardMenuItem adds to every menu when allowed and strips admin links when denied', () => {
  const menus = [
    {
      id: 'primary',
      name: 'Primary',
      location: 'primary',
      updatedAt: '2026-01-01T00:00:00.000Z',
      items: [
        { id: 'home', label: 'Home', href: '/', order: 0 },
        { id: 'admin-legacy', label: 'Old Admin', href: '/admin', order: 1 },
      ],
    },
    {
      id: 'footer',
      name: 'Footer',
      location: 'footer',
      updatedAt: '2026-01-01T00:00:00.000Z',
      items: [{ id: 'about', label: 'About', href: '/about', order: 0 }],
    },
  ];

  const authorized = injectDashboardMenuItem(menus, {
    allowed: true,
    label: 'Dashboard',
    href: '/admin/projects/proj-a',
  });
  assert.equal(authorized.length, 2);
  assert.equal(authorized[0].items.at(-1)?.id, PROJECT_DASHBOARD_MENU_ITEM_ID);
  assert.equal(authorized[0].items.at(-1)?.href, '/admin/projects/proj-a');
  assert.equal(authorized[1].items.at(-1)?.id, PROJECT_DASHBOARD_MENU_ITEM_ID);

  // Deduplicates when called twice or when link already points to the dashboard href
  const deduped = injectDashboardMenuItem(authorized, {
    allowed: true,
    label: 'Dashboard',
    href: '/admin/projects/proj-a',
  });
  assert.equal(
    deduped[0].items.filter((i) => i.id === PROJECT_DASHBOARD_MENU_ITEM_ID).length,
    1
  );

  // Creates a primary menu automatically if the theme has zero configured menus
  const emptyMenus: typeof menus = [];
  const emptyInjected = injectDashboardMenuItem(emptyMenus, {
    allowed: true,
    label: 'Dashboard',
    href: '/admin/projects/proj-a',
  });
  assert.equal(emptyInjected.length, 1);
  assert.equal(emptyInjected[0].items[0].id, PROJECT_DASHBOARD_MENU_ITEM_ID);

  // Unauthorized users get zero dashboard or /admin links in ANY menu
  const denied = injectDashboardMenuItem(authorized, {
    allowed: false,
    label: 'Dashboard',
    href: '/admin/projects/proj-a',
  });
  assert.deepEqual(
    denied[0].items.map((i) => i.id),
    ['home']
  );
  assert.deepEqual(
    denied[1].items.map((i) => i.id),
    ['about']
  );
});

test('sliceMenuItemsPreservingDashboard keeps Dashboard link even when menu exceeds maxRegularItems', () => {
  const items = [
    { id: '1', label: 'A', href: '/a' },
    { id: '2', label: 'B', href: '/b' },
    { id: '3', label: 'C', href: '/c' },
    { id: '4', label: 'D', href: '/d' },
    { id: '5', label: 'E', href: '/e' },
    { id: '6', label: 'F', href: '/f' },
    { id: PROJECT_DASHBOARD_MENU_ITEM_ID, label: 'Dashboard', href: '/admin/projects/proj-a' },
  ];
  const sliced = sliceMenuItemsPreservingDashboard(items, 5);
  assert.equal(sliced.length, 6);
  assert.deepEqual(
    sliced.map((i) => i.id),
    ['1', '2', '3', '4', '5', PROJECT_DASHBOARD_MENU_ITEM_ID]
  );
});

test('computeAfterLogoButtonPosition anchors immediately after the logo and clamps to viewport', () => {
  const anchored = computeAfterLogoButtonPosition(
    { top: 16, right: 140, height: 32 },
    { width: 1440, height: 900 },
    32,
    { topPx: 12, leftPx: 12 },
    8
  );
  assert.deepEqual(anchored, { top: 16, left: 148, anchored: true });

  // Vertical centering when logo is taller than the icon button
  const centered = computeAfterLogoButtonPosition(
    { top: 10, right: 120, height: 48 },
    { width: 1440, height: 900 },
    32
  );
  assert.deepEqual(centered, { top: 18, left: 128, anchored: true });

  // Clamps inside narrow mobile viewport
  const clamped = computeAfterLogoButtonPosition(
    { top: 12, right: 380, height: 32 },
    { width: 390, height: 844 },
    32
  );
  assert.equal(clamped.left, 350);
  assert.equal(clamped.anchored, true);

  // Graceful top-left fallback when theme has no visible header/logo
  const fallback = computeAfterLogoButtonPosition(
    null,
    { width: 1440, height: 900 },
    32,
    { topPx: 12, leftPx: 12 }
  );
  assert.deepEqual(fallback, { top: 12, left: 12, anchored: false });
});
