# Valdevra MAP Studio — Architecture Specification (Version 2.0.0)

- **Platform Identity**: Modular Application Platform (MAP)
- **Ecosystem**: Modular Application Ecosystem
- **Architecture Profile**: Enterprise
- **Configuration Status**: Draft

> Valdevra MAP is an Enterprise Modular Application Platform built on a Microkernel, Modular, Layered, Hexagonal and Clean Architecture foundation, operating through a centralized Control Plane, a minimal shared Core Engine, an independent extension ecosystem, a declarative Theme Composition Engine and fully isolated, project-owned application environments.

## Platform Elements & Ownership Boundaries

1. **Studio** — Platform Control Plane (administration, orchestration, governance; does not own project business logic).
2. **Core** — Shared Platform Infrastructure (minimal kernel, DI, lifecycle, manifest/contract validation, security, runtime, observability).
3. **Catalog** — Extension Registry & Distribution (central/private registry, signed artifacts, immutable releases, domain separation).
4. **Plugins** — Project-Scoped Application Capabilities (independent capability-based extensions, composition over inheritance).
5. **Master Plugins** — Umbrella Extension Composition (orchestrates multiple standard plugins without inheritance).
6. **Packages** — Project-Scoped Reusable Libraries (independently versioned libraries with license metadata and SBOM).
7. **Themes** — Project-Scoped Application Composition (declarative layout, presentation, metadata/rules-driven composition).
8. **Components** — Reusable Application Building Blocks (accessible, composable UI elements).
9. **Projects** — Owners of all application functionality, generated source code, business logic, data, configuration, dependencies, and execution.

## Foundational Patterns Adopted vs. Excluded

| Domain | Adopted Patterns | Explicitly Excluded |
| --- | --- | --- |
| Overall Architecture | Microkernel, Modular, Layered, Hexagonal, Clean | Microservices, Distributed |
| Studio | Control Plane, Modular Studio, Workspace-Based, Extensible | Multi-User Collaboration |
| Catalog | Central Registry, Private Registry, Signed Distribution, Immutable Releases | Federated Registry |
| Core Engine | Minimal Kernel, Service Registry, DI, Middleware, Lifecycle, Controlled Loading | Shared Global Mutable State |
| Extensions | Independent Plugins, Master Umbrella, Core Modules, Packages, Components, Composition | Plugin Inheritance |
| Application | DDD, Modular Monolith, Vertical Slice, Component-Based | MVC, CQRS, Micro-Frontend, Event Sourcing |
| Integration | REST APIs, Typed Contracts, Event-Driven, Pub-Sub, Webhooks | GraphQL, gRPC |
| Data & Storage | Domain-Owned, Project-Isolated, Database Adapters, Relational DB, Object Storage | Document DB, Polyglot Persistence |
| Runtime | Project-Scoped, Multi-Runtime Adapters, Process Isolation, Native, Hot Reload, Quotas | Container Runtime, WebAssembly Runtime |
| Frontend | Headless, Design System, Reactive UI, Component-Based, CSR, Accessibility-First | SSR, Hybrid Rendering |
| Delivery | Monorepo + Independently Versioned Packages, Reproducible/Incremental Builds, CI/CD, Artifacts | GitOps |
| Infrastructure | User-Controlled Resources, Local-First, Self-Hosted, Portable, Adapters | Cloud Infrastructure, Edge Computing |
| Continuity | Project-Level Backups, Restore Verification, DR, Versioned Snapshots, Immutable Backups | Cross-Region Replication |
| Interoperability | Open Interfaces, Adapters, Protocol-Neutral, Import/Export, Web Standards | Federated Integration |
| Resilience | Horizontal/Vertical Scaling, Stateless, Layered Caching, Backpressure, Bulkheads, Circuit Breakers | Multi-Region Architecture |
| i18n & a11y | i18n, l10n, RTL, Timezone-Aware, WCAG Compliance | Multi-Currency Support |
| Licensing | License Metadata, SBOM, License Compatibility Validation | Commercial Extension Support, Feature Entitlements |

## Live Control Plane Integration

The interactive **Architecture Governance Center** is available inside Valdevra MAP Studio at `/admin/architecture` (under **System → Architecture (MAP 2.0)**) and exposes:
- Live **Architecture Fitness Functions (12 checks)** evaluated against the active kernel snapshot, including license compatibility compliance and package dependency graph integrity.
- All **9 Ownership Boundaries** and **18 Fundamental Principles**.
- All **12 Studio Control Plane Subsystems** mapped to active Studio routes.
- All **12 Core Engine Subsystems** mapped to concrete repository modules.
- **License Compatibility Validation (Section 27)** classifying SPDX license metadata across all cataloged packages (`permissive`, `weak-copyleft`, `strong-copyleft`, `proprietary-or-custom`, `unspecified`) with interactive classification filtering.
- **Deprecation & Migration Registry (Section 22)** and **Package Dependency Graph Integrity (Section 31)** showing cycle detection, traversal depth, unresolved references, and top fan-in hotspots.
- **Manifest Contract Validator (Sections 6, 16 & 31)** with Draft 2020-12 JSON Schema copy/export, manifest JSON export, live drift comparison against the selected project snapshot, client-side FNV-1a lockfile digest verification, prototype-pollution key rejection, and optional server-side parity verification (`POST /api/studio/map/validate-manifest`) for superadmins.
- Searchable reference for all **34 Specification Sections** with JSON contract export.

The browser-safe machine-readable source of truth lives in `src/core/valdevraMapSpec.ts`.

## Governance REST API Reference

