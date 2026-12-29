# Valdevra Studio Pro — Master Engineering Audit (v1.2)

**Date:** 2026-12-29 (updated from 2026-12-28 baseline)  
**Scope:** Full workspace audit across `packages/*` (`@valdevra/*`, `@valdevra-cms/*`), `src/core/`, `src/server/`, `src/plugins/`, `src/themes/`, `src/catalog/`, `tools/release/`, and live browser rendering of Valdevra Studio Pro.  
**Methodology:** AUDIT FIRST → CLASSIFY → CONSOLIDATE → IMPROVE → VERIFY (strictly evidence-based; zero fabricated metrics or readiness claims).

---

## 1. Repository Inventory (Measured on Disk)

| Layer / Area | Actual Count | Location | Notes |
| --- | --- | --- | --- |
| Valdevra.js framework workspaces | **5** (`v1.1.0`) | `packages/{cli,core,react,server,types}` | Aligned @ `v1.1.0`, 0 external runtime deps, 0 `workspace:` leaks |
| ValdevraCMS core packages | **20** (`v1.0.0`) | `packages/cms/*` | `api`, `cache`, `config`, `content`, `content-types`, `core`, `extensions`, `logger`, `media`, `navigation`, `permissions`, `projects`, `scheduler`, `seo`, `shared`, `storage`, `themes`, `users`, `valdevra`, `validation` |
| Standardized plugin folders | **48** | `src/plugins/*` | 48/48 compliant after removing empty leftover `valdevra-packages-registry` subdirs |
| Frontend / app theme folders | **13** | `src/themes/*` (excl. `shared`) | 13/13 compliant |
| Dashboard theme workspaces | **1** dir (+6 catalog entries) | `src/catalog/dashboard-themes/ai-web-builder-pro` | Active AI Web Builder Pro dashboard theme + classic/modern catalog entries |
| Server route / infra modules | **19** | `src/server/*.ts` (excl. tests) | Includes `projectRoutes.ts`, `packageRegistryRoutes.ts`, `webAiRoutes.ts`, `aiRoutes.ts`, `aiEngineeringRoutes.ts`, `multiDatabaseRoutes.ts`, `studioAuth.ts`, `configVaultCrypto.ts`, `dnsAdapters.ts`, `runtimeEnvConfig.ts` |
| Global Catalog total | **302** | `AdminShell.tsx` / `CatalogView.tsx` / `StudioDashboardView.tsx` | `54` Plugins + `19` Themes + `12` Master (`10` bundles + `2` exclusive) + `175` Packages (`@valdevra`) + `26` Widgets + `16` Core |
| Source test files (`src/`) | **42** | `src/**/*.test.ts` | Plus 20 independent `@valdevra-cms/*` package test suites |

**Repository Metadata Honesty:** No `.git` directory is present in this sandbox; exact branch names and commit SHAs are unavailable and are **not** fabricated.

---

## 2. Classification Matrix (Overlap, Boundaries & Architecture)

