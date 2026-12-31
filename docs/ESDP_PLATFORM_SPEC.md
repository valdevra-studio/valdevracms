# Valdevra Studio Pro — ESDP Technical Specification

This specification documents the implemented Enterprise Software Development Platform (ESDP) control plane architecture, API surface, lifecycle machine, isolation checks, and operational boundaries in this repository.

> **Architectural Principle:** Studio manages Projects. Projects own and execute their software. Catalog administers resource distribution.

---

## 1. Three-Domain Architecture

| Domain | Scope | Responsibilities |
| --- | --- | --- |
| **Domain A — Valdevra Studio** | Control Plane | Studio Core kernel, authentication/RBAC, project registry, 12-state lifecycle machine, workflow orchestration, governance & audit trail, monitoring, security posture, AI governance ledger, integration metadata registry, and source reconstruction console. |
| **Domain B — Independent Projects** | Per-Project Isolated Boundary | Technology-agnostic software products owning their workspace files, configuration, JSON, manifests, installed Catalog copies, backups, secrets (project AAD), and lifecycle history. |
| **Domain C — Central Catalog** | Distribution Registry | Read-only Studio Catalog metadata and copy-on-install Project Catalog resources verified with SHA-256 digests and `isolated: true` markers. Never executes project plugins inside the shared Studio runtime. |

---

## 2. Studio Core Kernel (`src/server/studioCoreKernel.ts`)

The kernel boots 9 control-plane modules in topological dependency order with circular dependency detection, a DI service registry, a frozen scoped event bus, and graceful shutdown hooks:

1. `studio-core` — Module registry, dependency DAG resolver, DI container, scoped event bus.
2. `project-registry` — Immutable project identity, 12-state lifecycle machine, technology classification, independent duplication.
3. `project-isolation` — `401`-before-`404` authentication, per-project RBAC, symlink blocking, path confinement.
4. `catalog-governance` — Read-only Studio Catalog and copy-on-install SHA-256 verification.
5. `workflow-engine` — Multi-stage project-scoped workflow orchestration with approval gates, retry, and cancel.
6. `governance-audit` — Policy enforcement/audit rules and append-only scoped audit log (capped at `1000` entries).
7. `source-reconstruction` — Read-only source-to-IR inspection and security analysis.
8. `ai-governance` — Explicit read/write path authorization ledger (zero fabricated LLM completions).
9. `integrations-registry` — Secret-free external provider metadata registry.

---

## 3. Control Plane API Surface (`/api/studio/v1/*`)

Every endpoint enforces **strict `401`-before-`404` authentication** via `studioAuth.resolveRequestActor(req)` and server-side RBAC / project-membership authorization.