All Control Plane MAP governance endpoints live in `src/server/mapGovernanceRoutes.ts`, enforce `Cache-Control: no-store`, and require Studio authentication (`401`) plus the `superadmin` role (`403`).

| Method & Path | Purpose |
| --- | --- |
| `GET /api/studio/map/spec` | Returns the canonical MAP v2.0.0 identity, 9 boundaries, 12+12 subsystems, 8 ADRs, 18 principles, and 34 sections. |
| `GET /api/studio/map/schemas/project-manifest` | Serves the JSON Schema Draft 2020-12 contract (`$id: https://valdevra.dev/schemas/map-project-manifest-v2.json`). |
| `GET /api/studio/map/sbom` | Returns the live package SBOM inventory (`Valdevra-MAP-SBOM/1.0`) plus `licenseCompatibility`. |
| `GET /api/studio/map/supply-chain` | Reads bounded, non-symlink `dist/sbom.cdx.json` and `dist/release-provenance.json` summaries when generated. |
| `GET /api/studio/map/dependency-graph` | Runs static DFS cycle detection, traversal depth, unresolved ref checks, and fan-in hotspot analysis across catalog packages. |
| `GET /api/studio/map/governance-report` | Returns a consolidated report combining SBOM summary, license compatibility, deprecation registry, dependency graph, and supply-chain status. |
| `POST /api/studio/map/validate-manifest` | Validates a project manifest JSON string or object server-side, rejecting prototype-pollution keys (`__proto__`, `constructor`, `prototype`) with `400 UNSAFE_MANIFEST_KEY`. |

## Project Manifest JSON Schema Contract (Section 6)

`buildProjectMapManifestJsonSchema()` generates the Draft 2020-12 contract for `Valdevra-MAP-Project/2.0` documents:
- Required top-level blocks: `format`, `specVersion`, `project`, `composition`, `extensions`, `isolation`.
- Strict constraints: `format` const `Valdevra-MAP-Project/2.0`, `project.slug` lowercase kebab-case, `extensions.lockfileDigest` pattern `^fnv1a-[0-9a-f]{8}$`, every lockfile entry requiring `scope: "project"`, and `isolation.boundaryStatus` enum `["isolated", "violation"]`.
- Runtime validator (`validateProjectMapManifest`) additionally checks prototype-pollution keys, duplicate domain bindings, duplicate lockfile IDs, core-module leakage into project buckets, count drift, and recomputed FNV-1a digest parity.

## License Compatibility & Deprecation Policies

- **License Compatibility Validation (Section 27):** `evaluateLicenseCompatibility()` classifies `MIT`, `ISC`, `0BSD`, `BSD-*`, `Apache-2.0`, `Unlicense`, `CC0-1.0`, `Zlib`, `BlueOak-1.0.0`, and `WTFPL` as `permissive`; `LGPL-*`, `MPL-2.0`, `EPL-*`, and `CDDL-1.0` as `weak-copyleft`; `GPL-*`, `AGPL-*`, and `SSPL-*` as `strong-copyleft`; missing/`UNSPECIFIED`/`UNKNOWN` as `unspecified`; and any other expression as `proprietary-or-custom`. Overall status resolves to `conflict` (strong copyleft or unspecified), `review-required` (weak copyleft or custom/proprietary), or `compatible`.
- **Deprecation & Migration Policy (Section 22):**
  - *Major-Version Deprecation Window*: no breaking contract removal inside minor/patch releases; deprecated APIs remain available for at least one full major cycle.
  - *Compatibility Alias Resolution*: legacy aliases resolve exclusively to canonical `@valdevra/*` packages and are disallowed in new extension manifests.
  - *Migration Guidance & Notice*: every compatibility alias entry publishes its canonical replacement target in the Governance Compatibility tab and `/api/studio/map/governance-report`.

## Accepted Architecture Decision Records (ADRs)

1. **ADR-001:** Microkernel + Layered + Hexagonal + Clean Architecture foundation.
2. **ADR-002:** Separate Studio Control Plane from isolated project business logic.
3. **ADR-003:** Composition over inheritance for plugins, master plugins, packages, and themes.
4. **ADR-004:** Strict Studio Core vs. Project Catalog separation.
5. **ADR-005:** Per-project isolated storage, configuration, and routing boundaries.
6. **ADR-006:** REST + typed contracts + event-driven integration over GraphQL/gRPC.
7. **ADR-007:** Declarative CSR theme composition engine with separated frontend/admin shells.
8. **ADR-008:** Local-first self-hosted infrastructure and user-controlled project resources.

## Honest Infrastructure Boundaries

- **Configuration Status:** `Draft` — specification contracts and governance checks are active, while platform-level deployment profiles remain user-controlled.
- **Logical vs. OS Isolation:** Project isolation is enforced logically inside a single Express/browser runtime process via separate buckets, route guards, and manifest validation; OS-level container or VM sandboxing is not provisioned by this runtime.
- **Local Provenance Signing:** `dist/release-provenance.json` records local SHA-256 digests with `signingStatus: "unsigned-local"` and `sigstoreVerified: false`. Cryptographic Sigstore/cosign attestation is an external CI/CD prerequisite.
- **Frontend Rendering:** The application executes as a client-side rendered (CSR) SPA with no SSR or hybrid rendering layer.
- **Symlink & Input Hardening:** `src/server/mapSupplyChain.ts` uses `fs.lstatSync` to reject symbolic links and enforces a 2 MiB artifact cap; `POST /api/studio/map/validate-manifest` enforces a 512 KiB JSON body limit, caps `knownCorePluginIds` at 500 items, and rejects prototype-pollution keys.

