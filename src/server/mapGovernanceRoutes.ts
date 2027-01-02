import express, { type Express, type Request, type Response } from 'express';
import {
  VALDEVRA_MAP_ADRS,
  VALDEVRA_MAP_CORE_SUBSYSTEMS,
  VALDEVRA_MAP_IDENTITY,
  VALDEVRA_MAP_OWNERSHIP_BOUNDARIES,
  VALDEVRA_MAP_PRINCIPLES,
  VALDEVRA_MAP_SECTIONS,
  VALDEVRA_MAP_STUDIO_SUBSYSTEMS,
  analyzePackageDependencyGraph,
  buildDeprecationMigrationReport,
  buildMapSbomReport,
  buildProjectMapManifestJsonSchema,
  evaluateLicenseCompatibility,
  hasUnsafePrototypeKey,
  validateProjectMapManifest,
} from '../core/valdevraMapSpec.ts';
import {
  summarizeSupplyChainArtifacts,
} from './mapSupplyChain.ts';
import type { StudioAuthService } from './studioAuth.ts';

export interface MapGovernanceRoutesOptions {
  authService: Pick<StudioAuthService, 'resolveRequestActor'>;
  artifactsRootDir?: string;
}

const MAX_KNOWN_CORE_IDS = 500;

/**
 * Mounts read-only Valdevra MAP v2.0.0 governance endpoints and a server-side
 * project manifest contract validator on the Express Control Plane server.
 */
export function mountMapGovernanceRoutes(
  app: Express,
  options: MapGovernanceRoutesOptions
): { routes: string[] } {
  const jsonBody = express.json({ limit: '512kb' });

  const requireStudioAdmin = (req: Request, res: Response): boolean => {
    const actor = options.authService.resolveRequestActor(req);
    if (!actor) {
      res.status(401).json({
        code: 'AUTH_REQUIRED',
        error: 'Studio authentication required. Sign in to continue.',
      });
      return false;
    }
    if (!actor.isSuperAdmin && actor.role !== 'superadmin') {
      res.status(403).json({
        code: 'FORBIDDEN',
        error: 'Studio superadmin role required to access MAP governance endpoints.',
      });
      return false;
    }
    return true;
  };

  app.get('/api/studio/map/spec', (req: Request, res: Response) => {
    if (!requireStudioAdmin(req, res)) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      identity: VALDEVRA_MAP_IDENTITY,
      ownershipBoundaries: VALDEVRA_MAP_OWNERSHIP_BOUNDARIES,
      studioSubsystems: VALDEVRA_MAP_STUDIO_SUBSYSTEMS,
      coreSubsystems: VALDEVRA_MAP_CORE_SUBSYSTEMS,
      adrs: VALDEVRA_MAP_ADRS,
      principles: VALDEVRA_MAP_PRINCIPLES,
      sections: VALDEVRA_MAP_SECTIONS,
    });
  });

  app.get('/api/studio/map/schemas/project-manifest', (req: Request, res: Response) => {
    if (!requireStudioAdmin(req, res)) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildProjectMapManifestJsonSchema());
  });

  app.get('/api/studio/map/sbom', (req: Request, res: Response) => {
    if (!requireStudioAdmin(req, res)) return;
    res.setHeader('Cache-Control', 'no-store');
    const sbom = buildMapSbomReport();
    res.json({
      ...sbom,
      licenseCompatibility: evaluateLicenseCompatibility(sbom),
    });
  });

  app.get('/api/studio/map/supply-chain', (req: Request, res: Response) => {
    if (!requireStudioAdmin(req, res)) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json(summarizeSupplyChainArtifacts(options.artifactsRootDir));
  });

  app.get('/api/studio/map/dependency-graph', (req: Request, res: Response) => {
    if (!requireStudioAdmin(req, res)) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json(analyzePackageDependencyGraph());
  });

  app.get('/api/studio/map/governance-report', (req: Request, res: Response) => {
    if (!requireStudioAdmin(req, res)) return;
    res.setHeader('Cache-Control', 'no-store');
    const sbom = buildMapSbomReport();
    const licenseCompatibility = evaluateLicenseCompatibility(sbom);
    const deprecations = buildDeprecationMigrationReport();
    const dependencyGraph = analyzePackageDependencyGraph();
    const supplyChain = summarizeSupplyChainArtifacts(options.artifactsRootDir);
    res.json({
      specVersion: VALDEVRA_MAP_IDENTITY.version,
      generatedAt: new Date().toISOString(),
      sbomSummary: {
        format: sbom.format,
        totalComponents: sbom.totalComponents,
        licensedComponents: sbom.licensedComponents,
        missingLicenseCount: sbom.missingLicenseCount,
        checksumCoveragePercent: sbom.checksumCoveragePercent,
        canonicalCount: sbom.canonicalCount,
        compatibilityAliasCount: sbom.compatibilityAliasCount,
        thirdPartyCount: sbom.thirdPartyCount,
        licenseBreakdown: sbom.licenseBreakdown,
      },
      licenseCompatibility,
      deprecations,
      dependencyGraph,
      supplyChain,
    });
  });

  app.post('/api/studio/map/validate-manifest', jsonBody, (req: Request, res: Response) => {
    if (!requireStudioAdmin(req, res)) return;
    res.setHeader('Cache-Control', 'no-store');

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || !('manifest' in body)) {
      res.status(400).json({
        code: 'MISSING_MANIFEST',
        error: 'Request body must include a "manifest" string or JSON object.',
      });
      return;
    }

    const rawManifest = body.manifest;
    if (
      typeof rawManifest !== 'string' &&
      (!rawManifest || typeof rawManifest !== 'object' || Array.isArray(rawManifest))
    ) {
      res.status(400).json({
        code: 'INVALID_MANIFEST_TYPE',
        error: 'Field "manifest" must be a JSON string or object.',
      });
      return;
    }

    if (typeof rawManifest === 'object' && hasUnsafePrototypeKey(rawManifest)) {
      res.status(400).json({
        code: 'UNSAFE_MANIFEST_KEY',
        error: 'Manifest contains disallowed prototype-pollution keys (__proto__, constructor, or prototype).',
      });
      return;
    }

    const knownCorePluginIds = Array.isArray(body.knownCorePluginIds)
      ? body.knownCorePluginIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .slice(0, MAX_KNOWN_CORE_IDS)
      : [];

    const result = validateProjectMapManifest(
      rawManifest as string | Record<string, unknown>,
      knownCorePluginIds
    );

    res.json({
      specVersion: VALDEVRA_MAP_IDENTITY.version,
      ...result,
    });
  });

  return {
    routes: [
      'GET /api/studio/map/spec',
      'GET /api/studio/map/schemas/project-manifest',
      'GET /api/studio/map/sbom',
      'GET /api/studio/map/supply-chain',
      'GET /api/studio/map/dependency-graph',
      'GET /api/studio/map/governance-report',
      'POST /api/studio/map/validate-manifest',
    ],
  };
}
