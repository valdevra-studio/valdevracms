import React, { useEffect, useMemo } from 'react';
import { ValdevraProvider } from '@valdevra/react';
import { ToastNotifications } from './ToastNotifications';
import { installValdevraNavigationListener } from '@/src/core/navigation';
import {
  API_VERSION,
  ValdevraSdkContext,
  createStarterExternalPluginPackage,
  createStarterExternalThemePackage,
  definePluginManifest,
  definePluginSettings,
  defineThemeCustomizer,
  defineThemeManifest,
  defineValdevraPlugin,
  defineValdevraTheme,
  parseExternalExtensionPackage,
  validateExternalPlugin,
  validateExternalTheme,
  type ValdevraSdkBridge,
} from '@cmsvaldevra/sdk';
import { ValdevraKernel } from '@/src/core/kernel';
import { useValdevraStore } from '@/src/core/store';
import { coreProPlugin, resolveCoreProSettings } from '@/src/modules/core-pro';
import { valdevraCoreTheme } from '@/src/themes/valdevra-core-theme';
import {
  PLUGIN_CATALOG_DATABASE,
  valdevraAnalyticsWidgetPlugin,
  valdevraLoadingPagePlugin,
  valdevraSeoProPlugin,
} from '@/src/catalog/pluginsCatalog';
import { LOADING_PAGE_PLUGIN_ID } from '@/src/plugins/valdevra-loading-page/manifest';
import { syncLoadingPageRuntime } from '@/src/plugins/valdevra-loading-page/runtime';
import { CORE_PLUGIN_CATALOG_DATABASE } from '@/src/catalog/corePluginsCatalog';
import {
  THEME_CATALOG_DATABASE,
  valdevraCineReviewTheme,
  valdevraEditorialProTheme,
  valdevraMinimalTheme,
  valdevraObsidianTheme,
  valdevraStoreProTheme,
} from '@/src/catalog/themesCatalog';
import { DASHBOARD_THEME_CATALOG_DATABASE } from '@/src/catalog/dashboardThemesCatalog';
import { CommandPalette } from './admin/CommandPalette';
import { PluginActivationNoticeModal } from './admin/PluginActivationNoticeModal';

export interface ValdevraExternalRuntimeBridge {
  apiVersion: typeof API_VERSION;
  defineValdevraPlugin: typeof defineValdevraPlugin;
  defineValdevraTheme: typeof defineValdevraTheme;
  definePluginManifest: typeof definePluginManifest;
  defineThemeManifest: typeof defineThemeManifest;
  definePluginSettings: typeof definePluginSettings;
  defineThemeCustomizer: typeof defineThemeCustomizer;
  validateExternalPlugin: typeof validateExternalPlugin;
  validateExternalTheme: typeof validateExternalTheme;
  parseExternalExtensionPackage: typeof parseExternalExtensionPackage;
  createStarterExternalPluginPackage: typeof createStarterExternalPluginPackage;
  createStarterExternalThemePackage: typeof createStarterExternalThemePackage;
  registerExternalPlugin: ValdevraKernel['registerExternalPlugin'];
  registerExternalTheme: ValdevraKernel['registerExternalTheme'];
  importExternalPackage: ValdevraKernel['importExternalPackage'];
  registerNpmLibrary: ValdevraKernel['registerNpmLibrary'];
  unregisterNpmLibrary: ValdevraKernel['unregisterNpmLibrary'];
  listNpmLibraries: ValdevraKernel['listNpmLibraries'];
  checkNpmDependencies: ValdevraKernel['checkNpmDependencies'];
}

declare global {
  interface Window {
    ValdevraCMS?: ValdevraExternalRuntimeBridge;
  }
}

let sharedKernel: ValdevraKernel | null = null;
let bootPromise: Promise<void> | null = null;

function getOrCreateKernel(): ValdevraKernel {
  if (!sharedKernel) {
    sharedKernel = new ValdevraKernel();
    sharedKernel.registerTheme(valdevraCoreTheme);
    sharedKernel.registerTheme(valdevraStoreProTheme);
    sharedKernel.registerTheme(valdevraCineReviewTheme);
    sharedKernel.registerTheme(valdevraEditorialProTheme);
    sharedKernel.registerTheme(valdevraMinimalTheme);
    sharedKernel.registerTheme(valdevraObsidianTheme);

    for (const themeEntry of THEME_CATALOG_DATABASE) {
      sharedKernel.registerCatalogTheme(themeEntry);
    }

    sharedKernel.registerPlugin(coreProPlugin);
    sharedKernel.registerPlugin(valdevraSeoProPlugin);
    sharedKernel.registerPlugin(valdevraAnalyticsWidgetPlugin);
    sharedKernel.registerPlugin(valdevraLoadingPagePlugin);

    for (const pluginEntry of PLUGIN_CATALOG_DATABASE) {
      sharedKernel.registerCatalogPlugin(pluginEntry);
    }

    for (const coreEntry of CORE_PLUGIN_CATALOG_DATABASE) {
      sharedKernel.registerCoreCatalogPlugin(coreEntry);
    }

    for (const dashEntry of DASHBOARD_THEME_CATALOG_DATABASE) {
      sharedKernel.registerCatalogDashboardTheme(dashEntry);
    }
  }
  return sharedKernel;
}

