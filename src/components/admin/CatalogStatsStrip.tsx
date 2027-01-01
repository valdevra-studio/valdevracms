import React from 'react';

export interface CatalogStatItem {
  id: string;
  label: string;
  value: number | string;
  subtitle?: string;
  tone?: 'default' | 'emerald' | 'amber' | 'sky';
  icon?: React.ComponentType<{ className?: string }>;
  active?: boolean;
  onClick?: () => void;
}

interface CatalogStatsStripProps {
  items: CatalogStatItem[];
  ariaLabel: string;
  cols?: 3 | 4 | 5;
}

const VALUE_TONE_CLASS: Record<NonNullable<CatalogStatItem['tone']>, string> = {
  default: 'text-slate-900 dark:text-slate-100',
  emerald: 'text-emerald-700 dark:text-emerald-400',
  amber: 'text-amber-700 dark:text-amber-400',
  sky: 'text-sky-700 dark:text-sky-400',
};

const GRID_COLS_CLASS: Record<NonNullable<CatalogStatsStripProps['cols']>, string> = {
  3: 'grid-cols-1 sm:grid-cols-3',
  4: 'grid-cols-2 lg:grid-cols-4',
  5: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5',
};

/**
 * Standard summary KPI strip rendered consistently across every Catalog tab
 * to display live component counts and optional quick-filter actions.
 */
export function CatalogStatsStrip({
  items,
  ariaLabel,
  cols = 4,
}: CatalogStatsStripProps) {
  if (items.length === 0) return null;

  return (
    <div
      data-testid="catalog-stats-strip"
      aria-label={ariaLabel}
      className={`grid gap-3 ${GRID_COLS_CLASS[cols]}`}
    >
      {items.map((item, idx) => {
        const Icon = item.icon;
        const tone = item.tone ?? 'default';
        const spanClass =
          cols === 5 && items.length === 5 && idx === 4
            ? 'col-span-2 sm:col-span-1'
            : '';
        const baseClasses = `flex items-start justify-between gap-1.5 sm:gap-2 rounded-lg border px-3 py-3 sm:px-4 text-left transition-colors ${spanClass} ${
          item.active
            ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900/10 dark:border-slate-200 dark:bg-slate-800/80 dark:ring-slate-200/20'
            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
        }`;

        const inner = (
          <>
            <div className="min-w-0">
              <p className="text-[10.5px] sm:text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 leading-snug">
                {item.label}
              </p>
              <p className={`mt-1 text-2xl font-bold leading-tight tabular-nums ${VALUE_TONE_CLASS[tone]}`}>
                {item.value}
              </p>
              {item.subtitle ? (
                <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-snug tabular-nums">
                  {item.subtitle}
                </p>
              ) : null}
            </div>
            {Icon ? (
              <Icon
                className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500"
                aria-hidden="true"
              />
            ) : null}
          </>
        );

        if (item.onClick) {
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-pressed={item.active}
              className={`${baseClasses} hover:border-slate-300 hover:bg-slate-50 dark:hover:border-slate-700 dark:hover:bg-slate-800/60 cursor-pointer`}
            >
              {inner}
            </button>
          );
        }

        return (
          <div key={item.id} className={baseClasses}>
            {inner}
          </div>
        );
      })}
    </div>
  );
}
