import React from 'react';
import {
  CheckCircle2,
  Download,
  Power,
  ShieldAlert,
  ShieldCheck,
} from '@/src/valdevra/iconsReact';
import type { CatalogPresentationModel, ProjectInstallStatus } from '@/src/catalog/catalogPresentation';

interface PresentationSnapshotCardProps {
  model: CatalogPresentationModel;
}

function SnapshotStatusBadge({ status }: { status: ProjectInstallStatus }) {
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
  return (
    <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 whitespace-nowrap">
      Not Installed
    </span>
  );
}

/**
 * Exact 1:1 visual match of the CatalogItemPresentationPage hero section
 * (starting directly at the Title and flowing down through info, KPIs, key specs,
 * and the right-hand Install to Project console). Used by SnapshotRenderStage so
 * bulk Auto-Generate screenshots match live presentation-page captures identically.
 */
export function PresentationSnapshotCard({ model }: PresentationSnapshotCardProps) {
  const { kind } = model;
  const installedProjectsCount = model.projectMatrix.filter((r) => r.installed).length;
  const activeProjectsCount = model.projectMatrix.filter((r) => r.active).length;
  const targetProject = model.targetProject;
  const targetProjectName = targetProject?.name ?? 'Project';
  const missingRequiredDeps = model.internalDependencies.filter(
    (d) =>
      d.kind === 'plugin' &&
      (d.role === 'required' || d.role === 'internal') &&
      d.inCatalog &&
      d.statusInProject === 'not-installed'
  );

  return (
    <section
      data-presentation-capture-root="true"
      className="h-full w-full overflow-hidden border border-slate-200 bg-white text-slate-900"
    >
      <div className="grid h-full grid-cols-12">
        {/* Left: Title FIRST, then description, tags, KPIs & key specs */}
        <div className="col-span-8 flex flex-col justify-between gap-4 border-r border-slate-200 bg-white p-7">
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-3xl font-bold tracking-tight text-slate-900">
                    {model.name}
                  </h1>
                  <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                    v{model.version}
                  </span>
                  <span className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
                    {model.surfaceLabel}
                  </span>
                  {model.isCore ? (
                    <span className="rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-800">
                      Core
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-slate-500">
                  {model.category} · by{' '}
                  <span className="font-medium text-slate-700">{model.author}</span> · API{' '}
                  <span className="font-mono">v{model.apiVersion}</span>
                </p>
              </div>

              {model.colorTokens ? (
                <div className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white p-1.5">
                  {[
                    model.colorTokens.background,
                    model.colorTokens.surface,
                    model.colorTokens.accent,
                    model.colorTokens.text,
                  ].map((color, idx) => (
                    <span
                      key={idx}
                      className="h-5 w-5 rounded border border-black/10"
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              ) : null}
            </div>

            <p className="line-clamp-3 text-sm leading-relaxed text-slate-700">
              {model.description}
            </p>

            {model.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {model.tags.slice(0, 8).map((tag) => (
                  <span
                    key={tag}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            ) : null}

            <div className="grid grid-cols-4 gap-3 pt-1">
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
          </div>

          {model.dimensions.length > 0 ? (
            <div className="space-y-2 border-t border-slate-100 pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Key Specifications
              </p>
              <dl className="grid grid-cols-3 gap-2">
                {model.dimensions.slice(0, 6).map((spec) => (
                  <div
                    key={`snap-${spec.group}-${spec.label}`}
                    className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-2"
                  >
                    <dt className="truncate text-[10px] text-slate-500">{spec.label}</dt>
                    <dd className="mt-0.5 truncate font-mono text-[11px] font-semibold text-slate-900">
                      {spec.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
        </div>

        {/* Right: Repository → Project Install Console */}
        <aside className="col-span-4 flex flex-col justify-between gap-5 bg-slate-50/70 p-7">
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Install to Project</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Every catalog component acts as an isolated repository item. Installing applies strictly to the selected project.
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Target Project
                </span>
                <div className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900">
                  {targetProject
                    ? `${targetProject.name}${targetProject.isRootProject ? ' (Root)' : ''}`
                    : 'No project selected'}
                </div>
              </div>

              {targetProject ? (
                <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-slate-800">
                      {targetProject.name}
                    </span>
                    <SnapshotStatusBadge status={targetProject.status} />
                  </div>
                  <p className="truncate font-mono text-[10px] text-slate-500">
                    id: {targetProject.projectId}
                  </p>
                  {missingRequiredDeps.length > 0 ? (
                    <div className="rounded-md border border-amber-200 bg-amber-50 p-2 text-[11px] font-semibold text-amber-900">
                      {missingRequiredDeps.length} required dependenc
                      {missingRequiredDeps.length === 1 ? 'y' : 'ies'} missing
                    </div>
                  ) : null}
                </div>
              ) : null}

              {targetProject ? (
                <div className="pt-0.5">
                  {!targetProject.installed ? (
                    <div className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white">
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {kind === 'master-plugin'
                        ? `Install Suite to ${targetProjectName}`
                        : `Install to ${targetProjectName}`}
                    </div>
                  ) : !targetProject.active ? (
                    <div className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white">
                      <Power className="h-4 w-4" aria-hidden="true" />
                      Activate in {targetProjectName}
                    </div>
                  ) : (
                    <div className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Active in Project
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>

          {model.conflicts.length > 0 ? (
            <div className="space-y-1.5 rounded-lg border border-red-200 bg-red-50 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-red-900">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                Declared Conflicts ({model.conflicts.length})
              </div>
              <p className="text-[11px] text-red-800">
                {model.conflicts.map((c) => c.name).join(', ')}
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              Isolated per project — installing here never modifies other projects.
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
