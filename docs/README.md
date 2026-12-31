# Valdevra Studio Documentation Hub

Welcome to the documentation for **ValdevraCMS / Valdevra Studio** ([`valdevra-studio/valdevracms`](https://github.com/valdevra-studio/valdevracms)), built exclusively on **[Valdevra.js](https://github.com/valdevra-studio/valdevra.js) (`v1.1.0`)**.

This hub organizes every guide in the repository using the [Diátaxis](https://diataxis.fr/) framework so readers can jump straight to the right kind of documentation.

---

## Quick Start

- **New to Valdevra Studio?** Start with the root [README](../README.md) for setup and architecture highlights.
- **Building a plugin or theme?** Open [VALDEVRA_SDK_GUIDE.md](./VALDEVRA_SDK_GUIDE.md) or visit **Admin → Docs** (`/admin/docs`) inside the running Studio app.
- **Deploying or operating Studio?** Follow [VALDEVRA_STUDIO_RUNBOOK.md](./VALDEVRA_STUDIO_RUNBOOK.md).
- **Looking up an API route or CLI command?** Check [API_AND_CLI_REFERENCE.md](./API_AND_CLI_REFERENCE.md).

---

## 1. Tutorials (Learning-Oriented)

| Document | Focus |
| --- | --- |
| [VALDEVRA_SDK_GUIDE.md](./VALDEVRA_SDK_GUIDE.md) | Step-by-step plugin & theme tutorial for `@cmsvaldevra/sdk` (`v1.0.0`) |
| [Standalone Headless Content App](../examples/standalone-content-app/README.md) | Runnable headless CMS example using `@valdevra-cms/*` without React or Express |
| [Valdevra.js CMS Server & Fetch](../examples/valdevra-cms-server/README.md) | Runnable Web Fetch / OpenAPI / SEO server example using `@valdevra-cms/valdevra` |

## 2. How-To Guides (Task-Oriented)

| Document | Focus |
| --- | --- |
| [VALDEVRA_STUDIO_RUNBOOK.md](./VALDEVRA_STUDIO_RUNBOOK.md) | Production env config, auth/RBAC, backups, DNS/TLS probing & multi-DB cutover |
| [VERSIONING_AND_RELEASE.md](./VERSIONING_AND_RELEASE.md) | SemVer policy, changelogs, `release:gate`, SBOM, provenance & GitHub release flow |
| [NPM_PUBLISHING_READINESS.md](./NPM_PUBLISHING_READINESS.md) | Checklist for preparing `@valdevra-cms/*` packages as `NPM ready` |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | Local development setup, extension rules & pull-request checklist |
| [SECURITY.md](../SECURITY.md) | Vulnerability reporting policy, auth/RBAC hardening & local supply-chain controls |

## 3. Reference (Information-Oriented)

| Document | Focus |
| --- | --- |
| [API_AND_CLI_REFERENCE.md](./API_AND_CLI_REFERENCE.md) | Complete HTTP route map, root `package.json` scripts & `valdevra` CLI reference |
| [ECOSYSTEM.md](./ECOSYSTEM.md) | All 20 `@valdevra-cms/*` workspace packages and their verified runtime dependencies |
| [PACKAGE_DEPENDENCY_GRAPH.md](./PACKAGE_DEPENDENCY_GRAPH.md) | Topological DAG layering (Layers 0–6) and subpath exports |
| [DASHBOARD_AND_WIDGETS.md](./DASHBOARD_AND_WIDGETS.md) | Dashboard themes, widget catalog, Grid/Line/Boxed layout mode & RBAC menu gating |
| [VALDEVRA_FRAMEWORK.md](./VALDEVRA_FRAMEWORK.md) | Verified capabilities of `valdevra-studio/valdevra.js` (`v1.1.0`) |
| [MULTI_DATABASE.md](./MULTI_DATABASE.md) | Project-scoped PostgreSQL & Firebase Firestore contracts, routes & safety rules |
| [VALDEVRA_WEB_AI.md](./VALDEVRA_WEB_AI.md) | Valdevra Web AI Master Plugin architecture & compatibility matrix |
| [AI_WEB_BUILDER_PRO_THEME.md](./AI_WEB_BUILDER_PRO_THEME.md) | AI Web Builder Pro administration theme tokens & workspace routes |
| [AI_SOFTWARE_ENGINEERING_BUILDER.md](./AI_SOFTWARE_ENGINEERING_BUILDER.md) | Three-layer AI Software Engineering Builder ecosystem |
| [PROJECT_SOURCE_RECONSTRUCTION_ENGINE.md](./PROJECT_SOURCE_RECONSTRUCTION_ENGINE.md) | Read-only source-to-IR reconstruction pipeline, security rules, routes & limits |
| [src/sdk/README.md](../src/sdk/README.md) | Quick summary of the frozen `@cmsvaldevra/sdk` boundary rules |

## 4. Explanation (Architecture & Decisions)

| Document | Focus |
| --- | --- |
| [rendering/RENDERING-ARCHITECTURE.md](./rendering/RENDERING-ARCHITECTURE.md) | Valdevra.js rendering engine architecture & ADR-001 |
| [Gap Analysis](../VALDEVRA-RENDERING-GAP-ANALYSIS.md) | Detailed rendering engine technical gap evaluation |
| [Implementation Roadmap](../VALDEVRA-RENDERING-IMPLEMENTATION-ROADMAP.md) | Phased rendering modularization roadmap (`R1`–`R14`) |

## 5. Audits, Status Snapshots & Historical Records

| Document | Status / Scope |
| --- | --- |
| [ESDP_ARCHITECTURE_AND_MIGRATION_AUDIT.md](./ESDP_ARCHITECTURE_AND_MIGRATION_AUDIT.md) | Enterprise Software Development Platform (ESDP) three-domain architecture, migration mapping & honest limits |
| [ESDP_PLATFORM_SPEC.md](./ESDP_PLATFORM_SPEC.md) | ESDP control plane specification: 30 `/api/studio/v1/*` routes, 12-state lifecycle, live isolation verifier & boundaries |
| [VALDEVRA_STUDIO_PRO_V1_2_AUDIT.md](./VALDEVRA_STUDIO_PRO_V1_2_AUDIT.md) | Latest master engineering audit (`v1.2`), verified counts & honest external limits |
| [rendering/RENDERING-IMPLEMENTATION-STATUS.md](./rendering/RENDERING-IMPLEMENTATION-STATUS.md) | Rendering engine implementation status snapshot |
| [VALDEVRA_STUDIO_AUDIT.md](./VALDEVRA_STUDIO_AUDIT.md) | Earlier Studio & Projects phased architecture audit |
| [DASHBOARD_CONFIG_PLATFORM_AUDIT.md](./DASHBOARD_CONFIG_PLATFORM_AUDIT.md) | Dashboard-First Configuration Platform verification audit |
| [MULTI_DATABASE_REPOSITORY_AUDIT.md](./MULTI_DATABASE_REPOSITORY_AUDIT.md) | Multi-Database repository audit & phased build plan |
| [FRAMEWORK_PACKAGES_CATALOG_MIGRATION.md](./FRAMEWORK_PACKAGES_CATALOG_MIGRATION.md) | Migration record moving 150 specs + 25 workspace packages to `Catalog → Packages (@valdevra)` |
| [VALDEVRA_PACKAGES_REGISTRY.md](./VALDEVRA_PACKAGES_REGISTRY.md) | Retired standalone plugin historical reference |

---

## Documentation Verification (Maintaining Zero Drift)

Every documentation change should pass the automated documentation gate:

```bash
npm run docs:check
node --test tools/testing/docs.test.mjs
```

`npm run docs:check` verifies:

1. **Zero broken relative markdown links** across all repo `.md` files.
2. **Zero legacy repository URLs** (deprecated pre-`valdevra-studio` GitHub paths).
3. **Canonical repository links** in every workspace package `README.md`.
4. **Complete subpath export coverage** between every workspace `package.json#exports` and its `README.md`.
5. **Required core documentation files** exist and are non-empty.
