import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DASHBOARD_DISPLAY_MODES,
  DASHBOARD_DISPLAY_MODE_STORAGE_KEY,
  normalizeDashboardDisplayMode,
  readDashboardDisplayMode,
  writeDashboardDisplayMode,
  type StorageLike,
} from './dashboardLayoutMode.ts';

function createMemoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key) {
      return data.has(key) ? (data.get(key) ?? null) : null;
    },
    setItem(key, value) {
      data.set(key, value);
    },
  };
}

test('DASHBOARD_DISPLAY_MODES exposes grid, line, and boxed in order', () => {
  assert.deepEqual([...DASHBOARD_DISPLAY_MODES], ['grid', 'line', 'boxed']);
});

test('normalizeDashboardDisplayMode validates values and migrates legacy list to line', () => {
  assert.equal(normalizeDashboardDisplayMode('grid'), 'grid');
  assert.equal(normalizeDashboardDisplayMode('line'), 'line');
  assert.equal(normalizeDashboardDisplayMode('boxed'), 'boxed');
  assert.equal(normalizeDashboardDisplayMode('list'), 'line');
  assert.equal(normalizeDashboardDisplayMode('unknown'), 'grid');
  assert.equal(normalizeDashboardDisplayMode(null, 'boxed'), 'boxed');
});

test('read/writeDashboardDisplayMode persists and handles unavailable storage', () => {
  const storage = createMemoryStorage();
  assert.equal(readDashboardDisplayMode(storage), 'grid');
  assert.equal(writeDashboardDisplayMode(storage, 'boxed'), true);
  assert.equal(storage.data.get(DASHBOARD_DISPLAY_MODE_STORAGE_KEY), 'boxed');
  assert.equal(readDashboardDisplayMode(storage), 'boxed');

  assert.equal(writeDashboardDisplayMode(storage, 'line'), true);
  assert.equal(readDashboardDisplayMode(storage), 'line');

  assert.equal(writeDashboardDisplayMode(null, 'boxed'), false);
  assert.equal(readDashboardDisplayMode(null, DASHBOARD_DISPLAY_MODE_STORAGE_KEY, 'boxed'), 'boxed');

  const throwingStorage: StorageLike = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
  assert.equal(readDashboardDisplayMode(throwingStorage, DASHBOARD_DISPLAY_MODE_STORAGE_KEY, 'line'), 'line');
  assert.equal(writeDashboardDisplayMode(throwingStorage, 'boxed'), false);
});