export function ValdevraRuntimeProvider({ children }: { children: React.ReactNode }) {
  const { kernel, snapshot, setKernel, refreshSnapshot, toggleCommandPalette } = useValdevraStore();

  useEffect(() => {
    const activeKernel = getOrCreateKernel();
    setKernel(activeKernel);

    if (typeof window !== 'undefined') {
      window.ValdevraCMS = {
        apiVersion: API_VERSION,
        defineValdevraPlugin,
        defineValdevraTheme,
        definePluginManifest,
        defineThemeManifest,
        definePluginSettings,
        defineThemeCustomizer,
        validateExternalPlugin,
        validateExternalTheme,
        parseExternalExtensionPackage,
        createStarterExternalPluginPackage,
        createStarterExternalThemePackage,
        registerExternalPlugin: (plugin, options) => activeKernel.registerExternalPlugin(plugin, options),
        registerExternalTheme: (theme, options) => activeKernel.registerExternalTheme(theme, options),
        importExternalPackage: (input, options) => activeKernel.importExternalPackage(input, options),
        registerNpmLibrary: (descriptor) => activeKernel.registerNpmLibrary(descriptor),
        unregisterNpmLibrary: (name) => activeKernel.unregisterNpmLibrary(name),
        listNpmLibraries: () => activeKernel.listNpmLibraries(),
        checkNpmDependencies: (requirements) => activeKernel.checkNpmDependencies(requirements),
      };
    }

    const unsubscribe = activeKernel.subscribe(() => {
      refreshSnapshot();
    });

    if (!bootPromise) {
      const params = new URLSearchParams(window.location.search);
      const safeMode = params.get('safeMode') === 'true';
      bootPromise = activeKernel
        .boot({ safeMode })
        .then(() => {
          activeKernel.syncCoreRuntime();
          refreshSnapshot();
        })
        .catch((err) => {
          bootPromise = null;
          activeKernel.addLog(
            'error',
            'runtime-provider',
            'Kernel boot failed.',
            err instanceof Error ? err.message : String(err)
          );
        });
    } else {
      void bootPromise.then(() => refreshSnapshot());
    }

    const uninstallNav = installValdevraNavigationListener();

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        toggleCommandPalette();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      unsubscribe();
      uninstallNav();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [refreshSnapshot, setKernel, toggleCommandPalette]);

  // Keep native pre-React & runtime Loading Page state synced with plugin activation and settings
  useEffect(() => {
    if (!snapshot) return;
    const isActive = snapshot.enabledPlugins.includes(LOADING_PAGE_PLUGIN_ID);
    const savedSettings = snapshot.pluginSettings[LOADING_PAGE_PLUGIN_ID];
    syncLoadingPageRuntime({
      active: isActive,
      settings: savedSettings,
    });
  }, [snapshot]);

  const bridge = useMemo<ValdevraSdkBridge>(() => {
    const k = kernel ?? getOrCreateKernel();
    const coreSettings = resolveCoreProSettings(snapshot?.pluginSettings);
    return {
      getSlotItems: (slotName) => k.getSlotsByName(slotName),
      disablePlugin: (pluginId) => k.deactivatePlugin(pluginId),
      can: (perm) => k.can(perm),
      reportError: (source, err) => {
        k.metrics.increment('cms.slot.errors');
        k.addLog('error', source, err.message, err.stack);
        k.recordPluginRuntimeError(source, err.message);
      },
      getService: <T = unknown>(serviceId: string) => k.getRegisteredService<T>(serviceId),
      enforceSlotIsolation: coreSettings.enforceThemeSlotIsolation,
      enableCodeLineNumbers: coreSettings.enableCodeLineNumbers,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kernel, snapshot?.revision]);

  const vwfApp = useMemo(() => {
    const k = kernel ?? getOrCreateKernel();
    return k.getValdevraCoreApp();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kernel, snapshot?.valdevraCore.phase, snapshot?.revision]);

  return (
    <ValdevraProvider app={vwfApp}>
      <ValdevraSdkContext.Provider value={bridge}>
        {children}
        <CommandPalette />
        <PluginActivationNoticeModal />
        <ToastNotifications
          toasts={snapshot?.toasts ?? []}
          onDismiss={(id) => kernel?.dismissToast(id)}
          onDismissAll={() => {
            if (!kernel || !snapshot) return;
            for (const toast of snapshot.toasts) {
              kernel.dismissToast(toast.id);
            }
          }}
        />
      </ValdevraSdkContext.Provider>
    </ValdevraProvider>
  );
}
