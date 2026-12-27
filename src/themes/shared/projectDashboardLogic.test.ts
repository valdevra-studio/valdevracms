import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS,
  PROJECT_DASHBOARD_SETTINGS_KEY,
  canUserAccessProjectDashboard,
  computeAfterLogoButtonPosition,
  getDefaultDashboardHrefForSettings,
  getProjectDashboardRoot,
  mergeThemeProjectDashboardSettings,
  resolveEffectiveDashboardSettings,
  resolveThemeProjectDashboardSettings,
  resolveThemeProjectHref,
  scopeMenusToProject,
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

test('canUserAccessProjectDashboard strictly gates button visibility to authorized users', () => {
  const members = [{ projectId: 'proj-a', userId: 'u-viewer', roleId: 'viewer' }];

  // Anonymous / signed-out visitors never see the button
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
      activeUserId: 'u-admin',
      isPlatformSuperAdmin: true,
      hasWriteOrSettingsAccess: false,
      projectMembers: [],
    }),
    true
  );

  // Explicit member of this project sees it
  assert.equal(
    canUserAccessProjectDashboard({
      projectId: 'proj-a',
      activeUserId: 'u-viewer',
      isPlatformSuperAdmin: false,
      hasWriteOrSettingsAccess: false,
      projectMembers: members,
    }),
    true
  );

  // Same viewer on a DIFFERENT project without membership or write rights is denied
  assert.equal(
    canUserAccessProjectDashboard({
      projectId: 'proj-b',
      activeUserId: 'u-viewer',
      isPlatformSuperAdmin: false,
      hasWriteOrSettingsAccess: false,
      projectMembers: members,
    }),
    false
  );

  // Editor with write/settings access sees it
  assert.equal(
    canUserAccessProjectDashboard({
      projectId: 'proj-b',
      activeUserId: 'u-editor',
      isPlatformSuperAdmin: false,
      hasWriteOrSettingsAccess: true,
      projectMembers: [],
    }),
    true
  );
});

test('resolveEffectiveDashboardSettings enforces icon-only after-logo placement across all themes', () => {
  const customizer = {
    [PROJECT_DASHBOARD_SETTINGS_KEY]: {
      enabled: false,
      label: 'Custom Back',
      placement: 'header',
      iconOnly: false,
      size: 'md',
    },
  };

  // When enforceTopRight is active, EVERY theme shows the icon-only button on the left
  // right after the logo (themes cannot hide it or force text labels while enforced).
  const allowed = resolveEffectiveDashboardSettings(customizer, {
    enforceTopRight: true,
    allowThemeOverrides: true,
    defaultLabel: 'Plugin Back',
    defaultSize: 'xs',
  });
  assert.equal(allowed.enabled, true);
  assert.equal(allowed.label, 'Custom Back');
  assert.equal(allowed.placement, 'after-logo');
  assert.equal(allowed.iconOnly, true);
  assert.equal(allowed.size, 'md');

  // When enforcement is disabled, theme overrides including enabled: false are honored.
  const unenforced = resolveEffectiveDashboardSettings(customizer, {
    enforceTopRight: false,
    allowThemeOverrides: true,
    defaultLabel: 'Plugin Back',
    defaultSize: 'xs',
  });
  assert.equal(unenforced.enabled, false);
  assert.equal(unenforced.placement, 'header');
  assert.equal(unenforced.iconOnly, false);

  // When overrides are locked, plugin defaults and enforced icon-only after-logo win.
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
  assert.equal(locked.placement, 'after-logo');
  assert.equal(locked.iconOnly, true);
  assert.equal(locked.enabled, true);
  assert.equal(locked.size, 'xs');
  assert.equal(locked.variant, 'solid');
  assert.equal(locked.offsetTopPx, 20);
  assert.equal(locked.offsetRightPx, 24);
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
