import React from 'react';
import { Box, LayoutGrid, List } from '@/src/valdevra/iconsReact';
import type { DashboardSectionDisplayMode } from './dashboardLayoutMode';

interface DashboardDisplayModeToggleProps {
  value: DashboardSectionDisplayMode;
  onChange: (next: DashboardSectionDisplayMode) => void;
  /** Use `'theme-vars'` inside custom-themed dark workspaces like AI Web Builder Pro. */
  tone?: 'auto' | 'theme-vars';
  className?: string;
}

const MODE_OPTIONS: readonly {
  id: DashboardSectionDisplayMode;
  label: string;
  title: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'grid', label: 'Grid', title: 'Display sections as a grid', Icon: LayoutGrid },
  { id: 'line', label: 'Line', title: 'Display sections as compact lines', Icon: List },
  { id: 'boxed', label: 'Boxed', title: 'Display sections in framed boxes', Icon: Box },
];

export function DashboardDisplayModeToggle({
  value,
  onChange,
  tone = 'auto',
  className = '',
}: DashboardDisplayModeToggleProps) {
  const isThemeVars = tone === 'theme-vars';

  return (
    <div
      role="group"
      aria-label="Dashboard section display mode"
      data-testid="dashboard-display-mode-toggle"
      className={`inline-flex items-center gap-0.5 rounded-lg border p-0.5 shrink-0 ${className}`}
      style={{
        borderColor: isThemeVars ? 'var(--dash-border-strong, #334155)' : 'var(--dash-border, #cbd5e1)',
        backgroundColor: isThemeVars ? 'var(--dash-surface, #0f172a)' : 'var(--dash-surface-bg, #ffffff)',
      }}
    >
      {MODE_OPTIONS.map(({ id, label, title, Icon }) => {
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            title={title}
            aria-label={`${label} view`}
            aria-pressed={active}
            data-testid={`dashboard-view-mode-${id}`}
            onClick={() => onChange(id)}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              isThemeVars
                ? active
                  ? 'shadow-xs'
                  : 'opacity-75 hover:opacity-100'
                : active
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'opacity-70 hover:bg-slate-100 hover:opacity-100 dark:hover:bg-slate-800/70'
            }`}
            style={
              isThemeVars
                ? active
                  ? {
                      backgroundColor: 'var(--dash-accent, #06b6d4)',
                      color: 'var(--dash-accent-text, #020617)',
                    }
                  : { color: 'var(--dash-text, #e2e8f0)' }
                : undefined
            }
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