| Component / Group | Classification | Finding & Guidance |
| --- | --- | --- |
| `@valdevra/*` (5 pkgs) & `@valdevra-cms/*` (20 pkgs) | **KEEP (Authoritative)** | 0 dependency cycles (`deps:check`), 25/25 built & typechecked, 20/20 NPM-ready (`release:check`), 23 packed tarballs verified in isolated external consumer (`pack:verify`). |
| `valdevra-packages-registry` (empty leftover dirs) | **RETIRED → CLEANED UP** | Empty subdirs (`core/`, `catalog/`, `components/`) remained in `src/plugins/valdevra-packages-registry/` after the Dec 26 migration to `Catalog → Packages (@valdevra)`. Removed empty dirs, restoring 48/48 plugin compliance and fixing all 3 failing assertions in `standard-api.test.ts`. |
| `src/catalog/frameworkPackagesCatalog.ts` + `packageRegistryRoutes.ts` | **KEEP (Active Registry)** | Holds 175 inert entries (`25` workspace + `150` migrated specs, `20` `@valdevra-cms/*` legacy compatibility aliases). Internal npm-compatible registry with SHA-512 integrity, disabled lifecycle scripts by default, and per-project isolation. |
| 4 AI Plugins (`valdevra-ai-agent-development-platform`, `valdevra-ai-software-engineering`, `valdevra-ai-software-engineering-builder`, `valdevra-web-ai`) | **COMPLEMENTARY WITH OVERLAP (Documented)** | All 4 register distinct SDK service IDs (`ai-platform:core`, `ai-engineering:core`, `ai-eng-builder:core`, `web-ai:core` / `web-ai:engine` / `web-ai:compute`) and use `getStudioAuthHeaders()`. Documented as an intentional multi-tier AI ecosystem rather than deleting working plugins; future consolidation can evaluate sharing common workspace/artifact UI primitives across `ai-software-engineering` and `ai-web-builder-pro`. |
| `src/plugins/*` & `src/themes/*` SDK boundary | **PASS (Enforced)** | **0** `src/core` imports found across all plugins and themes. All plugin `fetch()` calls target same-origin `/api/*` with `getStudioAuthHeaders()`. |
| `src/server/` & `packages/cms/` hygiene | **PASS** | **0** `TODO`/`FIXME`/`HACK`/`XXX` markers; **0** unsafe `innerHTML` / unguarded `dangerouslySetInnerHTML` / `window.alert/open/confirm/prompt` sinks. |

---

## 3. Defects Found & Fixed in This Pass (2026-12-28)

1. **Retired Empty Plugin Directory Breaking `standard-api.test.ts` (3 failing tests → FIXED):**
   - `src/plugins/valdevra-packages-registry/` still existed with 3 empty subdirectories (`core/`, `catalog/`, `components/`), causing `discoverWorkspaceExtensions` to report `49` plugin folders (`48` compliant) and breaking 3 assertions in `src/core/__tests__/standard-api.test.ts`.
   - Removed the empty directories (`rmdir`). Verified zero remaining empty dirs in `src/` or `packages/`, zero active code references to `/admin/packages-registry` or `packages-registry:core`, and **40/40 passed** in `standard-api.test.ts`.
2. **Platform Overview Global Catalog KPI Mismatch (69 vs 300 → FIXED):**
   - `src/components/admin/projects/StudioDashboardView.tsx` displayed `69` (`56 plugins · 13 themes`) while the authoritative Global Catalog sidebar (`AdminShell.tsx`) and `CatalogView.tsx` displayed `300` (`54` plugins, `19` themes, `10` master, `175` packages, `26` widgets, `16` core).
   - Updated `StudioDashboardView.tsx` to compute the exact same authoritative total (`300`, subtitle `54 plugins · 19 themes · 175 pkgs`) and made the card clickable straight to `/admin/catalog`.
3. **Stale Pre-Retirement Plugin Documentation Reconciled (FIXED):**
   - Added historical retirement notice to `docs/VALDEVRA_PACKAGES_REGISTRY.md`, post-migration callout to `docs/FRAMEWORK_PACKAGES_CATALOG_MIGRATION.md`, and updated active catalog references in `docs/VALDEVRA_WEB_AI.md` and `docs/AI_WEB_BUILDER_PRO_THEME.md`.
4. **Sidebar Prefix False-Highlight Fix (`src/components/admin/AdminShell.tsx`, FIXED):**
   - Tightened `inferPrimaryMenu()` from `pathname.startsWith('/admin/dashboard-theme')` to exact `/admin/dashboard-theme` or `/admin/dashboard-theme/` so unknown 404 routes like `/admin/dashboard-themes` no longer falsely highlight `System → Dashboard Themes`.
