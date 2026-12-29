# Versioning, Changelog & Release Workflow

ValdevraCMS ([`valdevra-studio/valdevracms`](https://github.com/valdevra-studio/valdevracms)) manages `@valdevra-cms/*` releases with strict SemVer discipline, reproducible builds, local supply-chain verification, and human-gated publishing workflows.

- **CMS & Studio Repository:** [https://github.com/valdevra-studio/valdevracms](https://github.com/valdevra-studio/valdevracms)
- **Framework Repository:** [https://github.com/valdevra-studio/valdevra.js](https://github.com/valdevra-studio/valdevra.js)

## Versioning Policy

- **Current Baseline:** `1.0.0` across all 20 `@valdevra-cms/*` packages; `@valdevra/{types,core,react,server,cli}` at `1.1.0`.
- **SemVer Rules:**
  - **PATCH (`1.0.x`):** Bug fixes, security hardening, internal optimizations preserving public exports and schema compatibility.
  - **MINOR (`1.x.0`):** Backward-compatible new CMS APIs, helper utilities, or additive optional schema fields.
  - **MAJOR (`x.0.0`):** Breaking API signature removals, minimum Node.js bumps, or `@cmsvaldevra/sdk` contract changes.
- **No `workspace:*` Specifiers:** All internal cross-package dependencies declare standard npm SemVer ranges (e.g. `^1.0.0`) so `npm pack` produces directly installable tarballs.

## Local Pre-Release Checklist

Run every verification gate before tagging or publishing:

```bash
# 1. Verify topological DAG & zero circular dependencies
npm run deps:check

# 2. Verify @valdevra/* facades stay aligned at v1.1.0
npm run valdevra:check

# 3. Build @valdevra/* framework facades + all 20 @valdevra-cms/* packages
npm run build:packages

# 4. Execute independent node:test/tsx suites inside each package
npm run test:packages

# 5. Pack all tarballs and verify install + tsc + runtime in an isolated /tmp consumer
npm run pack:verify

# 6. Validate manifests, docs, licenses, changelogs, origins, SBOM, provenance & release tool tests
npm run release:gate

# 7. Run full root CMS app verification
npm run typecheck
npm run lint
npm test
npm run valdevra -- doctor
npm run valdevra -- audit
npm run build
```

Individual supply-chain artifacts can also be generated and checked directly:

```bash
npm run origins:check        # Scan index.html, src/, packages/, dist/ for blocked remote origins & workspace: leaks
npm run sbom:generate        # Emit deterministic CycloneDX 1.5 SBOM → dist/sbom.cdx.json
npm run sbom:check           # Verify dist/sbom.cdx.json matches current workspace artifacts
npm run provenance:generate  # Emit local in-toto v1 provenance → dist/release-provenance.json
npm run provenance:check     # Verify dist/release-provenance.json & SBOM digest link
node --test tools/testing/sbom.test.mjs tools/testing/origins.test.mjs tools/testing/provenance.test.mjs
```

> **Honest provenance metadata:** Local builds emit `sourceRevision: null` when `.git` is unavailable, `signingStatus: "unsigned-local"`, and `sigstoreVerified: false`. Cryptographic Sigstore/cosign publisher signatures require external release automation.

## Generating & Checking Changelogs

```bash
# Verify every package has CHANGELOG.md
node tools/release/generate-changelog.mjs --check

# Scaffold missing CHANGELOG.md headers if adding a new package
node tools/release/generate-changelog.mjs
```

## GitHub Actions Release Policy

- **CI (`packages-ci.yml`):** Automatically runs `deps:check`, `build:packages`, `test:packages`, `release:check`, `pack:verify`, `typecheck`, `lint`, and `test` on push and pull requests.
- **Release (`release-packages.yml`):** Runs **only** on manual `workflow_dispatch` (defaulting `dry_run: true`) or explicit version tags `v*`. It **never** auto-publishes on normal commits or pull requests, and actual npm publication requires explicit `dry_run: false` approval plus `NPM_TOKEN` with npm Provenance (`--provenance --access public`).
