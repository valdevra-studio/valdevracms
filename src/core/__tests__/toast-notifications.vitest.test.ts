import { describe, expect, it } from 'vitest';
import {
  clampToastSwipeOffset,
  getToastAriaLive,
  getToastAriaRole,
  shouldDismissToastOnSwipe,
} from '../toastNotificationHelpers';

describe('toastNotificationHelpers', () => {
  it('assigns assertive alert semantics to errors and polite status to other variants', () => {
    expect(getToastAriaRole('error')).toBe('alert');
    expect(getToastAriaLive('error')).toBe('assertive');

    for (const variant of ['default', 'success', 'warning', undefined] as const) {
      expect(getToastAriaRole(variant)).toBe('status');
      expect(getToastAriaLive(variant)).toBe('polite');
    }
  });

  it('clamps horizontal and upward swipe offsets while dampening downward drags', () => {
    expect(clampToastSwipeOffset({ deltaX: 500, deltaY: -300 })).toEqual({ x: 240, y: -140 });
    expect(clampToastSwipeOffset({ deltaX: -500, deltaY: 200 })).toEqual({ x: -240, y: 18 });
    expect(clampToastSwipeOffset({ deltaX: 40, deltaY: 20 })).toEqual({ x: 40, y: 5 });
  });

  it('dismisses on sufficient horizontal or upward swipe only', () => {
    expect(shouldDismissToastOnSwipe({ deltaX: 72, deltaY: 0 })).toBe(true);
    expect(shouldDismissToastOnSwipe({ deltaX: -80, deltaY: 5 })).toBe(true);
    expect(shouldDismissToastOnSwipe({ deltaX: 0, deltaY: -48 })).toBe(true);
    expect(shouldDismissToastOnSwipe({ deltaX: 25, deltaY: -20 })).toBe(false);
    expect(shouldDismissToastOnSwipe({ deltaX: 0, deltaY: 100 })).toBe(false);
  });
});