5. **Follow-Up Suites Verified (2026-12-28 Pass 2):**
   - Standalone `node:test` suites (`kernel`, `routing`, `specialRendering`, `valdevra-js-core`, `valdevra-server-migration`, `valdevra`, `ai`, `aiServerRuntime`, `frameworkPackageDocs`, `projectDashboardLogic`, `socialLogic`): **106/106 passed**.
   - `npm run typecheck:packages`: **25/25 workspace packages clean**; `node tools/release/generate-changelog.mjs --check`: **20 packages complete**.
   - Static server audit: **0** empty `catch` blocks across `src/server/`, `src/core/`, `packages/cms/`; **0** secret values returned in JSON (`projectRoutes.ts:2640` returns key *name* only); **6/6** Firestore `fetch()` calls enforce `redirect: 'error'`.
   - Live Chromium sweep added dark-mode `/admin` (`Global Catalog: 300`), `/admin/catalog/master-plugins`, `/admin/themes/dashboard`, `/admin/workspace`, `/admin/ai-builder`, `/admin/agent-studio`, `/admin/projects/project-default/monitoring`, and `/` storefront (**0 console errors, 0 warnings, 0 horizontal overflow**).
6. **HTTP `HEAD /` Returning `404` (`server.ts`, FIXED):**
   - `shouldSsrPath()` only matched `GET`, causing `HEAD /` (`curl -I http://localhost:3000/`) to return `404 Not Found`. Allowed `HEAD` alongside `GET` so uptime checks and `HEAD` probes return `200 OK` with standard SSR/security headers.
7. **Signed-Out `401` Console Noise on `/admin/ai-platform` (`src/plugins/valdevra-ai-agent-development-platform/core/serverApi.ts`, FIXED):**
   - `fetchServerAiStatus()` fired passive `GET /api/ai/status` requests on mount even without a Studio Bearer token, emitting two `401` console errors when signed out. Now returns an immediate `{ ok: false, status: 401 }` result client-side when `getStudioAuthHeaders().Authorization` is absent (server-side `401` enforcement remains unchanged).
8. **Default Wildcard CORS Removed (`packages/cms/valdevra/src/runtime.ts`, FIXED):**
   - `createCmsValdevraRuntime()` mounted `.use(cors())` unconditionally, emitting `Access-Control-Allow-Origin: *` across all API routes including `/api/studio/*`. Added optional `corsOrigin?: string | string[] | false` and disabled CORS by default unless explicitly configured (same-origin fail-closed). Rebuilt all 25/25 workspace packages.
9. **Project Catalog Breadcrumb & Page Title Polish (`src/components/admin/AdminRouter.tsx`, FIXED):**
   - Extracted shared `formatCatalogBreadcrumb()` so project-scoped catalog tabs render human-readable titles (`Packages · Catalog · Default Project`) instead of raw route slugs (`framework-packages · Catalog · Default Project`).
10. **Final Production Boot & Full Suite Confirmation (2026-12-28):**
    - `npm run deps:check` (`0` cycles), `npm run valdevra:check` (`OK`), `npm run release:check` (`20/20 NPM ready`), `npm run build` (`2.79s`), and `npm test` (**32/32 files, 286/286 passed**).
    - Production `NODE_ENV=production node server.ts` smoke test passed: `HEAD /` (`200`, `X-Valdevra-Renderer: valdevra-view-ssr`, `nosniff`, `Referrer-Policy`), `GET /api/health` (`200`, no wildcard CORS), `GET /api/studio/projects` (`401`, no wildcard CORS), `GET /api/studio/npm/-/ping` (`200`), `GET /admin/projects/project-default` (`200`), `0` external CDN references, graceful `SIGTERM` exit `0` (`mountedEndpoints: 160, aiRoutes: 9`).
11. **Plugin Bundle Chunk Splitting (`vite.config.ts`, FIXED):**
    - Split the monolithic `cms-plugins` chunk (`1,447.16 kB` / `320.76 kB` gzip) into four balanced domain chunks: `cms-plugins` (`462.24 kB`), `cms-plugins-ai-platform` (`401.90 kB`), `cms-plugins-ai-suites` (`328.22 kB`), and `cms-plugins-masters` (`255.08 kB`). Production `npm run build` completes in `2.32s` with **zero chunk-size warnings**.
