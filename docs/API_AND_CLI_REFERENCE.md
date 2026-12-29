# Valdevra Studio API & CLI Reference

Complete reference for the HTTP endpoints mounted by `server.ts`, the root `package.json` scripts, and the `valdevra` CLI inside **[`valdevra-studio/valdevracms`](https://github.com/valdevra-studio/valdevracms)** (powered by **[`valdevra-studio/valdevra.js`](https://github.com/valdevra-studio/valdevra.js) `v1.1.0`**).

---

## 1. Security & Runtime Defaults

All endpoints served by `server.ts` enforce:

- `x-powered-by` disabled (`app.disable('x-powered-by')` + `hidePoweredBy: true` on Valdevra.js middleware).
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- Fail-closed same-origin CORS by default (no wildcard `Access-Control-Allow-Origin: *` unless `corsOrigin` is explicitly configured).
- `401`-before-`404` authentication checks on protected project routes, followed by project-scoped RBAC checks (`403`).
- `HEAD /` supported alongside `GET /` for uptime probes.
- Unmatched `/api/*` requests return JSON `404 { "error": "API route not found" }`.

---

## 2. Core Valdevra.js CMS Runtime Endpoints

Mounted via `createCmsValdevraServerRuntime().mountRoutesOnExpress(app)` (`src/server/valdevraServer.ts`):

| Route | Purpose |
| --- | --- |
| `GET /api/health` | Runtime liveness/health JSON payload |
| `GET /api/cms/runtime` | Active Valdevra.js & ValdevraCMS runtime introspection |
| `GET /api/valdevra/ssr` | Server-side rendering endpoint |
| `GET /api/valdevra/openapi.json` | Generated OpenAPI 3.1 specification |
| `GET /api/valdevra/sdk.ts` | Generated TypeScript client SDK |
| `GET /robots.txt` | Generated crawler policy |
| `GET /sitemap.xml` | Generated XML sitemap |

---

## 3. Studio Authentication & Multi-User Accounts (`src/server/studioAuth.ts`)

Session tokens are held strictly in browser memory and sent via `Authorization: Bearer <token>`.

| Prefix / Route | Purpose |
| --- | --- |
| `/api/studio/auth/setup` | First-run admin passcode claim (salted `scrypt` hash in `.valdevra-data/studio-auth.json`) |
| `/api/studio/auth/login` | Sign in with passcode or member email/password |
| `/api/studio/auth/logout` | Terminate active session |
| `/api/studio/auth/session` | Inspect current authenticated session |
| `/api/studio/auth/accounts` | List/create Studio member accounts (`superadmin`) |
| `/api/studio/auth/accounts/:userId` | Update/disable/delete account (revokes tokens via `tokenVersion` / `revokedUsers`) |
| `/api/studio/auth/accounts/:userId/default-project` | Assign default landing project for a member |

---

## 4. Projects, Domains, DNS/TLS, Backups & Extensions (`src/server/projectRoutes.ts`)

| Prefix / Route | Purpose |
| --- | --- |
| `/api/studio/projects` | List/create Studio projects |
| `/api/studio/projects/my-default` | Resolve authenticated user's default project |
| `/api/studio/projects/:id` | Read/update/delete project metadata |
| `/api/studio/projects/:id/set-root` | Assign protected Root Project |
| `/api/studio/projects/:id/archive` | Archive/unarchive project |
| `/api/studio/projects/:id/content` | Project-scoped CMS content summary/access |
| `/api/studio/projects/:id/health` | Project runtime health probe |
| `/api/studio/projects/:id/members` & `/:userId` | Project-scoped member assignments & roles |
| `/api/studio/projects/:id/api-keys` & `/:keyId` | Per-project hashed API key lifecycle |
| `/api/studio/projects/:id/backups` (`/:backupId`, `/download`, `/restore`, `/policy`) | SHA-256 verified project backup snapshots & retention policy (`1..100`) |
| `/api/studio/projects/:id/domains/:domainId/verify` | Real DNS TXT lookup (`_valdevra-verify.<hostname>`) |
| `/api/studio/projects/:id/domains/:domainId/probe-tls` | SSRF-guarded on-demand TLS certificate probe on port `443` |
| `/api/studio/projects/:id/dns/cloudflare-sync` | Sync DNS records to Cloudflare v4 API (returns `409 ADAPTER_NOT_CONFIGURED` when unset) |
| `/api/studio/projects/:id/dns/digitalocean-sync` | DigitalOcean DNS adapter route |
| `/api/studio/projects/:id/extensions` | Project extensions overview |
| `/api/studio/projects/:id/plugins/:pluginId` (`/install`, `/activate`, `/deactivate`, `/config`) | Per-project plugin lifecycle |
| `/api/studio/projects/:id/themes/:themeId` (`/install`, `/activate`, `/config`) | Per-project theme lifecycle |
| `/api/studio/blueprints` | Application blueprints catalog |
| `/api/studio/dns-adapters` | Available DNS adapter status |
| `/api/studio/audit` | Studio audit log |
| `/api/studio/resolve` | Project/domain resolution helper |

---

## 5. Dashboard-First Configuration Platform (`src/server/runtimeEnvConfig.ts`)

| Prefix / Route | Purpose |
| --- | --- |
| `/api/studio/settings/env` | Studio-wide non-secret configuration profiles (`development`, `testing`, `staging`, `production`, custom) |
| `/api/studio/projects/:id/settings/env` | Project-scoped non-secret configuration profiles |
| `/api/studio/projects/:id/env/:envName` | Read/write profile-specific variables |
| `/api/studio/projects/:id/secrets/:envName` & `/:key` | Read-only status metadata for server-only secret references |

See [VALDEVRA_STUDIO_RUNBOOK.md](./VALDEVRA_STUDIO_RUNBOOK.md) for the full variable table and vault/precedence rules.

---

## 6. Multi-Database Orchestration (`src/server/multiDatabaseRoutes.ts`)

Strictly **project-scoped** (`STUDIO_SCOPE_FORBIDDEN` `403` on global `/api/studio/databases*`).

- Base path: `/api/studio/projects/:projectId/databases/*`
- Supports provider install/toggle/uninstall (`valdevra-db-postgres`, `valdevra-db-firestore`), connection CRUD/test/circuit-reset/set-primary/rotate-secret, routing/ownership/settings, explorer/query, dry-run migrations, metadata backup snapshots, preflight restore validation, portability analysis, and audit filtering.

See [MULTI_DATABASE.md](./MULTI_DATABASE.md) for the complete endpoint list and safety rules.

---

## 7. Internal Package Registry & npm-Compatible Proxy (`src/server/packageRegistryRoutes.ts`)

| Prefix / Route | Purpose |
| --- | --- |
| `/api/studio/npm/*` | Internal npm-compatible registry endpoints (e.g. `GET /api/studio/npm/-/ping`) |
| `/api/studio/packages/account` (`/add-from-catalog`, `/import`, `/upload`, `/:pkgKey`, `/:pkgKey/:version/deprecate`, `/:pkgKey/:version/download`) | Account-level internal package repository |
| `/api/studio/packages/organization`, `/settings`, `/tokens`, `/audit`, `/backup`, `/restore` | Registry org, settings, token lifecycle, audit, backup & restore |
| `/api/studio/packages/closure/:pkgKey/:version` | Dependency closure inspection |
| `/api/studio/packages/migration/{status,apply,rollback}` | Registry migration tools |
| `/api/studio/projects/:id/packages` (`/install`, `/install-from-catalog`, `/download`, `/npmrc`, `/:pkgKey/{enable,disable,rollback}`) | Per-project isolated package management (lifecycle scripts disabled by default) |
| `/api/studio/projects/:id/packages/repositories` (`/:repoId`, `/:repoId/sync`) | Per-project repository bindings |

---

## 8. AI Runtime, AI Engineering & Web AI Routes

| Source Module | Endpoints | Notes |
| --- | --- | --- |
| `src/server/aiRoutes.ts` | `/api/ai/{status,turn,turn/stream,approve,mcp,a2a,providers/test,audit}`, `/.well-known/agent.json` | Requires Studio Bearer auth; supports configured server env keys or deterministic local coordinator |
| `src/server/aiEngineeringRoutes.ts` | `/api/ai-engineering/builder/state`, `/api/ai-engineering/projects/:projectId/{audit,safe-command,scan,workspace}` | Allowlisted safe commands only (`ls`, `files`, `test`, `scan`, `status`), zero shell spawning |
| `src/server/webAiRoutes.ts` | `/api/studio/web-ai/compute/{benchmark,diagnostics}`, `/api/studio/projects/:projectId/web-ai/{state,infer,artifacts,knowledge,knowledge/:entryId,reuse,scan}` | CPU-first compute engine (`webgpuSupported: false`); loopback-only SSRF-guarded local endpoint probes |

---

## 9. Root `package.json` Scripts

| Script | Command | Purpose |
| --- | --- | --- |
| `dev` | `tsx server.ts` | Dev server (Express + Valdevra.js + Vite middleware, port `3000`) |
| `build` | `vite build` | Production client bundle (`dist/`) |
| `start` | `node server.ts` | Production server (`NODE_ENV=production`) |
| `build:packages` | `node tools/scripts/build-packages.mjs` | Build all 25 workspace packages (`5` `@valdevra/*` + `20` `@valdevra-cms/*`) |
| `typecheck:packages` | `node tools/scripts/build-packages.mjs --typecheck-only` | Typecheck all 20 `@valdevra-cms/*` packages |
| `deps:check` | `node tools/scripts/build-packages.mjs --check-cycles` | Verify DAG layering & zero cycles |
| `test:packages` | `node tools/testing/run-package-tests.mjs` | Run independent package test suites |
| `pack:verify` | `node tools/testing/verify-external-install.mjs` | Verify packed tarballs in isolated `/tmp` consumer |
| `valdevra:check` | `node tools/scripts/sync-valdevra.mjs check` | Verify 5 `@valdevra/*` facades aligned @ `v1.1.0` |
| `release:check` | `node tools/release/check-readiness.mjs` | Validate manifests, exports, docs, licenses & `dist/` |
| `origins:check` | `node tools/release/check-origins.mjs` | Scan source & `dist/` for blocked remote origins & `workspace:` leaks |
| `docs:check` | `node tools/release/check-docs.mjs` | Verify markdown links, legacy URLs, package repo links & subpath docs |
| `sbom:generate` / `sbom:check` | `node tools/release/generate-sbom.mjs [--check]` | Generate/validate CycloneDX 1.5 SBOM (`dist/sbom.cdx.json`) |
| `provenance:generate` / `provenance:check` | `node tools/release/generate-provenance.mjs [--check]` | Generate/validate unsigned local in-toto v1 provenance (`dist/release-provenance.json`) |
| `release:gate` | `node tools/release/run-release-gate.mjs` | Unified 10-check pre-release gate |
| `typecheck` / `lint` / `test` | `tsc --noEmit` / `eslint .` / `vitest run` | Root app typecheck, lint & Vitest suite |
| `valdevra` | `tsx packages/cli/src/bin.ts` | Run the Valdevra.js CLI locally |

---

## 10. `valdevra` CLI Commands (`npm run valdevra -- <cmd>`)

Common commands (full list in [`packages/cli/README.md`](../packages/cli/README.md)):

- `info` — Print SDK version (`1.1.0`), Node.js version, workspace packages, and adapter list.
- `doctor` — Check Node.js compatibility, AI workspace availability (reports `0/6` optional `packages/ai-*` modules absent in this repo), and the 15-check Universal Pro Audit.
- `audit [universal|a11y|seo|security] [dir] [--json]` — Run core self-test, accessibility, SEO, or static security audit.
- `create` / `generate` / `dev` / `start` / `preview` / `build` / `lint` / `typecheck` / `test` — Scaffolding and lifecycle commands.
- `cache` / `bench` / `inspect` / `deploy` / `migrate` — Artifact cache, micro-benchmarks, static inspection, deployment planning, and SQL migration helpers.
