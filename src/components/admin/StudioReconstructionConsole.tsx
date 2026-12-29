import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Cpu,
  FolderOpen,
  Lock,
  ShieldCheck,
} from '@/src/valdevra/iconsReact';
import { ValdevraLink } from '@cmsvaldevra/sdk';
import { navigateWithValdevra } from '@/src/core/navigation';
import { cmsRoutes } from '@/src/core/routes';
import { useValdevraStore } from '@/src/core/store';
import { getStudioAuthState, subscribeStudioAuth } from '@/src/core/studioAuthClient';
import { StudioAuthPanel } from './StudioAuthPanel';
import { ProjectReconstructionTab } from './projects/ProjectReconstructionTab';

interface StudioReconstructionConsoleProps {
  initialProjectId?: string;
}

export function StudioReconstructionConsole({
  initialProjectId,
}: StudioReconstructionConsoleProps) {
  const { snapshot } = useValdevraStore();
  const [auth, setAuth] = useState(() => getStudioAuthState());
  useEffect(() => subscribeStudioAuth(setAuth), []);
  const projects = useMemo(() => snapshot?.projects ?? [], [snapshot?.projects]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProjectId || snapshot?.rootProjectId || projects[0]?.id || ''
  );

  const activeProjectId =
    selectedProjectId && projects.some((p) => p.id === selectedProjectId)
      ? selectedProjectId
      : (snapshot?.rootProjectId || projects[0]?.id || '');

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Cpu className="h-5 w-5 text-slate-900 dark:text-slate-100" aria-hidden="true" />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Source Reconstruction Engine
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Administered centrally by Valdevra Studio. Reads existing applications strictly read-only, generates internal JSON, inspects security statically, and writes exclusively inside the selected target project.
          </p>
        </div>

        {activeProject ? (
          <ValdevraLink
            href={cmsRoutes.projectSource(activeProject.id, { tab: 'reconstruct' })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Open in Project Workspace
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </ValdevraLink>
        ) : null}
      </div>

      {/* Ownership & Write Boundary Bar */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_auto] items-center rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700 dark:text-slate-200">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            Write Boundary Enforced
          </span>
          <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium dark:border-slate-700 dark:bg-slate-800">
            <Lock className="h-3 w-3" aria-hidden="true" />
            0% File Upload
          </span>
          <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium dark:border-slate-700 dark:bg-slate-800">
            <Lock className="h-3 w-3" aria-hidden="true" />
            0% External JSON Import
          </span>
          <span className="text-slate-500">
            Never writes to Studio, Studio Catalog, Project Catalog, or other projects.
          </span>
        </div>

        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0">
          <FolderOpen className="h-4 w-4 text-slate-500" aria-hidden="true" />
          <span>Target Project:</span>
          <select
            value={activeProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            aria-label="Select target project for reconstruction"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {projects.length === 0 ? (
              <option value="">No projects available</option>
            ) : (
              projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.id})
                </option>
              ))
            )}
          </select>
        </label>
      </div>

      {!auth.authenticated ? (
        <StudioAuthPanel title="Sign in to run the Studio-administered Source Reconstruction Engine" />
      ) : !activeProjectId ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          Create a project first so reconstructed source files have an isolated target workspace.
        </div>
      ) : (
        <ProjectReconstructionTab
          key={activeProjectId}
          projectId={activeProjectId}
          onReconstructed={() => {
            // Reconstructed files are scoped strictly inside activeProjectId
          }}
          onNavigateTab={(tab) => {
            navigateWithValdevra(cmsRoutes.projectSource(activeProjectId, { tab }));
          }}
        />
      )}
    </div>
  );
}