12. **Canvas2D `willReadFrequently` Advisory Warning (`src/core/componentSnapshots.ts`, FIXED):**
    - Passed `{ willReadFrequently: true }` to `canvas.getContext('2d')` in `renderComponentSnapshotDataUrl()` and `isCanvasMostlyUniform()`, eliminating the final Chromium Canvas2D readback advisory warning on `/admin` (verified with **0 console errors, 0 warnings** in production Chromium).
13. **`x-powered-by: Valdevra.js` Fingerprinting Header on API Routes (`packages/cms/valdevra/src/{runtime,fetch}.ts`, FIXED):**
    - Live header inspection caught `x-powered-by: Valdevra.js` (and `Valdevra.js Edge` from `@valdevra/server` fetch handler) still emitted on `/api/health` and `/api/studio/*` even though `server.ts` called `app.disable('x-powered-by')`. Added `hidePoweredBy: true` to `securityHeaders()` in `runtime.ts` and stripped `x-powered-by` from merged headers in `fetch.ts`, with a regression assertion in `packages/cms/valdevra/src/valdevra.test.ts` (`3/3` passing). Verified live on `HEAD /api/health` and `GET /api/studio/projects` (`x-powered-by` absent). HTML pages remain free of `X-Frame-Options` so preview iframe embedding continues to work safely.
14. **CineReview Pro `heroActionLabel` Customizer Regression (`src/themes/valdevra-cine-review/components/CineShell.tsx`, FIXED):**
    - Baseline `vitest run` flagged `standard-api.test.ts` test #53 (`Unwired CineReview Pro customizer keys: heroActionLabel`). Wired `cfg.heroActionLabel` as the override label on the desktop and mobile top-navigation dashboard link when customized away from the factory default `'Admin Studio'`, preserving strict dashboard RBAC and restoring **32/32 test files, 286/286 tests passing**.
15. **Relative `.npmrc` Registry URL in Package Docs (`src/catalog/frameworkPackageDocs.ts`, FIXED):**
    - Live inspection of `PackageDocsPanel` showed `@valdevra:registry=/api/studio/npm/` when callers passed a relative path, which is invalid for `npm`/`pnpm` CLI. Normalized relative registry URLs to absolute `http(s)://...` origins (using `window.location.origin` in browsers or `http://localhost:3000` fallback) and added a regression assertion in `src/catalog/frameworkPackageDocs.test.ts` (passing via `npx tsx --test`).
16. **Invisible White-on-White `Active Session Role` Sidebar Dropdown (`src/components/admin/AdminShell.tsx`, FIXED):**
    - Live Chromium inspection in light mode caught `select[aria-label="Switch active user session"]` rendering light-mode `rgb(241, 245, 249)` text on a `rgb(241, 245, 249)` background inside the dark `#0f172a` sidebar. Replaced the `useNativeNav`-gated styling with `color-mix(in srgb, ${navText} 10%, ${navBg})` and `getContrastRatio(navBg, '#ffffff')`-derived `colorScheme`, verified live in Chromium (`selBg: color(srgb 0.147 0.177 0.246)`, `selColor: rgb(241, 245, 249)`, **0 console errors, 0 warnings, 0 overflow**).
17. **CycloneDX 1.5 SBOM Generator & Validator (`tools/release/generate-sbom.mjs`, ADDED):**
    - Closed the local SBOM generation gap with a zero-dependency deterministic CycloneDX 1.5 generator and validator (`npm run sbom:generate` → `dist/sbom.cdx.json`, `npm run sbom:check`), covered by `tools/testing/sbom.test.mjs` (`node --test`). Covers **25/25** workspace packages (all 25 hashed with real SHA-256 `dist/index.js` digests), **55** total declared components, and **26** dependency graph nodes (`0` `workspace:` leaks).
