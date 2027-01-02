import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  XCircle,
} from '@/src/valdevra/iconsReact';
import type { ValdevraToast } from '@cmsvaldevra/sdk';
import {
  clampToastSwipeOffset,
  getToastAriaLive,
  getToastAriaRole,
  shouldDismissToastOnSwipe,
  type ToastVariant,
} from '@/src/core/toastNotificationHelpers';

export type ActiveValdevraToast = ValdevraToast & { id: string };

interface ToastNotificationsProps {
  toasts: ActiveValdevraToast[];
  onDismiss: (id: string) => void;
  onDismissAll?: () => void;
}

const TOAST_TONE_CLASS: Record<ToastVariant, string> = {
  error:
    'border-red-200/90 bg-red-50/95 text-red-950 dark:border-red-800/80 dark:bg-red-950/95 dark:text-red-50',
  warning:
    'border-amber-200/90 bg-amber-50/95 text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/95 dark:text-amber-50',
  success:
    'border-emerald-200/90 bg-emerald-50/95 text-emerald-950 dark:border-emerald-800/80 dark:bg-emerald-950/95 dark:text-emerald-50',
  default:
    'border-slate-200/90 bg-white/95 text-slate-900 dark:border-slate-700/90 dark:bg-slate-900/95 dark:text-slate-100',
};

const TOAST_ICON_CLASS: Record<ToastVariant, string> = {
  error: 'text-red-600 dark:text-red-400',
  warning: 'text-amber-600 dark:text-amber-400',
  success: 'text-emerald-600 dark:text-emerald-400',
  default: 'text-slate-600 dark:text-slate-300',
};

function ToastIcon({ variant }: { variant: ToastVariant }) {
  const iconClass = `mt-0.5 h-4 w-4 shrink-0 ${TOAST_ICON_CLASS[variant]}`;
  if (variant === 'success') return <CheckCircle2 className={iconClass} aria-hidden="true" />;
  if (variant === 'warning') return <AlertTriangle className={iconClass} aria-hidden="true" />;
  if (variant === 'error') return <XCircle className={iconClass} aria-hidden="true" />;
  return <Info className={iconClass} aria-hidden="true" />;
}

interface ToastItemProps {
  toast: ActiveValdevraToast;
  onDismiss: (id: string) => void;
}

function ToastItem({ toast, onDismiss }: ToastItemProps) {
  const variant: ToastVariant = toast.variant ?? 'default';
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    startPointRef.current = { x: touch.clientX, y: touch.clientY };
    setDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = startPointRef.current;
    const touch = e.touches[0];
    if (!start || !touch) return;
    setDragOffset(
      clampToastSwipeOffset({
        deltaX: touch.clientX - start.x,
        deltaY: touch.clientY - start.y,
      })
    );
  };

  const handleTouchEnd = () => {
    const shouldDismiss = shouldDismissToastOnSwipe({
      deltaX: dragOffset.x,
      deltaY: dragOffset.y,
    });
    startPointRef.current = null;
    setDragging(false);
    if (shouldDismiss) {
      onDismiss(toast.id);
    } else {
      setDragOffset({ x: 0, y: 0 });
    }
  };

  const isMoved = dragOffset.x !== 0 || dragOffset.y !== 0;
  const swipeOpacity = isMoved
    ? Math.max(0.35, 1 - (Math.abs(dragOffset.x) + Math.abs(Math.min(0, dragOffset.y))) / 220)
    : 1;

  return (
    <div
      data-valdevra-toast={variant}
      role={getToastAriaRole(variant)}
      aria-live={getToastAriaLive(variant)}
      aria-atomic="true"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      className={`pointer-events-auto flex w-full items-start gap-2.5 sm:gap-3 rounded-xl border px-3.5 py-3 shadow-lg backdrop-blur-md touch-pan-y select-none ${
        dragging ? '' : 'transition-all duration-150 motion-reduce:transition-none'
      } ${TOAST_TONE_CLASS[variant]}`}
      style={
        isMoved
          ? {
              transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`,
              opacity: swipeOpacity,
            }
          : undefined
      }
    >
      <ToastIcon variant={variant} />
      <div className="min-w-0 flex-1 text-[13px] sm:text-xs leading-snug">
        <p className="font-semibold break-words">{toast.title}</p>
        {toast.description ? (
          <p className="mt-0.5 opacity-85 break-words">{toast.description}</p>
        ) : null}
      </div>
      <button
        type="button"
        aria-label={`Dismiss notification: ${toast.title}`}
        onClick={() => onDismiss(toast.id)}
        className="-my-1 -mr-1.5 flex h-9 w-9 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-lg opacity-65 hover:bg-black/5 hover:opacity-100 active:opacity-100 dark:hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-current cursor-pointer"
      >
        <X className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastNotifications({
  toasts,
  onDismiss,
  onDismissAll,
}: ToastNotificationsProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      data-testid="valdevra-toast-stack"
      className="fixed inset-x-0 top-[calc(env(safe-area-inset-top)+0.75rem)] z-50 flex flex-col items-center gap-2 px-3 sm:px-4 pointer-events-none lg:inset-x-auto lg:top-auto lg:bottom-5 lg:right-5 lg:w-full lg:max-w-sm lg:items-end lg:px-0"
    >
      <div className="flex w-full max-w-md flex-col gap-2 lg:max-w-sm">
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
        ))}
        {toasts.length > 1 && onDismissAll ? (
          <div className="flex justify-center lg:justify-end">
            <button
              type="button"
              onClick={onDismissAll}
              className="pointer-events-auto rounded-full border border-slate-200 bg-white/95 px-3 py-1.5 sm:py-1 text-[11px] font-semibold text-slate-700 shadow-sm backdrop-blur-md hover:bg-slate-50 active:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              Dismiss all ({toasts.length})
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
