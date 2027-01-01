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
- Live **Architecture Fitness Functions** evaluated against the active kernel snapshot.
- All **9 Ownership Boundaries** and **18 Fundamental Principles**.
- All **12 Studio Control Plane Subsystems** mapped to active Studio routes.
- All **12 Core Engine Subsystems** mapped to concrete repository modules.
- Searchable reference for all **34 Specification Sections** with JSON contract export.

The machine-readable source of truth lives in `src/core/valdevraMapSpec.ts`.