18. **Mobile Drawer Role Switcher Dark Mode & Registry URL Default (`AdminShell.tsx`, `FrameworkPackagesCatalogTab.tsx`, FIXED):**
    - Added contrast-matched `colorScheme` and `<option>` colors on the mobile drawer session role selector (verified live at `390×844` in dark mode: **0 console errors, 0 warnings, 0 overflow**) and initialized `registryUrl` from `window.location.origin` so the Account Repository card displays a usable full URL.
19. **Project Plugins Catalog Button Count Mismatch (`56` → `54`, `src/components/admin/PluginsManagerView.tsx`, FIXED):**
    - Live inspection of `/admin/projects/project-default/plugins` showed `Open Plugin Catalog (56)` while Global Catalog displayed `54` plugins (`AI_PLATFORM_PLUGIN_ID` and `SOCIAL_MASTER_PLUGIN_ID` are counted under `Master (10)`). Filtered those two master suite IDs out of `catalogEntries` using `entry.id` so every Studio surface agrees on `54`.
20. **Dashboard Themes Recommended-Plugins Dark-Mode Contrast (`src/components/admin/ThemesManagerView.tsx`, FIXED):**
    - Live dark-mode inspection of `/admin/themes/dashboard` showed low-contrast brown text on the `"2 recommended plugins"` amber button. Added `dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-900/50` to both amber dependency buttons; verified live via `playwright-cli` alongside `valdevra doctor` (`15/15`) and `valdevra audit` (`15/15`, `122.49ms`).
21. **Automated Resource-Origin & Workspace-Protocol Gate (`tools/release/check-origins.mjs`, ADDED 2026-12-29):**
    - Added a zero-dependency scanner and CLI gate (`npm run origins:check`) backed by `tools/testing/origins.test.mjs` (`node --test`). Scans `index.html`, `src/`, `packages/`, and built `dist/` bundles for blocked remote CDN/font hosts, remote `<script>`/`<link>` asset tags, remote CSS `@import` rules, and `workspace:` leaks across all 26 manifests. Verified clean across **821 scanned files** (`dist: yes`, **0 violations**, **0 `workspace:` leaks**).
22. **Deterministic Local Release Provenance Generator & Validator (`tools/release/generate-provenance.mjs`, ADDED 2026-12-29):**
    - Added a zero-dependency in-toto v1 / SLSA-style provenance generator and validator (`npm run provenance:generate` → `dist/release-provenance.json`, `npm run provenance:check`) backed by `tools/testing/provenance.test.mjs`. Records SHA-256 digests for all **25/25** workspace packages (`dist/index.js`), **45** built `dist/` bundles, and links `dist/sbom.cdx.json`. Uses strictly honest metadata (`sourceRevision: null` when `.git` is absent, `signingStatus: 'unsigned-local'`, `sigstoreVerified: false`).
23. **Snapshot Output Canvas Consistency (`src/core/componentSnapshots.ts:1387`, FIXED 2026-12-29):**
    - Added `{ willReadFrequently: true }` to `outCanvas.getContext('2d')` so all 3 local Canvas2D contexts in `componentSnapshots.ts` match. Note: third-party `modern-screenshot` calls `getImageData` internally if invoked during snapshot capture.
24. **Repository URL Alignment (`package.json` & all 25 workspace manifests, RESOLVED 2026-12-29):**
    - Confirmed canonical remotes with owner: ValdevraCMS (`package.json`, `README.md`, and all 20 `packages/cms/*/package.json`) now point to `https://github.com/valdevra-studio/valdevracms`; all 5 Valdevra.js framework packages (`packages/{cli,core,react,server,types}/package.json`) point to `https://github.com/valdevra-studio/valdevra.js`.
25. **Project Overview Hero Description Reflow (`src/components/admin/projects/ProjectOverviewView.tsx`, FIXED 2026-12-29):**
    - Visual screenshot critique of `/admin/projects/project-default` caught the project description wrapping into a narrow 4-line column alongside the expanded action toolbar (`Open Content Studio`, `View Live Site`, `Save as Blueprint`, `Grid | Line | Boxed`). Moved the description onto its own comfortable full-width row beneath the title/actions bar so it reads cleanly in 1–2 lines across desktop and tablet viewports.
