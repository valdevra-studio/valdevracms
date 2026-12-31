# Valdevra Studio Pro — ESDP Architecture & Migration Audit

**Official Product Identity:** Valdevra Studio Pro — Enterprise Software Development Platform (ESDP)  
**Primary Architectural Role:** Enterprise Development Control Plane  
**Fundamental Principle:** **Studio manages Projects. Projects own and execute their software. Catalog administers resource distribution.**  
**Migration Strategy:** Verified incremental migration (zero destructive deletion of working subsystems prior to replacement and automated verification).

---

## 1. Three-Domain Architectural Separation

| Domain | Responsibility | Key Modules in Repository |
| --- | --- | --- |
| **Domain A — Valdevra Studio (Control Plane)** | Bootstrap, module lifecycle, scoped events, project registry, 12-state lifecycle machine, authorization/RBAC, governance policies, workflow orchestration, audit trail, monitoring, source reconstruction orchestration, integration metadata registry | `src/server/studioCoreKernel.ts`, `src/server/esdpControlPlaneRoutes.ts`, `src/server/studioAuth.ts`, `src/server/projectRoutes.ts`, `src/server/projectReconstructionRoutes.ts`, `src/core/esdpTypes.ts` |
| **Domain B — Independent Projects** | Own source code, configuration, generated JSON, dependencies, installed resource copies, assets, databases, backups, history, lifecycle metadata | `.valdevra-data/project-source/projects/<projectId>/`, `.valdevra-data/esdp/`, `src/server/projectSourceRoutes.ts`, `src/server/multiDatabaseRoutes.ts`, `src/server/aiEngineeringRoutes.ts` |
| **Domain C — Central Catalog** | Registry and copy-on-install distribution only; zero global plugin execution, zero shared mutable project runtime | `src/server/catalogDomainRoutes.ts`, `src/core/projectDomainPolicy.ts`, `src/catalog/*` |

---

## 2. Existing Module Assessment & Migration Mapping

| Existing Component | File Path | Status | Migration Outcome | Notes |
| --- | --- | --- | --- | --- |
| Studio Authentication & Sessions | `src/server/studioAuth.ts` | `VERIFIED` | **Retain** | scrypt password hashing, HMAC-SHA256 bearer sessions, `401` enforcement, rate limiting, member revocation. |
| Project Registry, Domains & Backups | `src/server/projectRoutes.ts` | `VERIFIED` | **Refactor / Extend** | Retains all existing routes and `onProjectDeleted` cascade hooks; extended by `/api/studio/v1/*` for 12-state lifecycle, technology classification, and independent duplication. |
| Separated Studio & Project Catalogs | `src/server/catalogDomainRoutes.ts` | `VERIFIED` | **Retain** | Enforces strict Studio Catalog (read-only core modules) vs Project Catalog (copy-on-install with safety backup and SHA-256 integrity). |
| Project Source Workspace & Binary Backups | `src/server/projectSourceRoutes.ts` | `VERIFIED` | **Retain** | Confined to `<dataDir>/projects/<projectId>/` with symlink blocking, atomic writes, Base64 binary safety, rollback. |
| Project Source Reconstruction Engine | `src/server/projectReconstructionRoutes.ts` | `VERIFIED` | **Retain** | Read-only source-to-IR pipeline, secret/credential checks, directory-collision safety, BOM/CRLF-safe dependency stripping, altered-file verification. |
| Multi-Database Workspace | `src/server/multiDatabaseRoutes.ts` | `VERIFIED` | **Retain** | Project-scoped DB routing & backups with cascade purge. |
| Legacy AI Engineering Routes | `src/server/aiEngineeringRoutes.ts` | `PARTIAL` | **Retain / Govern** | Keeps project-scoped workspace scan & safe command allowlist; complemented by `/api/studio/v1/ai-operations` authorization & governance ledger. |
| Package Registry Routes | `src/server/packageRegistryRoutes.ts` | `VERIFIED` | **Retain** | Project-scoped package operations; complemented by `/api/studio/v1/projects/:projectId/dependencies` separation view. |
| CMS Runtime (`valdevraServer.ts`) | `src/server/valdevraServer.ts` | `PARTIAL` | **Relocate (Logical)** | Retained temporarily to keep existing SSR/project preview routes functional. New ESDP Studio Core (`studioCoreKernel.ts`) has zero CMS rendering dependencies. |
| CMS Admin Views (`ContentManagerView`, `BlockEditorView`, `MediaLibraryView`, `MenuBuilderView`) | `src/components/admin/` | `VERIFIED` | **Relocate to Project Scope** | Accessible inside `/admin/projects/:projectId/*` only; removed as primary Studio-level identity. |
| Modular Studio Core Kernel | `src/server/studioCoreKernel.ts` | `NEW (IMPLEMENTED)` | **Add** | Module lifecycle registry, dependency cycle detection, DI service registry, scoped immutable event bus. |
| ESDP Control Plane API (`/api/studio/v1/*`) | `src/server/esdpControlPlaneRoutes.ts` | `NEW (IMPLEMENTED)` | **Add** | 12-state lifecycle, project duplication, workflows, governance policies, audit logs, monitoring, dependency separation, secret-free integrations, AI operation authorization ledger. |
| Enterprise Studio UI Shell & Views | `src/components/admin/esdp/*` | `NEW (IMPLEMENTED)` | **Add** | Enterprise Dashboard, Workflows, Dependencies, Monitoring, Governance & Audit, Integrations, AI Governance, Project Lifecycle panel. |

