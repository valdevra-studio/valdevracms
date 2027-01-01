# ValdevraCMS

**ValdevraCMS** (ValdevraCMS Pro) is a modular, npm-workspaces monorepo Content Management System built exclusively on **[Valdevra.js](https://github.com/valdevra-studio/valdevra.js) (`v1.1.0`)**, extracting reusable CMS subsystems into **20 independent `@valdevra-cms/*` packages** alongside a frozen `@cmsvaldevra/sdk` extension boundary, hot-swappable themes, and capability-enforced plugins.

## Project Identity

- **Project Name:** ValdevraCMS
- **Repository:** `https://github.com/valdevra-studio/valdevracms`
- **Exclusive Web Framework:** [Valdevra.js](https://github.com/valdevra-studio/valdevra.js) `v1.1.0` (`@valdevra/core`, `@valdevra/react`, `@valdevra/server`, `@valdevra/cli`, `@valdevra/types`) — zero Next.js
- **Modular CMS Ecosystem:** `20` publishable ESM packages under `@valdevra-cms/*` (`packages/cms/*`)
- **Extension Contract:** `@cmsvaldevra/sdk` (`v1.0.0`)
- **Runtime Requirements:** Node.js `^20.19.0 || >=22.12.0`, TypeScript `5.9+`, React `19`
- **License:** MIT

## Architecture Highlights

- **Modular NPM Package Ecosystem (`@valdevra-cms/*`):** Independent packages for kernel orchestration, validation & security auditing, storage adapters, content & revisions, custom content types, media, navigation, SEO, permissions, users, themes, hooks/extensions, cache, scheduler, config, logger, API contracts, and Valdevra.js runtime adapters.
- **Microkernel & Capability Security:** Built-in and external plugins receive a frozen, capability-gated API proxy (`settings:read`, `content:write`, `ui:slots`, `hooks:read`, `storage:write`, etc.). Partial registrations on failed activation roll back transactionally.
- **Fault-Isolated Surfaces:** Separate Admin (`[data-valdevra-surface="admin"]`) and Frontend (`[data-valdevra-surface="frontend"]`) token boundaries, wrapped in per-slot and per-route `ValdevraErrorBoundary` isolation with Safe Mode recovery (`/admin?safeMode=true`).
- **Hot-Swappable Themes & Mandatory Slots:** Ships with 13 built-in compliant themes (including `valdevra-cine-review`, `valdevra-store-pro`, `valdevra-editorial-pro`, `valdevra-minimal`, `valdevra-obsidian`, `valdevra-atelier-serif`, `valdevra-midnight-ink`, `valdevra-nordic-slate`, `valdevra-swiss-grid`, `valdevra-vermilion-press`, `valdevra-core-theme`, `valdevra-social-network`, and `valdevra-ai-software-engineering-theme`) implementing all 6 standard `ValdevraSlot` zones.
- **Extensible Plugin & Core Pro Mesh:** Ships with unified **ValdevraCMS Core Pro** (`valdevra-core-pro`), 16 Core SDK Pro modules (`src/core-plugins/*`), and 48 built-in plugin folders (`src/plugins/*`).
- **Global Catalog (`300` Entries):** Unified Catalog across `54` plugins, `19` themes, `10` master bundles (`12` total in the Master Suites view with `2` exclusive suites), `175` inert Packages (`@valdevra`) entries, `26` widgets (`12` website + `14` dashboard), and `16` Core SDK Pro modules.
- **Valdevra Studio Pro UX & Access Control:** Persisted **Grid / Line / Boxed** layout mode across Platform Overview, Project Overview, and front dashboards; strict project-admin RBAC-gated **Dashboard** link in every built-in theme navigation menu; and a **Dashboard-First Configuration Platform** (`/admin/settings/environment` and project settings) with read-only secret status indicators.
- **Valdevra.js Full-Stack Runtime:** Declarative server pages, SSR/HEAD endpoint (`/api/valdevra/ssr`), health & runtime introspection (`/api/health`, `/api/cms/runtime`), OpenAPI 3.1 schema (`/api/valdevra/openapi.json`), generated TypeScript client (`/api/valdevra/sdk.ts`), `robots.txt`, and `sitemap.xml`, with `x-powered-by` stripped and wildcard CORS disabled by default.

## @valdevra-cms/* Package Catalog

| Layer | Packages |
|---|---|
| **Foundation** | `@valdevra-cms/shared`, `@valdevra-cms/validation`, `@valdevra-cms/logger`, `@valdevra-cms/config`, `@valdevra-cms/cache`, `@valdevra-cms/scheduler` |
| **Data & Access** | `@valdevra-cms/storage`, `@valdevra-cms/permissions`, `@valdevra-cms/users`, `@valdevra-cms/projects` |
| **CMS Domains** | `@valdevra-cms/content-types`, `@valdevra-cms/content`, `@valdevra-cms/media`, `@valdevra-cms/navigation`, `@valdevra-cms/seo`, `@valdevra-cms/themes`, `@valdevra-cms/extensions` |
| **Kernel & Runtime** | `@valdevra-cms/core`, `@valdevra-cms/api`, `@valdevra-cms/valdevra` |

See [docs/ECOSYSTEM.md](docs/ECOSYSTEM.md), [docs/PACKAGE_DEPENDENCY_GRAPH.md](docs/PACKAGE_DEPENDENCY_GRAPH.md), [docs/VERSIONING_AND_RELEASE.md](docs/VERSIONING_AND_RELEASE.md), and [docs/NPM_PUBLISHING_READINESS.md](docs/NPM_PUBLISHING_READINESS.md) for architecture and package details.

## Quick Start

```bash
# Clone the canonical repository
git clone https://github.com/valdevra-studio/valdevracms.git
cd valdevracms

# Install dependencies
npm install

# Build workspace packages (@valdevra/* facades + 20 @valdevra-cms/* packages)
npm run build:packages

# Start development server (Express + Valdevra.js + Vite middleware on port 3000)
npm run dev

# Build production client bundle
npm run build

# Start production server
NODE_ENV=production npm start
```

## Monorepo, Supply-Chain & Verification Commands

```bash
# Unified 11-check release gate (deps, valdevra alignment, readiness, changelogs, origins, docs, SBOM, provenance, release tests)
npm run release:gate

# Monorepo package & supply-chain checks
npm run deps:check          # Topological DAG & zero-cycle verification
npm run valdevra:check      # Verify all 5 @valdevra/* facades stay aligned at v1.1.0
npm run build:packages      # Build ESM + .d.ts artifacts for all 25 workspace packages
npm run typecheck:packages  # TypeScript --noEmit across all 20 CMS packages
npm run test:packages       # Run independent tsx --test suites per CMS package
npm run pack:verify         # Pack tarballs & verify external install + tsc + execution
npm run release:check       # Validate manifests, docs, licenses, changelogs & dist/
npm run origins:check       # Scan source & dist/ for blocked CDN/font/script/style origins and workspace: leaks
npm run docs:check          # Check all markdown links, legacy URLs, package repo links & subpath coverage
npm run sbom:generate       # Generate deterministic CycloneDX 1.5 SBOM (dist/sbom.cdx.json)
npm run sbom:check          # Validate dist/sbom.cdx.json matches current workspace artifacts
npm run provenance:generate # Generate local in-toto v1 provenance (dist/release-provenance.json, unsigned-local)
npm run provenance:check    # Validate dist/release-provenance.json & SBOM link

# Root CMS application checks
npm run typecheck
npm run lint
npm test
node --test tools/testing/sbom.test.mjs tools/testing/origins.test.mjs tools/testing/provenance.test.mjs
npx tsx --test src/core/__tests__/kernel.test.ts src/core/__tests__/routing.test.ts src/core/__tests__/specialRendering.test.ts src/core/__tests__/valdevra-js-core.test.ts src/core/__tests__/valdevra-server-migration.test.ts src/valdevra/valdevra.test.ts packages/cli/src/cli.test.ts packages/core/src/core.test.ts packages/types/src/types.test.ts packages/server/src/server.test.ts packages/react/src/react.test.tsx
npm run valdevra -- doctor
npm run valdevra -- audit
```

> **Provenance & signing honesty:** Local provenance records `sourceRevision: null` when no `.git` metadata is present and `signingStatus: "unsigned-local"` (`sigstoreVerified: false`). Publisher Sigstore/cosign signing runs only in external release automation.

## Repository Layout

```text
├── server.ts                        # Valdevra.js + Express entrypoint (port 3000)
├── valdevra.config.ts               # Declarative Valdevra.js configuration
├── packages/
│   ├── types|core|react|server|cli/ # Valdevra.js v1.1.0 framework packages (@valdevra/*)
│   └── cms/                         # 20 independent publishable @valdevra-cms/* packages
├── examples/                        # Runnable headless & Valdevra.js server examples
├── tools/                           # Monorepo build, tarball verification & release scripts
├── docs/                            # Framework, SDK, ecosystem, DAG & release documentation
└── src/
    ├── valdevra/                    # Valdevra.js v1.1.0 runtime core modules
    ├── core/                        # Microkernel bridge & browser persistence adapters
    ├── sdk/                         # Frozen @cmsvaldevra/sdk contract & React extension kits
    ├── server/                      # Thin host server delegation to @valdevra-cms/valdevra
    ├── modules/                     # Core modules (core-pro, core-content, core-admin)
    ├── core-plugins/                # 16 Core SDK Pro modules docked into Core Pro
    ├── plugins/                     # 48 capability-isolated CMS plugin folders
    ├── themes/                      # 13 hot-swappable themes + shared block/review components
    └── components/                  # Admin Studio workspace & Frontend storefront renderer
```

## Environment Variables

Copy `.env.example` as needed:

- `PORT` — HTTP server listening port (default: `3000`)
- `NODE_ENV` — Runtime mode (`development` | `production` | `test`)
- `APP_URL` — Public application origin URL when hosted behind a reverse proxy

## Extension SDK Rules

Every theme and plugin must strictly obey the `@cmsvaldevra/sdk` boundary documented in [docs/VALDEVRA_SDK_GUIDE.md](docs/VALDEVRA_SDK_GUIDE.md):

1. Keep the standard `src/plugins/<id>/` or `src/themes/<id>/` folder layout with `export default` in `index.tsx`.
2. Import **only** from `@cmsvaldevra/sdk`, `react`, `zod`, and `lucide-react` (never `src/core/*`, `src/modules/*`, or sibling extensions).
3. Perform **zero** raw external network requests (`fetch`, `XMLHttpRequest`, `WebSocket`, `axios`) or unsafe execution (`eval`, `new Function`, unsanitized HTML).
4. Pass all 6 local pre-install verification gates cleanly before installation.

## Runnable Examples

| Example | Packages Used | Run Command |
|---|---|---|
| [Standalone Headless Content App](examples/standalone-content-app/README.md) | `@valdevra-cms/{core,content,content-types,media,seo,storage}` | `npx tsx examples/standalone-content-app/src/index.ts` |
| [Valdevra.js CMS Server & Fetch](examples/valdevra-cms-server/README.md) | `@valdevra-cms/{core,valdevra}`, `@valdevra/{core,server}` | `npx tsx examples/valdevra-cms-server/src/index.ts` |

## Documentation Index

Browse the full **Diátaxis Documentation Hub** at **[docs/README.md](docs/README.md)** (Tutorials, How-To Guides, Reference, Explanation, and Audits).

### Active Guides & Operations

| Document | Purpose |
|---|---|
| [docs/VALDEVRA_STUDIO_RUNBOOK.md](docs/VALDEVRA_STUDIO_RUNBOOK.md) | Production operations, configuration platform, auth, backups, DNS/TLS probing & release checks |
| [docs/API_AND_CLI_REFERENCE.md](docs/API_AND_CLI_REFERENCE.md) | Complete HTTP endpoint map, `package.json` scripts, and `valdevra` CLI command reference |
| [docs/DASHBOARD_AND_WIDGETS.md](docs/DASHBOARD_AND_WIDGETS.md) | Dashboard themes, widget catalog, Grid/Line/Boxed layout mode, theme menu RBAC & kernel enforcement |
| [docs/VALDEVRA_SDK_GUIDE.md](docs/VALDEVRA_SDK_GUIDE.md) | Complete plugin & theme developer guide for `@cmsvaldevra/sdk` (`v1.0.0`) |
| [docs/ECOSYSTEM.md](docs/ECOSYSTEM.md) | Modular `@valdevra-cms/*` npm workspace architecture (20 packages) |
| [docs/PACKAGE_DEPENDENCY_GRAPH.md](docs/PACKAGE_DEPENDENCY_GRAPH.md) | Topological DAG layering and cycle rules |
| [docs/VERSIONING_AND_RELEASE.md](docs/VERSIONING_AND_RELEASE.md) | SemVer policy, supply-chain release gates, changelogs & GitHub Actions publishing |
| [docs/NPM_PUBLISHING_READINESS.md](docs/NPM_PUBLISHING_READINESS.md) | Mandatory manifest, tarball, artifact & supply-chain checklist for `@valdevra-cms/*` |
| [docs/VALDEVRA_FRAMEWORK.md](docs/VALDEVRA_FRAMEWORK.md) | Verified capabilities & conventions of `valdevra-studio/valdevra.js` (`v1.1.0`) |
| [docs/MULTI_DATABASE.md](docs/MULTI_DATABASE.md) | Project-scoped PostgreSQL & Firebase Firestore orchestration |
| [docs/VALDEVRA_WEB_AI.md](docs/VALDEVRA_WEB_AI.md) | Valdevra Web AI architecture & compatibility matrix |
| [docs/AI_WEB_BUILDER_PRO_THEME.md](docs/AI_WEB_BUILDER_PRO_THEME.md) | AI Web Builder Pro administration theme reference |
| [docs/AI_SOFTWARE_ENGINEERING_BUILDER.md](docs/AI_SOFTWARE_ENGINEERING_BUILDER.md) | AI-Powered Software Engineering Builder ecosystem |
| [docs/rendering/RENDERING-ARCHITECTURE.md](docs/rendering/RENDERING-ARCHITECTURE.md) | Valdevra.js rendering engine architecture & ADR-001 |

### Audits, Status & Historical Records

| Document | Status / Scope |
|---|---|
| [docs/VALDEVRA_STUDIO_PRO_V1_2_AUDIT.md](docs/VALDEVRA_STUDIO_PRO_V1_2_AUDIT.md) | Latest master engineering audit (`v1.2`), verified counts, fixes & honest external limits |
| [docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md](docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md) | Rendering engine implementation status snapshot |
| [docs/VALDEVRA_STUDIO_AUDIT.md](docs/VALDEVRA_STUDIO_AUDIT.md) | Earlier Studio & Projects phased architecture audit |
| [docs/DASHBOARD_CONFIG_PLATFORM_AUDIT.md](docs/DASHBOARD_CONFIG_PLATFORM_AUDIT.md) | Dashboard-First Configuration Platform verification audit |
| [docs/MULTI_DATABASE_REPOSITORY_AUDIT.md](docs/MULTI_DATABASE_REPOSITORY_AUDIT.md) | Multi-Database repository audit & phased build plan |
| [docs/FRAMEWORK_PACKAGES_CATALOG_MIGRATION.md](docs/FRAMEWORK_PACKAGES_CATALOG_MIGRATION.md) | Migration record moving 150 specs + 25 workspace packages into `Catalog → Packages (@valdevra)` |
| [docs/VALDEVRA_PACKAGES_REGISTRY.md](docs/VALDEVRA_PACKAGES_REGISTRY.md) | Retired standalone plugin historical reference |

## Contributing & Security

- Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening pull requests.
- Report security vulnerabilities following [SECURITY.md](SECURITY.md).
- Canonical repositories: [valdevra-studio/valdevracms](https://github.com/valdevra-studio/valdevracms) (ValdevraCMS / Studio) and [valdevra-studio/valdevra.js](https://github.com/valdevra-studio/valdevra.js) (Valdevra.js framework).