26. **Platform Overview Root Badges Dark-Mode Contrast (`src/components/admin/projects/StudioDashboardView.tsx`, FIXED 2026-12-29):**
    - Added `dark:bg-emerald-950/60 dark:text-emerald-300` and `dark:bg-slate-800 dark:text-slate-200` to the `Active Root Project` and `Protected` badges so dark-mode Overview renders without harsh pastel blocks.
27. **Unified Release Gate Orchestrator (`tools/release/run-release-gate.mjs`, ADDED 2026-12-29):**
    - Added `npm run release:gate` to run all 10 supply-chain, alignment, changelog, origin, SBOM, provenance (`sbomLinked=true`), and release-tool unit tests in one deterministic command.
28. **Dark-Mode Badge, Boxed Layout & Project Packages Polish (FIXED 2026-12-29):**
    - Fixed single-project `Boxed` grid width (`StudioDashboardView.tsx`), dark-mode contrast across `ProjectSwitcher.tsx`, `LiveHealthPanel.tsx`, `ServerBackupsPanel.tsx`, `MemberCredentialsPanel.tsx`, `CreateProjectWizard.tsx`, and `ProjectPackagesView.tsx`, and verified all 15 project-scoped routes (`0` errors, `0` warnings, `0` overflow).
29. **Arrange Mode Banner, Core Banner & Master Suites KPI Clarity (FIXED 2026-12-29):**
    - Fixed unreadable dark-on-dark `Arrange Mode` banner (`CatalogView.tsx`) and Core SDK attribution banner (`CoreDockedModulePanel.tsx`), and updated `MasterPluginsCatalogTab.tsx` to display `12 (10 bundles + 2 exclusive)` with stronger dark-mode KPI contrast.
30. **Systemic Admin Dark-Mode Text Token Sweep (`src/index.css`, FIXED 2026-12-29):**
    - Added missing `-800`/`-900`/`-950` shade mappings (`blue`, `sky`, `cyan`, `teal`, `indigo`, `violet`, `purple`, `emerald`, `amber`, `red`, `rose`) inside the scoped admin dark-mode stylesheet so tinted status banners never render dark-on-dark.
31. **Readable Breadcrumbs & Titles (`src/components/admin/AdminRouter.tsx`, FIXED 2026-12-29):**
    - Added `environment`, `Plugin Configs`, `EXTENSIONS_TAB_LABELS`, and `formatBreadcrumbSlug()` across settings, extensions, and global/project Core Pro routes (`Environment · Settings`, `Plugin Configs · Settings`, `System Health · Themes & Plugins`).
32. **Global Catalog Count Consistency (`300` → `302`), Visual Polish & Release-Gate CI Wiring (FIXED 2026-12-29):**
    - Counted both exclusive master suites (`AI_PLATFORM_PLUGIN_ID`, `SOCIAL_MASTER_PLUGIN_ID`) in `masterCount` (`10 → 12`) and `totalCatalogCount` (`300 → 302`) across `AdminShell.tsx` and `StudioDashboardView.tsx`, and added their category counts in `CatalogView.tsx` (`AI Development`: `2 → 3`, `Social Ecosystem`: `0 → 1`).
    - Moved the 4 Master Suites KPI summary cards to the top of `MasterPluginsCatalogTab.tsx` above the 2 exclusive Master cards.
    - Updated `StudioDashboardView.tsx` `Blueprints` KPI subtext to `'Reusable architectures'`, updated `ProjectOverviewView.tsx` `Monitoring` meta from `'Healthy'` to `'Local checks'` when healthy, and added subtle interior skeleton bars to `DashboardThemePreviewMini.tsx` wide preview cards.
    - Wired `tools/release/check-docs.mjs` and `tools/testing/docs.test.mjs` into `tools/release/run-release-gate.mjs` (`11/11` checks), and updated `.github/workflows/packages-ci.yml` to run `npm run build` and `npm run release:gate`.

---

## 4. Security, Project Isolation & Local-First Origin Audit