| Method | Path | Authorization | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/studio/v1/platform` | Authenticated | Platform identity, lifecycle states, workflow templates, honest boundaries |
| `GET` | `/api/studio/v1/modules` | Authenticated | Studio Core module snapshots and recent kernel events |
| `GET` | `/api/studio/v1/health` | Authenticated | Kernel module health summary and uptime |
| `GET` | `/api/studio/v1/monitoring` | Authenticated (project-scoped counts) | Real-time platform snapshot across visible projects |
| `GET` | `/api/studio/v1/projects` | Authenticated (visible only) | Enriched project list with registry metadata |
| `GET` | `/api/studio/v1/projects/:projectId/registry` | `projects:read` | Read project registry metadata and live technology classification |
| `PATCH` | `/api/studio/v1/projects/:projectId/registry` | `projects:settings:write` | Update `version`, validated `repositoryUrl`, and `defaultBranch` |
| `POST` | `/api/studio/v1/projects/:projectId/lifecycle` | `projects:settings:write` | Apply validated 12-state lifecycle transition with governance check |
| `POST` | `/api/studio/v1/projects/:projectId/duplicate` | Superadmin + `projects:read` | Clone project into a new ID with workspace copy and **zero copied secrets** |
| `GET` | `/api/studio/v1/projects/:projectId/dependencies` | `projects:read` | Separated Studio, Project, and Catalog dependency inventory + conflicts |
| `POST` | `/api/studio/v1/projects/:projectId/isolation/verify` | `projects:read` | Live isolation scan on one authorized project; emits event & audit entry |
| `GET` | `/api/studio/v1/projects/:projectId/export` | `projects:read` | Safe JSON manifest export (`esdp-export/1`, `secretsIncluded: false`) |
| `GET` | `/api/studio/v1/isolation/report` | Authenticated (visible only) | Live isolation scan across all visible projects |
| `GET` | `/api/studio/v1/security/posture` | Authenticated (visible only) | Aggregated isolation status, policy counts, denied audit events, credential posture |
| `GET` | `/api/studio/v1/backups/overview` | Authenticated (visible only) | Disk backup manifests (`dirs.root/backups/*.json`) verified per project |
| `GET` | `/api/studio/v1/workflows` | Authenticated (visible only) | List workflow runs (optional `?projectId=` checked against visibility) |
| `POST` | `/api/studio/v1/workflows` | `projects:write` | Create workflow run from one of 11 built-in templates |
| `POST` | `/api/studio/v1/workflows/:runId/advance` | `projects:write` | Advance, approve, fail, cancel, or retry workflow stages |
| `GET` | `/api/studio/v1/governance/policies` | Authenticated | List organization, project, catalog, and resource policies |
| `POST` | `/api/studio/v1/governance/policies` | Superadmin | Create governance policy |
| `PATCH` | `/api/studio/v1/governance/policies/:policyId` | Superadmin | Update policy status/enforcement (`audit` or `enforce`) |
| `DELETE` | `/api/studio/v1/governance/policies/:policyId` | Superadmin | Delete custom governance policy |
| `GET` | `/api/studio/v1/audit` | Authenticated (visible only) | Query scoped audit trail (`projectId`, `domain`, `actorId`, `limit`, `offset`) |
| `GET` | `/api/studio/v1/integrations` | Authenticated (visible only) | List secret-free external provider metadata |
| `POST` | `/api/studio/v1/integrations` | Authenticated / `projects:settings:write` | Register metadata only (rejects literal secret fields with `400`) |
| `POST` | `/api/studio/v1/integrations/:id/revoke` | Superadmin / `projects:settings:write` | Revoke integration metadata entry |
| `DELETE` | `/api/studio/v1/integrations/:id` | Superadmin / `projects:settings:write` | Remove integration metadata entry |
| `GET` | `/api/studio/v1/ai-operations` | Authenticated (visible only) | List AI engineering governance ledger records |
| `POST` | `/api/studio/v1/ai-operations` | `projects:write` | Plan AI operation with validated relative `readScope`/`writeScope` |
| `POST` | `/api/studio/v1/ai-operations/:opId/status` | `projects:write` | Transition AI ledger entry (`planned` → `authorized` → `completed` / `rolled_back`) |

Total implemented control-plane routes: **30**.

---

## 4. 12-State Project Lifecycle Machine

States: `created`, `initializing`, `active`, `development`, `building`, `testing`, `ready_for_release`, `released`, `maintenance`, `archived`, `recovery`, `failed`.

- No-op transitions (`from === to`) return `409 NO_OP_TRANSITION`.
- Disallowed transitions return `409 INVALID_TRANSITION`.
- Promoting to `released` checks the `require_release_approval` governance policy; when enabled and set to `enforce`, omitting `approved: true` returns `409 APPROVAL_REQUIRED` and records a `denied` audit event.
- Every successful transition updates `transitionHistory` (capped at `100` records), emits `project.lifecycle.changed`, and writes an audit record.

---

## 5. Live Isolation Verification

`verifyProjectIsolation()` inspects each authorized project workspace on disk (bounded at `2000` entries per project):

| Check | Finding Code | Severity | Behavior |
| --- | --- | --- | --- |
| Workspace confinement | `PATH_OUTSIDE_ROOT` | `critical` | Verifies resolved `dirs.root` stays within `projectsRoot` and `dirs.workspace` stays within `dirs.root`. |
| Symbolic link scan | `SYMLINK_DETECTED` | `critical` | Flags any symlink via `lstatSync` inside the project workspace without following it. |
| Sensitive filenames | `SENSITIVE_FILE_DETECTED` | `warning` | Flags `.env` (except `.env.example`), `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.keystore`, `id_rsa`, `id_ed25519`. |
| Cross-project references | `CROSS_PROJECT_REFERENCE` | `warning` | Scans text files (`<= 128 KB`) for literal `projects/<otherProjectId>/` paths. |
| Catalog copy integrity | `CATALOG_RECORD_INVALID` | `critical` | Validates `installed-resources.json` entries for 64-char SHA-256 hex digest, `isolated: true`, and traversal-free relative `installedPath`. |

Status resolves to `failed` on any `critical` finding, `warning` on any `warning` finding, and `verified` when clean.

---

## 6. Safe Export, Backups & Persistence

- **Safe Project Export (`GET /api/studio/v1/projects/:projectId/export`)**: Returns schema `esdp-export/1` with `secretsIncluded: false`, project metadata, registry metadata, installed Catalog copy metadata, scoped workflows/AI ledger/integrations, and SHA-256 file hashes (files `<= 2 MB`, excluding symlinks and sensitive credential filenames). Records a `project.exported` audit entry.
- **Backups Overview (`GET /api/studio/v1/backups/overview`)**: Reads real backup manifests from `dirs.root/backups/*.json`, rejects symlinks, and enforces `rec.projectId === project.id`.
- **Atomic Persistence & Purge**: Control-plane state persists via temp-file + `renameSync` (`mode 0o600`) to `.valdevra-data/esdp/control-plane-state.json`. Deleting a project invokes `purgeProjectData(projectId)` to clear its registry, workflows, AI operations, integrations, and project-scoped policies.

---

## 7. Admin UI Workspaces

- `/admin` — Enterprise Control Plane overview (preserves `StudioHomeWorkspace` when `ai-web-builder-pro` dashboard theme is active).
- `/admin/projects/:projectId` — Enhanced with `EsdpProjectLifecyclePanel` (lifecycle transition, inline registry metadata editor, Verify Isolation, Export Manifest, independent Duplicate Project).
- `/admin/workflows` — Multi-stage workflows & approval gates.
- `/admin/releases` — Project release readiness matrix, Build/Release launchers, and open approval gates.
- `/admin/security` — Live isolation scans, findings inspector, recent security events, and boundary notices.
- `/admin/backups` — Per-project disk backup index with checksum status and links to `/admin/projects/:id/source?tab=backups`.
- `/admin/dependencies` — Studio vs Project vs Catalog dependency separation and version mismatch detection.
- `/admin/governance` & `/admin/audit` — Policy management and scoped audit trail.
- `/admin/integrations` — Secret-free external provider metadata registry.
- `/admin/monitoring` — Studio Core module lifecycle states, uptime, and counts.
- `/admin/ai-engineering` — AI operation authorization, scope validation, and rollback ledger.

---

## 8. Honest Infrastructure Boundaries

1. **Logical Isolation Only (`osSandboxActive: false`)**: Project isolation uses `401`-before-`404` authentication, per-project RBAC, symlink blocking, and path confinement inside a single Node.js process. OS-level container/cgroup sandboxing requires external deployment infrastructure.
2. **External Integrations (`unconfigured_credentials`)**: Provider entries store secret-free metadata and environment variable references only; literal secrets/tokens are rejected server-side (`400`).
3. **AI Engineering (`governance-ledger-only`)**: Tracks authorization, explicit path scopes, and rollback references without fabricating LLM completions or pretending an external model executed.
4. **Persistence**: Uses atomic JSON files on local disk (`.valdevra-data/esdp/control-plane-state.json`). Multi-node HA requires an external database and shared object store.