---

## 3. Data Ownership Matrix

| Data Category | Owner | Storage / Boundary |
| --- | --- | --- |
| Studio configuration & module registry | Studio (Domain A) | In-memory `studioCoreKernel` + `.valdevra-data/esdp/studio-state.json` |
| Studio users & session credentials | Studio (Domain A) | `.valdevra-data/studio-auth.json` (scrypt hashed) |
| Project registry & lifecycle metadata | Studio (Domain A) | `.valdevra-data/studio-projects.json` + `.valdevra-data/esdp/project-registry.json` |
| Project source, JSON, assets, backups | Target Project (Domain B) | `.valdevra-data/project-source/projects/<projectId>/` |
| Project installed resource copies | Target Project (Domain B) | `.valdevra-data/project-source/projects/<projectId>/workspace/` + `meta/installed-resources.json` |
| Project secrets | Target Project (Domain B) | AES-256-GCM envelope bound with `projectId + envName + key` AAD |
| Central Catalog metadata | Catalog (Domain C, Studio-administered) | Read-only repository catalog sources via `/api/studio/catalogs/*` |
| Workflow runs & approval gates | Studio with explicit Project scope | `.valdevra-data/esdp/workflows.json` (purged on project deletion) |
| AI operation authorization ledger | Studio with explicit Project scope | `.valdevra-data/esdp/ai-operations.json` (purged on project deletion) |
| Integration metadata (secret-free) | Studio or Target Project | `.valdevra-data/esdp/integrations.json` (rejects literal credential keys) |
| Governance policies | Studio (org/catalog/project scoped) | `.valdevra-data/esdp/governance-policies.json` |
| Central audit records | Central governance | `.valdevra-data/esdp/audit-log.json` (append-only; filtered by project authorization) |

---

## 4. Honest Operational & Security Boundaries

To maintain strict engineering honesty, the following limits apply in the current runtime environment:

1. **Logical Isolation vs. OS Sandboxing:** In single-process Node.js execution, Project isolation is enforced via server-side `401`-before-`404` authentication, per-project RBAC, ownership verification, `path.resolve` + trailing `path.sep` checks, symlink rejection, and AES-256-GCM AAD scoping. **True untrusted-code execution sandboxing** (containers, cgroups, VMs, or dedicated OS users) requires external deployment infrastructure.
2. **Persistence Backend:** Control-plane state persists via atomic temp-file-and-rename JSON stores under `.valdevra-data/`. High-availability multi-instance deployments require migrating repositories to an external PostgreSQL or managed database backend.
3. **External Integrations & Credentials:** The Integrations Registry tracks explicit configuration metadata, permission scopes, project bindings, and revocation status without storing plaintext secrets. Live Git cloning, CI/CD execution, cloud deploys, and external monitoring pushes remain `unconfigured-credentials` until external credentials and webhooks are provisioned.
4. **AI Engineering Ledger:** `/api/studio/v1/ai-operations` enforces explicit project scope, actor authorization, read/write permissions, task planning, and rollback tracking (`executionMode: 'governance-ledger-only'`). It does **not** fabricate synthetic LLM code completions.
5. **Cryptographic Publisher PKI:** Catalog copy-on-install verifies SHA-256 file integrity and records provenance paths. Full asymmetric publisher key signing/PKI is not provisioned in local mode.
6. **Legacy CMS Preview Compatibility:** Existing ValdevraCMS preview routes remain mounted to preserve backward compatibility for existing projects during incremental migration; Studio Core itself does not execute CMS rendering or project plugins.

---

## 5. Verification Gates

All ESDP changes are verified with:

- Unit tests: `npx tsx --test src/core/esdpTypes.test.ts src/core/projectReconstruction.test.ts src/core/projectSourceValidation.test.ts src/core/projectDomainPolicy.test.ts`
- Isolation & API security tests: `npx vitest run` (including `src/core/__tests__/esdp-control-plane.vitest.test.ts` covering Scenarios A–J)
- Static checks: `npm run typecheck`, `npm run docs:check`, `compile_applet`, and `lint_applet`
