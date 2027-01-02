import { describe, expect, it } from 'vitest';
import express from 'express';
import http from 'node:http';
import {
  buildCatalogMetricKey,
  formatComponentBytes,
  formatComponentFileCount,
  formatComponentFootprint,
  lookupCatalogMetric,
  sumCatalogMetrics,
  type CatalogComponentMetricsMap,
} from '../catalogComponentMetrics';
import { mountCatalogDomainRoutes } from '../../server/catalogDomainRoutes';
import { createStudioAuthService } from '../../server/studioAuth';
import { mountProjectSourceRoutes } from '../../server/projectSourceRoutes';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('catalogComponentMetrics', () => {
  it('formats byte sizes and file counts cleanly in B, KB, and MB', () => {
    expect(formatComponentBytes(0)).toBe('0 B');
    expect(formatComponentBytes(-10)).toBe('0 B');
    expect(formatComponentBytes(512)).toBe('512 B');
    expect(formatComponentBytes(1024)).toBe('1.0 KB');
    expect(formatComponentBytes(14746)).toBe('14.4 KB');
    expect(formatComponentBytes(1024 * 1024)).toBe('1.00 MB');
    expect(formatComponentBytes(2.35 * 1024 * 1024)).toBe('2.35 MB');

    expect(formatComponentFileCount(0)).toBe('0 files');
    expect(formatComponentFileCount(1)).toBe('1 file');
    expect(formatComponentFileCount(12)).toBe('12 files');

    expect(formatComponentFootprint({ fileCount: 1, totalBytes: 820 })).toBe('1 file · 820 B');
    expect(formatComponentFootprint({ fileCount: 5, totalBytes: 14746 })).toBe('5 files · 14.4 KB');
  });

  it('looks up metrics with plugin/dashboard-plugin fallback, aliases, and suite summing', () => {
    const map: CatalogComponentMetricsMap = {
      [buildCatalogMetricKey('plugin', 'valdevra-seo-pro')]: {
        id: 'valdevra-seo-pro',
        kind: 'plugin',
        fileCount: 5,
        totalBytes: 14746,
        sourceType: 'directory',
      },
      [buildCatalogMetricKey('dashboard-plugin', 'valdevra-dash-snapshot-studio')]: {
        id: 'valdevra-dash-snapshot-studio',
        kind: 'dashboard-plugin',
        fileCount: 1,
        totalBytes: 9220,
        sourceType: 'single-file',
      },
      [buildCatalogMetricKey('framework-package', '@valdevra/core')]: {
        id: '@valdevra/core',
        kind: 'framework-package',
        fileCount: 1,
        totalBytes: 1024,
        sourceType: 'catalog-descriptor',
      },
    };

    expect(lookupCatalogMetric(map, 'plugin', 'valdevra-dash-snapshot-studio')?.fileCount).toBe(1);
    expect(
      lookupCatalogMetric(map, 'framework-package', 'core-alias', ['@valdevra/core'])?.totalBytes
    ).toBe(1024);
    expect(lookupCatalogMetric(map, 'theme', 'missing')).toBeNull();

    expect(
      sumCatalogMetrics(map, [
        { kind: 'plugin', id: 'valdevra-seo-pro' },
        { kind: 'dashboard-plugin', id: 'valdevra-dash-snapshot-studio' },
      ])
    ).toEqual({ fileCount: 6, totalBytes: 23966 });
    expect(sumCatalogMetrics(map, [{ kind: 'theme', id: 'missing' }])).toBeNull();
  });

  it('exposes real catalog metrics without requiring auth and excludes themes/shared helper folder', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevra-metrics-test-'));
    const app = express();
    const authService = createStudioAuthService({
      persistencePath: path.join(tmpDir, 'auth.json'),
    });
    const projectSourceRoutes = mountProjectSourceRoutes(app, {
      dataDir: path.join(tmpDir, 'project-source'),
      authService,
      projectExists: () => false,
      authorizeProjectPermission: () => ({ ok: false }),
    });
    mountCatalogDomainRoutes(app, {
      authService,
      projectExists: () => false,
      authorizeProjectPermission: () => ({ ok: false }),
      storageBridge: projectSourceRoutes.storageBridge,
    });

    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/studio/catalogs/metrics`);
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        ok: boolean;
        domain: string;
        total: number;
        metrics: Array<{ id: string; kind: string; fileCount: number; totalBytes: number }>;
      };

      expect(body.ok).toBe(true);
      expect(body.domain).toBe('project-catalog');
      expect(body.total).toBe(body.metrics.length);

      // Must exclude helper directories and Studio Core modules
      expect(body.metrics.some((m) => m.kind === 'theme' && m.id === 'shared')).toBe(false);
      expect(body.metrics.some((m) => m.id.startsWith('valdevra-core-') && m.kind === 'plugin')).toBe(
        false
      );

      // Must expose real disk counts for plugins, website themes, and dashboard themes
      const seo = body.metrics.find((m) => m.kind === 'plugin' && m.id === 'valdevra-seo-pro');
      expect(seo).toBeDefined();
      expect(seo!.fileCount).toBeGreaterThanOrEqual(3);
      expect(seo!.totalBytes).toBeGreaterThan(1000);

      const cine = body.metrics.find((m) => m.kind === 'theme' && m.id === 'valdevra-cine-review');
      expect(cine).toBeDefined();
      expect(cine!.fileCount).toBeGreaterThanOrEqual(5);
      expect(cine!.totalBytes).toBeGreaterThan(5000);

      const classicDash = body.metrics.find(
        (m) => m.kind === 'dashboard-theme' && m.id === 'dashboard-classic-cms'
      );
      expect(classicDash).toBeDefined();
      expect(classicDash!.fileCount).toBe(1);
      expect(classicDash!.totalBytes).toBeGreaterThan(500);

      const aiBuilder = body.metrics.find(
        (m) => m.kind === 'dashboard-theme' && m.id === 'ai-web-builder-pro'
      );
      expect(aiBuilder).toBeDefined();
      expect(aiBuilder!.fileCount).toBeGreaterThanOrEqual(8);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
