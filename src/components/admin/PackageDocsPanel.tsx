import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Code2,
  Copy,
  FileText,
  ShieldCheck,
  Terminal,
  X,
} from '@/src/valdevra/iconsReact';
import {
  buildFrameworkPackageDocs,
  type FrameworkPackageDocs,
} from '@/src/catalog/frameworkPackageDocs';
import type { InertFrameworkPackageSpec } from '@/src/catalog/frameworkPackagesCatalog';

interface PackageDocsPanelProps {
  pkg: InertFrameworkPackageSpec;
  registryUrl?: string;
  onClose?: () => void;
  actionSlot?: React.ReactNode;
}

type DocsSection = 'guide' | 'config' | 'contracts' | 'markdown';

function CopySnippetButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={`Copy ${label}`}
      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer shrink-0"
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          Copied
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" aria-hidden="true" />
          Copy
        </>
      )}
    </button>
  );
}

export function PackageDocsPanel({
  pkg,
  registryUrl,
  onClose,
  actionSlot,
}: PackageDocsPanelProps) {
  const [section, setSection] = useState<DocsSection>('guide');
  const docs: FrameworkPackageDocs = useMemo(
    () => buildFrameworkPackageDocs(pkg, registryUrl || 'http://localhost:3000/api/studio/npm'),
    [pkg, registryUrl]
  );

  return (
    <div
      data-testid="package-docs-panel"
      data-package-id={pkg.id}
      className="rounded-xl border border-slate-300 bg-white p-4 sm:p-5 space-y-4 shadow-sm"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <BookOpen className="h-4 w-4 shrink-0 text-slate-700" aria-hidden="true" />
            <h3 className="text-base font-bold text-slate-900">{pkg.name}</h3>
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
              {docs.canonicalNpmName}@{docs.version}
            </span>
            <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
              {docs.hasExecutableRuntime ? 'Runtime' : 'Spec'}
            </span>
            <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/50 dark:text-emerald-300">
              {docs.scope}
            </span>
          </div>
          <p className="text-xs text-slate-600">{docs.overview}</p>
          <p className="text-[11px] text-slate-500">{docs.architectureNote}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {actionSlot}
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close package documentation"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Close
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4 border-t border-slate-100 pt-3">
        <div>
          <span className="text-slate-500 block">Category</span>
          <span className="font-semibold text-slate-900">{docs.categoryLabel}</span>
        </div>
        <div>
          <span className="text-slate-500 block">Compatibility</span>
          <span className="font-mono text-[11px] text-slate-800">
            Valdevra.js {docs.frameworkRange} · SDK {docs.sdkApiVersion}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">License</span>
          <span className="font-semibold text-slate-900">{docs.license}</span>
        </div>
        <div>
          <span className="text-slate-500 block">Status</span>
          <span className="font-mono text-[11px] text-slate-800">{docs.devStatus}</span>
        </div>
      </div>

      {docs.requiresApprovalReason ? (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            <strong>Approval required before enabling:</strong> {docs.requiresApprovalReason}
          </span>
        </div>
      ) : null}

      <div className="valdevra-scroll-strip flex flex-nowrap sm:flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-full sm:w-fit max-w-full overflow-x-auto">
        {(
          [
            { id: 'guide', label: 'Implementation Guide', Icon: Terminal },
            { id: 'config', label: `Config (${docs.configFields.length})`, Icon: Code2 },
            { id: 'contracts', label: 'Contracts & Security', Icon: ShieldCheck },
            { id: 'markdown', label: 'README.md', Icon: FileText },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              section === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon className="h-3 w-3" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {section === 'guide' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-700">1. Project .npmrc</span>
                <CopySnippetButton text={docs.npmrcSnippet} label=".npmrc snippet" />
              </div>
              <pre className="overflow-x-auto rounded border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-800">
                {docs.npmrcSnippet}
              </pre>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-700">2. Install Command</span>
                <CopySnippetButton text={docs.installNpm} label="npm install command" />
              </div>
              <pre className="overflow-x-auto rounded border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-800">
                {`${docs.installNpm}\n# or\n${docs.installPnpm}`}
              </pre>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-700">3. Quick Start &amp; Integration Code</span>
              <CopySnippetButton text={docs.quickStartCode} label="quick start code" />
            </div>
            <pre className="overflow-x-auto rounded border border-slate-200 bg-white p-3 font-mono text-[11px] text-slate-800">
              {docs.quickStartCode}
            </pre>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-900">Step-by-Step Implementation Instructions</h4>
            <ol className="list-decimal list-inside space-y-1 text-xs text-slate-700">
              {docs.implementationSteps.map((step, idx) => (
                <li key={idx} className="leading-relaxed">
                  {step}
                </li>
              ))}
            </ol>
          </div>

          {docs.features.length > 0 ? (
            <div className="space-y-1.5">
              <h4 className="text-xs font-bold text-slate-900">Included Features</h4>
              <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-xs text-slate-700">
                {docs.features.map((feature, idx) => (
                  <li key={idx} className="rounded border border-slate-100 bg-slate-50 px-2.5 py-1.5">
                    {feature}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {section === 'config' ? (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[540px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2 font-semibold">Key</th>
                <th className="px-3 py-2 font-semibold">Type</th>
                <th className="px-3 py-2 font-semibold">Default</th>
                <th className="px-3 py-2 font-semibold">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {docs.configFields.map((field) => (
                <tr key={field.key}>
                  <td className="px-3 py-2 font-mono text-[11px] font-semibold text-slate-900">
                    {field.key}
                    {field.required ? <span className="ml-1 text-rose-600">*</span> : null}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-600">{field.type}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-700">
                    {String(field.defaultValue)}
                  </td>
                  <td className="px-3 py-2 text-slate-600">{field.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {section === 'contracts' ? (
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
              <p className="font-bold text-slate-900">Dependencies</p>
              <p className="text-slate-700">
                <strong>Required:</strong>{' '}
                {docs.requiredDeps.length > 0 ? docs.requiredDeps.join(', ') : 'None'}
              </p>
              <p className="text-slate-700">
                <strong>Optional:</strong>{' '}
                {docs.optionalDeps.length > 0 ? docs.optionalDeps.join(', ') : 'None'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
              <p className="font-bold text-slate-900">Permissions &amp; Surface</p>
              <p className="font-mono text-[11px] text-slate-700">
                Permissions: {docs.permissions.join(', ')}
              </p>
              <p className="font-mono text-[11px] text-slate-700">
                Services: {docs.services.join(', ')}
              </p>
              <p className="font-mono text-[11px] text-slate-700">
                Events: {docs.events.join(', ')}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
            <p className="font-bold text-slate-900">Security &amp; Isolation Notes</p>
            <ul className="list-disc list-inside space-y-1 text-slate-700">
              {docs.securityNotes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          </div>

          {docs.existingOverlapNote ? (
            <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sky-900 dark:border-sky-500/35 dark:bg-sky-950/40 dark:text-sky-200">
              <strong>Architecture Audit Note:</strong> {docs.existingOverlapNote}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-500 font-medium">Tags:</span>
            {docs.tags.map((tag) => (
              <span
                key={tag}
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700"
              >
                #{tag}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {section === 'markdown' ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-700">
              Full Package README.md (embedded inside downloaded .tgz)
            </span>
            <CopySnippetButton text={docs.markdown} label="full README.md" />
          </div>
          <pre className="max-h-96 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-800 whitespace-pre-wrap">
            {docs.markdown}
          </pre>
        </div>
      ) : null}
    </div>
  );
}
