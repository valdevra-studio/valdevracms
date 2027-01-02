import type { ValdevraToast } from '@cmsvaldevra/sdk';

export type ToastVariant = NonNullable<ValdevraToast['variant']>;

export const TOAST_SWIPE_THRESHOLD_X = 72;
export const TOAST_SWIPE_THRESHOLD_Y = 48;

export function getToastAriaRole(variant?: ToastVariant): 'alert' | 'status' {
  return variant === 'error' ? 'alert' : 'status';
}

export function getToastAriaLive(variant?: ToastVariant): 'assertive' | 'polite' {
  return variant === 'error' ? 'assertive' : 'polite';
}

export function clampToastSwipeOffset(input: {
  deltaX: number;
  deltaY: number;
}): { x: number; y: number } {
  const x = Math.max(-240, Math.min(240, input.deltaX));
  // Allow natural upward swipe-to-dismiss on mobile while resisting downward drags.
  const y = input.deltaY < 0 ? Math.max(-140, input.deltaY) : Math.min(18, input.deltaY * 0.25);
  return { x, y };
}

export function shouldDismissToastOnSwipe(input: {
  deltaX: number;
  deltaY: number;
  thresholdX?: number;
  thresholdY?: number;
}): boolean {
  const tx = input.thresholdX ?? TOAST_SWIPE_THRESHOLD_X;
  const ty = input.thresholdY ?? TOAST_SWIPE_THRESHOLD_Y;
  return Math.abs(input.deltaX) >= tx || input.deltaY <= -ty;
}
