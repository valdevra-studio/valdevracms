import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Store,
} from '@/src/valdevra/iconsReact';
import { ValdevraLink } from '@cmsvaldevra/sdk';
import {
  fetchStudioCatalogOverview,
  fetchStudioCatalogValidation,
  type StudioCatalogOverview,
  type StudioCatalogValidationReport,
} from '@/src/core/catalogDomainClient';
import { cmsRoutes } from '@/src/core/routes';
import { getStudioAuthState, subscribeStudioAuth } from '@/src/core/studioAuthClient';
import { StudioAuthPanel } from './StudioAuthPanel';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function StudioCatalogView() {
  const [auth, setAuth] = useState(() => getStudioAuthState());
  useEffect(() => subscribeStudioAuth(setAuth), []);
  const [overview, setOverview] = useState<StudioCatalogOverview | null>(null);
  const [validation, setValidation] = useState<StudioCatalogValidationReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const [ov, val] = await Promise.all([
        fetchStudioCatalogOverview(),
        fetchStudioCatalogValidation(),
      ]);
      setOverview(ov);
      setValidation(val);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load Studio Catalog.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!auth.authenticated) return;
    let cancelled = false;
    (async () => {
      try {
        const [ov, val] = await Promise.all([
          fetchStudioCatalogOverview(),
          fetchStudioCatalogValidation(),
        ]);
        if (!cancelled) {
          setOverview(ov);
          setValidation(val);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load Studio Catalog.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [auth.authenticated]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Cpu className="h-5 w-5 text-slate-900 dark:text-slate-100" aria-hidden="true" />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Studio Catalog
            </h1>
            <span className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Core Only · Read-Only
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Protected catalog reserved exclusively for Valdevra Studio core modules. Project plugins, themes, master suites, packages, and widgets live separately in Project Catalog.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ValdevraLink
            href={cmsRoutes.catalog('plugins')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Store className="h-3.5 w-3.5" aria-hidden="true" />
            Open Project Catalog
          </ValdevraLink>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={busy || !auth.authenticated}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
            Re-verify Integrity
          </button>
        </div>
      </div>

      {!auth.authenticated ? (
        <StudioAuthPanel title="Sign in as Studio super admin to inspect Studio Catalog" />
      ) : (
        <>
          {error ? (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-100">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">Studio Catalog Access Error</p>
                <p className="mt-0.5">{error}</p>
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-slate-500">Core Modules</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {overview?.coreModuleCount ?? '—'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-slate-500">Core Plugins</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {overview?.corePluginCount ?? '—'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-slate-500">Total Core Size</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {overview ? formatBytes(overview.totalBytes) : '—'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-slate-500">Project Core Leaks</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {validation ? validation.projectCoreLeakCount : '—'}
              </p>
            </div>
          </div>

          {validation ? (
            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
                validation.purityValid
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100'
                  : 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100'
              }`}
            >
              <div className="flex items-center gap-2">
                {validation.purityValid ? (
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                )}
                <span>
                  {validation.purityValid
                    ? `Domain separation verified: ${validation.studioCoreCount} Studio Core items isolated from ${validation.projectCatalogCount} Project Catalog items.`
                    : `Found ${validation.violations.length} domain purity violation(s).`}
                </span>
              </div>
              <span className="font-mono text-[11px] opacity-75">
                {new Date(validation.checkedAt).toLocaleTimeString()}
              </span>
            </div>
          ) : null}

          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Studio Core Modules
                </h2>
                <p className="text-xs text-slate-500">
                  Cannot be installed into individual projects or modified by project workflows.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300">
                <CheckCircle2 className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                src/modules/core-*.tsx
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-950/60">
                  <tr>
                    <th className="px-4 py-2.5">Module</th>
                    <th className="px-4 py-2.5">Path</th>
                    <th className="px-4 py-2.5 text-right">Lines</th>
                    <th className="px-4 py-2.5 text-right">Size</th>
                    <th className="px-4 py-2.5">SHA-256</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(overview?.coreModules ?? []).map((mod) => (
                    <tr key={mod.id}>
                      <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                        {mod.name}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {mod.path}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                        {mod.lines}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                        {formatBytes(mod.sizeBytes)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                        {mod.sha256.slice(0, 16)}…
                      </td>
                    </tr>
                  ))}
                  {!overview && !error ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                        Loading Studio Core modules…
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Core Engine Extensions
                </h2>
                <p className="text-xs text-slate-500">
                  Internal Studio infrastructure plugins kept strictly outside Project Catalog.
                </p>
              </div>
              <span className="font-mono text-[11px] text-slate-500">
                src/core-plugins/*
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-950/60">
                  <tr>
                    <th className="px-4 py-2.5">Extension</th>
                    <th className="px-4 py-2.5">Directory</th>
                    <th className="px-4 py-2.5 text-right">Files</th>
                    <th className="px-4 py-2.5 text-right">Size</th>
                    <th className="px-4 py-2.5">Digest</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(overview?.corePlugins ?? []).map((cp) => (
                    <tr key={cp.id}>
                      <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                        {cp.name}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {cp.path}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                        {cp.fileCount}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                        {formatBytes(cp.totalBytes)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                        {cp.sha256.slice(0, 16)}…
                      </td>
                    </tr>
                  ))}
                  {!overview && !error ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                        Loading core extensions…
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