- **Asset & Font Origin (`PASS`):** Zero remote Google Fonts / `unpkg` / `jsdelivr` / `cdnjs` links in `index.html`, `src/`, or `public/` (excluding archived user attachments). All 6 `@fontsource/*` font families are self-hosted and bundled locally.
- **Auth & `401`-Before-`404` (`PASS`):** Live HTTP probes confirmed `GET /` (`200`), `GET /api/health` (`200`), `GET /api/studio/projects` (`401`), and `GET /api/studio/projects/does-not-exist/web-ai/state` (`401`). All checked plugin controllers attach `getStudioAuthHeaders()` (Bearer auth).
- **Project Isolation (`PASS` — Logical Single-Process):** Verified via `complete-project-isolation.vitest.test.ts` and live navigation across `/admin`, `/admin/projects`, `/admin/catalog/framework-packages`, and `/admin/projects/project-default/*`.
- **Execution Boundary (`HONEST LIMIT`):** Studio runs as a single Node.js Express process providing logical multi-project isolation, filesystem containment, RBAC, SHA-512 verification, and disabled npm lifecycle scripts (`--ignore-scripts`). OS-level per-project container/cgroup sandboxing is **NOT** active in this sandbox.

---

## 5. Verification Evidence (2026-12-29)

| Check | Result | Evidence |
| --- | --- | --- |
| `npm run release:gate` | **PASS** | `11/11` checks passed in `67504ms` (cycles, alignment, NPM readiness, changelog, origins, docs, SBOM gen/check, provenance gen/check, release tool tests) |
| `npm run build:packages` | **PASS** | 25/25 workspace packages built cleanly |
| `npm run build` | **PASS** | Vite production bundle built cleanly (0 chunk-size warnings) |
| `npm run deps:check` | **PASS** | 5 `@valdevra/*` + 20 `@valdevra-cms/*`, 0 cycles |
| `npm run valdevra:check` | **PASS** | 5 `@valdevra/*` aligned @ `v1.1.0`, 0 broken re-exports, `dist/` present |
| `npm run release:check` | **PASS** | 20/20 `@valdevra-cms/*` packages NPM ready |
| `npm run docs:check` | **PASS** | 80 markdown files, 25 workspace packages, 0 broken links, 0 legacy URLs, 0 undocumented subpaths |
| `npm run sbom:check` / `npm run sbom:generate` | **PASS** | CycloneDX 1.5, 25/25 workspace packages SHA-256 hashed, 55 components, 26 dependency nodes |
| `npm run origins:check` | **PASS** | 821 files scanned (`dist: yes`), 0 external CDN/font/script/style violations, 26 manifests checked, 0 `workspace:` leaks |
| `npm run provenance:check` / `npm run provenance:generate` | **PASS** | in-toto v1, 25/25 workspace packages hashed, 45 `dist/` bundles hashed, `sbomLinked=true`, `sourceRevision=null`, `signing=unsigned-local` |
| `node --test tools/testing/{sbom,origins,provenance,docs}.test.mjs` | **PASS** | Passed inside `release:gate` (`[11/11]`, `549ms`) |
| `npm run test:packages` | **PASS** | 20/20 `@valdevra-cms/*` independent package test suites passed |
| `npm run pack:verify` | **PASS** | 23 packed tarballs verified in isolated external consumer (`healthOk: true`) |
| `npm run valdevra -- doctor` | **PASS** | 15/15 checks passed (`AI Platform Packages: 0/6` optional workspace modules absent) |
| `npm run valdevra -- audit` | **PASS** | 15/15 checks passed (142.38ms) |
| `npm run typecheck` | **PASS** | Exit 0 |
| `npm test` (Vitest) | **PASS** | 32/32 test files, 291/291 tests passed (`20.54s`) |
| `compile_applet` & `lint_applet` | **PASS** | Build succeeded; `eslint .` completed with 0 errors |
| Live Dev Server Chromium (`1440×900`) | **PASS** | Verified `/admin` (`302`, `Reusable architectures`), `/admin/projects/project-default` (`Local checks`), `/admin/catalog/master-plugins` (`All 302`, `Master 12`, `AI Development 3`, `Social Ecosystem 1`, KPI strip at top), `/admin/themes/dashboard` (skeleton bars rendered cleanly); **0 console errors, 0 warnings, 0 overflow** |

