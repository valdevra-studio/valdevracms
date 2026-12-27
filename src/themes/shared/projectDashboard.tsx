import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutDashboard } from '@/src/valdevra/iconsReact';
import { navigateValdevra } from '@cmsvaldevra/sdk';
import {
  DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS,
  computeAfterLogoButtonPosition,
  getDefaultDashboardHrefForSettings,
  resolveEffectiveDashboardSettings,
  resolveThemeProjectHref,
  type AfterLogoButtonPosition,
  type ReturnToProjectPluginConfigInput,
  type ThemeProjectDashboardSettings,
} from './projectDashboardLogic';

export interface ThemeProjectContextValue {
  projectId: string;
  projectName?: string;
  dashboardHref: string;
  settings: ThemeProjectDashboardSettings;
  canAccessDashboard: boolean;
  enforceTopRightOverlay: boolean;
  resolveAdminHref: (rawHref?: string | null) => string;
  navigateToProject: (rawHref?: string | null) => void;
}

const DEFAULT_CONTEXT: ThemeProjectContextValue = {
  projectId: 'project-default',
  projectName: undefined,
  dashboardHref: '/admin/projects/project-default',
  settings: DEFAULT_THEME_PROJECT_DASHBOARD_SETTINGS,
  canAccessDashboard: true,
  enforceTopRightOverlay: false,
  resolveAdminHref: (rawHref) => resolveThemeProjectHref('project-default', rawHref),
  navigateToProject: (rawHref) =>
    navigateValdevra(resolveThemeProjectHref('project-default', rawHref)),
};

const ThemeProjectContext = createContext<ThemeProjectContextValue>(DEFAULT_CONTEXT);

export interface ThemeProjectProviderProps {
  projectId: string;
  projectName?: string;
  customizer?: Record<string, unknown> | null;
  pluginConfig?: ReturnToProjectPluginConfigInput | null;
  canAccessDashboard?: boolean;
  enforceTopRightOverlay?: boolean;
  onNavigate?: (href: string) => void;
  children: React.ReactNode;
}

export function ThemeProjectProvider({
  projectId,
  projectName,
  customizer,
  pluginConfig,
  canAccessDashboard = true,
  enforceTopRightOverlay = false,
  onNavigate,
  children,
}: ThemeProjectProviderProps) {
  const value = useMemo<ThemeProjectContextValue>(() => {
    const safeProjectId = (projectId || '').trim() || 'project-default';
    const settings = resolveEffectiveDashboardSettings(customizer, pluginConfig);
    const dashboardHref = getDefaultDashboardHrefForSettings(safeProjectId, settings);
    const resolveAdminHref = (rawHref?: string | null) =>
      resolveThemeProjectHref(safeProjectId, rawHref);
    const navigateToProject = (rawHref?: string | null) => {
      const target = rawHref ? resolveThemeProjectHref(safeProjectId, rawHref) : dashboardHref;
      if (onNavigate) {
        onNavigate(target);
      } else {
        navigateValdevra(target);
      }
    };
    return {
      projectId: safeProjectId,
      projectName,
      dashboardHref,
      settings,
      canAccessDashboard,
      enforceTopRightOverlay,
      resolveAdminHref,
      navigateToProject,
    };
  }, [
    projectId,
    projectName,
    customizer,
    pluginConfig,
    canAccessDashboard,
    enforceTopRightOverlay,
    onNavigate,
  ]);

  return (
    <ThemeProjectContext.Provider value={value}>{children}</ThemeProjectContext.Provider>
  );
}

export function useThemeProjectContext(): ThemeProjectContextValue {
  return useContext(ThemeProjectContext);
}

