import React from 'react';
import { AlertTriangle, RefreshCw } from '@/src/valdevra/iconsReact';

export const cardSurfaceStyle: React.CSSProperties = {
  borderColor: 'var(--dash-border, #e2e8f0)',
  backgroundColor: 'var(--dash-card-bg, var(--dash-surface-bg, #ffffff))',
  color: 'var(--dash-text, #0f172a)',
};

export const mutedSurfaceStyle: React.CSSProperties = {
  borderColor: 'var(--dash-border, #e2e8f0)',
  backgroundColor: 'var(--dash-surface-muted, #f8fafc)',
  color: 'var(--dash-text, #0f172a)',
};

export function formatShortTime(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatUptime(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m ${sec % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export function statusTextTone(status: string): string {
  const s = status.toLowerCase();
  if (['running', 'healthy', 'completed', 'succeeded', 'released', 'production', 'active', 'verified', 'authorized'].includes(s)) {
    return 'text-emerald-700 dark:text-emerald-400';
  }
  if (['awaiting_approval', 'warning', 'degraded', 'staging', 'in_testing', 'ready_for_release', 'unconfigured_credentials', 'planned', 'audit'].includes(s)) {
    return 'text-amber-700 dark:text-amber-400';
  }
  if (['failed', 'error', 'denied', 'rejected', 'revoked', 'suspended', 'archived', 'rolled_back', 'cancelled'].includes(s)) {
    return 'text-rose-700 dark:text-rose-400';
  }
  return 'opacity-70';
}

export function humanizeToken(raw: string): string {
  return raw
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function EsdpPageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-wider opacity-60">
          {eyebrow}
        </p>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        <p className="max-w-3xl text-sm opacity-75">{description}</p>
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      ) : null}
    </div>
  );
}

export function EsdpActionButton({
  onClick,
  disabled,
  loading,
  variant = 'secondary',
  children,
  type = 'button',
}: {
  onClick?: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
  children: React.ReactNode;
  type?: 'button' | 'submit';
}) {
  const base =
    'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';
  const styles =
    variant === 'primary'
      ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200'
      : variant === 'danger'
        ? 'border border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/40'
        : 'border border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/60';
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={`${base} ${styles}`}
    >
      {loading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : null}
      {children}
    </button>
  );
}

export function EsdpErrorNotice({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className="flex flex-col gap-2 rounded-lg border border-rose-200 bg-rose-50/70 p-4 text-sm text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200 sm:flex-row sm:items-center sm:justify-between"
      role="alert"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry ? (
        <EsdpActionButton onClick={onRetry} variant="secondary">
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </EsdpActionButton>
      ) : null}
    </div>
  );
}

export function EsdpLoadingState({ label }: { label: string }) {
  return (
    <div
      className="flex items-center gap-2.5 rounded-lg border p-6 text-sm opacity-75"
      style={cardSurfaceStyle}
    >
      <RefreshCw className="h-4 w-4 animate-spin shrink-0" />
      <span>{label}</span>
    </div>
  );
}

export function EsdpHonestNotice({ notes }: { notes: string[] }) {
  if (notes.length === 0) return null;
  return (
    <div
      className="rounded-lg border px-4 py-3 text-xs leading-relaxed opacity-80"
      style={mutedSurfaceStyle}
    >
      <p className="font-semibold opacity-95">Platform Boundaries</p>
      <ul className="mt-1.5 space-y-1">
        {notes.map((note, idx) => (
          <li key={idx}>• {note}</li>
        ))}
      </ul>
    </div>
  );
}