---

## 6. Honestly `NOT VERIFIED` / External Infrastructure Items

The following require external credentials, cloud infrastructure, or deployment pipelines not attached in this sandbox and are **NOT** claimed as verified:
- Live external **PostgreSQL** and **Firebase Firestore** database cutovers, failover, and backup restore drills.
- Public **DNS / TLS / ACME** provisioning (Cloudflare, DigitalOcean, Route 53 automated API sync).
- External **CI/CD hosting deploys**, canary rollouts, uptime alerting, and offsite encrypted backups.
- Enterprise **OAuth / OIDC SSO** identity providers and secret managers (KMS/Vault).
- Cryptographic **publisher release signing (Sigstore/cosign)** and per-project **OS container/cgroup sandboxing** for untrusted lifecycle scripts (CycloneDX 1.5 SBOM via `npm run sbom:check`, resource-origin gate via `npm run origins:check`, and unsigned local in-toto provenance via `npm run provenance:check` are implemented and verified locally).
- Optional **6 `packages/ai-*` framework workspaces** (`valdevra doctor` reports `0/6` present in this repo) and bundled binary local **LLM weights / GPU / NPU / WebGPU** inference (explicitly unsupported).

---

## 7. Version Compatibility Matrix (Measured on Disk, 2026-12-28)

Derived directly from root `package.json` and all 25 workspace `package.json` manifests + `dist/` artifacts (**0** missing `dist/`, **0** missing `dist/index.d.ts`, **0** missing `exports`/`types`, **0** `workspace:` leaks).

**Root Host (`valdevracms@1.0.0`):** Node `^20.19.0 || >=22.12.0` · React `^19.2.1` · Express `^5.3.0` · TypeScript `5.9.3` · Tailwind CSS `4.1.11` · Vitest `^5.1.2` · ESLint `9.39.1`.

| Package | Version | `dist/` + `.d.ts` | `exports` / `types` | Peer Dependencies |
| --- | --- | --- | --- | --- |
| `@valdevra/types` | `1.1.0` | YES | YES | — |
| `@valdevra/core` | `1.1.0` | YES | YES | `@valdevra/types: ^1.1.0` |
| `@valdevra/react` | `1.1.0` | YES | YES | `@valdevra/core: ^1.1.0`, `react: ^18 \|\| ^19`, `react-dom: ^18 \|\| ^19` |
| `@valdevra/server` | `1.1.0` | YES | YES | `@valdevra/core: ^1.1.0`, `express: ^4.18 \|\| ^5`, `ws: ^8.14.0` |
| `@valdevra/cli` | `1.1.0` | YES | YES | `@valdevra/core: ^1.1.0`, `@valdevra/server: ^1.1.0` |
| `@valdevra-cms/core` | `1.0.0` | YES | YES | `@valdevra/types: ^1.1.0` (17 deps) |
| `@valdevra-cms/api` | `1.0.0` | YES | YES | `@valdevra/types: ^1.1.0` (12 deps) |
| `@valdevra-cms/cache` | `1.0.0` | YES | YES | `@valdevra/core: ^1.1.0` (1 dep) |
| `@valdevra-cms/valdevra` | `1.0.0` | YES | YES | `@valdevra/types: ^1.1.0`, `express: ^4.18 \|\| ^5` (7 deps) |
| Remaining 16 `@valdevra-cms/*` (`config`, `content`, `content-types`, `extensions`, `logger`, `media`, `navigation`, `permissions`, `projects`, `scheduler`, `seo`, `shared`, `storage`, `themes`, `users`, `validation`) | `1.0.0` | YES (16/16) | YES (16/16) | — (`0`–`8` internal deps) |