function isVisibleElement(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

/**
 * Locates the active theme's logo / brand element inside the frontend surface
 * without requiring themes to register or render the dashboard button themselves.
 */
function findThemeLogoAnchor(root: HTMLElement | null): HTMLElement | null {
  if (!root || typeof document === 'undefined') return null;

  // 1. Explicit theme logo marker (highest priority)
  const explicit = Array.from(root.querySelectorAll('[data-valdevra-logo]'));
  for (const el of explicit) {
    if (isVisibleElement(el)) return el;
  }

  // 2. First visible <header> brand link (or logo image/svg button)
  const headers = Array.from(root.querySelectorAll('header'));
  for (const header of headers) {
    if (!isVisibleElement(header)) continue;
    const hRect = header.getBoundingClientRect();
    // Skip very tall article hero <header> blocks inside <main> / <article>
    if (hRect.height > 140 || header.closest('article')) continue;

    const brandSelectors = [
      'a[href="/"]',
      'a[href="./"]',
      'a[aria-label*="home" i]',
      'a[aria-label*="logo" i]',
      'a:has(img)',
      'a:has(svg)',
      'button[aria-label*="home" i]',
      'button[aria-label*="logo" i]',
    ];
    for (const sel of brandSelectors) {
      const candidates = Array.from(header.querySelectorAll(sel));
      for (const el of candidates) {
        if (el.getAttribute('data-testid') === 'return-to-project-floating-btn') continue;
        if (el.getAttribute('data-testid') === 'theme-project-dashboard-btn') continue;
        if (isVisibleElement(el)) return el;
      }
    }

    // Fallback: first visible non-control brand element on the left edge of the header
    const leftTextCandidates = Array.from(header.querySelectorAll('a, h1, p, span'));
    for (const el of leftTextCandidates) {
      if (el.getAttribute('data-testid') === 'return-to-project-floating-btn') continue;
      if (el.getAttribute('data-testid') === 'theme-project-dashboard-btn') continue;
      const aria = (el.getAttribute('aria-label') || '').toLowerCase();
      if (aria.includes('menu') || aria.includes('search') || aria.includes('close')) continue;
      if (!isVisibleElement(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.left - hRect.left < Math.min(180, hRect.width * 0.45) && (el.textContent || '').trim().length > 0) {
        return el;
      }
    }
  }

  // 3. Sidebar-first workspace layouts (e.g., Engineering Studio)
  const asides = Array.from(root.querySelectorAll('aside'));
  for (const aside of asides) {
    if (!isVisibleElement(aside)) continue;
    const candidate = aside.querySelector('a, p, span, h1');
    if (isVisibleElement(candidate)) return candidate;
  }

  return null;
}

export interface ProjectDashboardButtonProps {
  className?: string;
  /** Compact padding for tight docks or toolbars. */
  compact?: boolean;
  /** Icon-only square trigger (used in narrow icon rails and universal after-logo placement). */
  iconOnly?: boolean;
  /** Stretch to full container width (used in mobile drawers). */
  fullWidth?: boolean;
  /** Render as the universally enforced Return to Project Dashboard overlay button. */
  floating?: boolean;
  /** Show even if the theme's toggle hides the header button (used in recovery/inactive states). */
  forceVisible?: boolean;
  /** Optional override text label (used for aria-label/title when icon-only). */
  labelOverride?: string;
  /** Optional sub-path within the owning project (never escapes to Studio or another project). */
  targetHref?: string;
  /** Runs before navigation (e.g., closing a mobile menu drawer). */
  onClickBeforeNavigate?: () => void;
}

/**
 * Shared, uniform "Return to Project Dashboard" button across all Valdevra
 * frontend themes. Strictly hidden from users without project dashboard rights
 * and always targets `/admin/projects/:projectId` (never Studio root or another project).
 *
 * When enforced universally by `valdevra-return-to-project`, renders as a single
 * icon-only button positioned on the left immediately after the theme logo — even
 * on themes that never place `<ProjectDashboardButton />` themselves.
 */
export function ProjectDashboardButton({
  className = '',
  compact = false,
  iconOnly = false,
  fullWidth = false,
  floating = false,
  forceVisible = false,
  labelOverride,
  targetHref,
  onClickBeforeNavigate,
}: ProjectDashboardButtonProps) {
  const ctx = useThemeProjectContext();
  const btnRef = useRef<HTMLAnchorElement | null>(null);
  const effectiveSize = compact ? 'xs' : ctx.settings.size;
  const buttonSizePx = effectiveSize === 'xs' ? 28 : effectiveSize === 'md' ? 36 : 32;
  const isAfterLogoMode = floating && ctx.settings.placement === 'after-logo';
  const [afterLogoPos, setAfterLogoPos] = useState<AfterLogoButtonPosition | null>(null);

  const shouldRenderFloating =
    ctx.canAccessDashboard &&
    floating &&
    (forceVisible ||
      (ctx.settings.enabled &&
        ctx.enforceTopRightOverlay &&
        ctx.settings.placement !== 'header'));

  useEffect(() => {
    if (!shouldRenderFloating || !isAfterLogoMode || typeof window === 'undefined') {
      return;
    }

    const root =
      (btnRef.current?.closest('[data-valdevra-surface="frontend"]') as HTMLElement | null) ??
      (document.querySelector('[data-valdevra-surface="frontend"]') as HTMLElement | null);

    let rafId = 0;
    let observedAnchor: HTMLElement | null = null;
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => scheduleMeasure())
        : null;

    const measure = () => {
      rafId = 0;
      const anchor = findThemeLogoAnchor(root);
      if (anchor !== observedAnchor) {
        if (observedAnchor && ro) ro.unobserve(observedAnchor);
        observedAnchor = anchor;
        if (anchor && ro) ro.observe(anchor);
      }
      const rect = anchor ? anchor.getBoundingClientRect() : null;
      const next = computeAfterLogoButtonPosition(
        rect ? { top: rect.top, right: rect.right, height: rect.height } : null,
        { width: window.innerWidth, height: window.innerHeight },
        buttonSizePx,
        { topPx: ctx.settings.offsetTopPx, leftPx: 12 },
        8
      );
      setAfterLogoPos((prev) =>
        prev && prev.top === next.top && prev.left === next.left && prev.anchored === next.anchored
          ? prev
          : next
      );
    };

    const scheduleMeasure = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(measure);
    };

    measure();
    // Re-measure shortly after paint so webfont swaps settle cleanly
    const t1 = window.setTimeout(scheduleMeasure, 120);
    const t2 = window.setTimeout(scheduleMeasure, 400);

    window.addEventListener('resize', scheduleMeasure, { passive: true });
    window.addEventListener('scroll', scheduleMeasure, { passive: true, capture: true });

    const mo =
      typeof MutationObserver !== 'undefined' && root
        ? new MutationObserver(() => scheduleMeasure())
        : null;
    if (mo && root) {
      mo.observe(root, { childList: true, subtree: true });
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure, { capture: true });
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [shouldRenderFloating, isAfterLogoMode, buttonSizePx, ctx.settings.offsetTopPx]);

  // Strict RBAC guard: only users with rights to go to this project dashboard see this button.
  if (!ctx.canAccessDashboard) {
    return null;
  }

  const universalOverlayActive =
    ctx.settings.enabled &&
    ctx.enforceTopRightOverlay &&
    (ctx.settings.placement === 'after-logo' || ctx.settings.placement === 'top-right');

  if (!floating && universalOverlayActive) {
    // Avoid duplicate inline/recovery buttons when the universal overlay button is active.
    return null;
  }

  if (!forceVisible) {
    if (!ctx.settings.enabled) {
      return null;
    }
    if (floating) {
      // Only show the universal overlay button when enforced placement uses it.
      if (!ctx.enforceTopRightOverlay) return null;
      if (ctx.settings.placement === 'header') return null;
    }
  }

  const href = targetHref ? ctx.resolveAdminHref(targetHref) : ctx.dashboardHref;
  const effectiveIconOnly = iconOnly || ctx.settings.iconOnly || isAfterLogoMode;
  const baseLabel = (labelOverride ?? ctx.settings.label).trim() || 'Dashboard';
  const displayLabel =
    ctx.settings.showProjectName && ctx.projectName && !labelOverride
      ? `${baseLabel} · ${ctx.projectName}`
      : baseLabel;

  const ariaLabel = ctx.projectName
    ? `Return to ${ctx.projectName} project dashboard`
    : 'Return to project dashboard';

  const variantStyle: React.CSSProperties =
    ctx.settings.variant === 'solid'
      ? {
          backgroundColor: 'var(--valdevra-accent, #0f172a)',
          color: 'var(--valdevra-accent-text, #ffffff)',
          borderColor: 'transparent',
          borderRadius: 'var(--valdevra-radius-button, 0.5rem)',
        }
      : ctx.settings.variant === 'subtle'
        ? {
            backgroundColor: floating
              ? 'color-mix(in srgb, var(--valdevra-surface, #0f172a) 82%, transparent)'
              : 'color-mix(in srgb, var(--valdevra-text, #0f172a) 7%, transparent)',
            color: 'var(--valdevra-text, #0f172a)',
            borderColor: floating
              ? 'var(--valdevra-border, rgba(148, 163, 184, 0.35))'
              : 'transparent',
            borderRadius: 'var(--valdevra-radius-button, 0.5rem)',
          }
        : {
            backgroundColor: 'var(--valdevra-surface, #ffffff)',
            color: 'var(--valdevra-text, #0f172a)',
            borderColor: 'var(--valdevra-border, rgba(148, 163, 184, 0.45))',
            borderRadius: 'var(--valdevra-radius-button, 0.5rem)',
          };

  const sizeClass = effectiveIconOnly
    ? effectiveSize === 'xs'
      ? 'h-7 w-7 justify-center p-0'
      : effectiveSize === 'md'
        ? 'h-9 w-9 justify-center p-0'
        : 'h-8 w-8 justify-center p-0'
    : effectiveSize === 'xs'
      ? 'h-7 px-2 text-[11px]'
      : effectiveSize === 'md'
        ? 'h-9 px-3 text-xs'
        : 'h-8 px-2.5 text-[11px]';

  const iconClass = effectiveSize === 'xs' ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0';

  const hasCustomDisplay = /\b(hidden|block|flex|grid)\b/.test(className);
  const displayClass = hasCustomDisplay ? '' : 'inline-flex';

  const positionStyle: React.CSSProperties = floating
    ? isAfterLogoMode
      ? ({
          position: 'fixed',
          top: `${afterLogoPos?.top ?? ctx.settings.offsetTopPx}px`,
          left: `${afterLogoPos?.left ?? 12}px`,
          zIndex: 45,
          backdropFilter: 'blur(8px)',
          boxShadow: '0 2px 10px rgba(15, 23, 42, 0.14)',
        } as React.CSSProperties)
      : ({
          position: 'fixed',
          '--rtp-top': `${ctx.settings.offsetTopPx}px`,
          '--rtp-right': `${ctx.settings.offsetRightPx}px`,
          zIndex: 45,
          backdropFilter: 'blur(8px)',
          boxShadow: '0 4px 14px rgba(15, 23, 42, 0.16)',
        } as React.CSSProperties)
    : {};

  return (
    <a
      ref={btnRef}
      href={href}
      title={ariaLabel}
      aria-label={ariaLabel}
      data-testid={floating ? 'return-to-project-floating-btn' : 'theme-project-dashboard-btn'}
      data-project-id={ctx.projectId}
      data-variant={ctx.settings.variant}
      data-placement={floating ? (isAfterLogoMode ? 'after-logo' : 'top-right') : ctx.settings.placement}
      data-anchored={isAfterLogoMode ? String(Boolean(afterLogoPos?.anchored)) : undefined}
      data-icon-only={String(effectiveIconOnly)}
      data-size={effectiveSize}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
          return;
        }
        e.preventDefault();
        onClickBeforeNavigate?.();
        ctx.navigateToProject(href);
      }}
      style={{ ...variantStyle, ...positionStyle }}
      className={`${displayClass} ${floating ? (isAfterLogoMode ? 'rtp-after-logo-btn' : 'rtp-floating-btn') : ''} items-center gap-1.5 border font-semibold leading-none whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 ${sizeClass} ${fullWidth ? 'w-full justify-center' : ''} ${className}`}
    >
      <LayoutDashboard className={iconClass} aria-hidden="true" />
      {effectiveIconOnly ? null : <span className="truncate max-w-[14rem]">{displayLabel}</span>}
    </a>
  );
}
