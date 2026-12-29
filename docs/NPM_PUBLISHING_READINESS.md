# NPM Publishing Readiness Specification

Every `@valdevra-cms/*` package under `packages/cms/` (repository: [`valdevra-studio/valdevracms`](https://github.com/valdevra-studio/valdevracms)) must satisfy all readiness gates enforced by `npm run release:gate` (including `npm run release:check`, `npm run origins:check`, `npm run sbom:check`, and `npm run provenance:check`) and `npm run pack:verify` (`tools/testing/verify-external-install.mjs`) before it can be marked **NPM ready**.

## Mandatory Package Checklist

1. **Package Metadata (`package.json`):**
   - Public scope `@valdevra-cms/<pkg>` with `"private"` omitted or `false`
   - `"publishConfig": { "access": "public" }`
   - `"type": "module"`, `"sideEffects": false`
   - Valid SemVer `"version"`, `"license": "MIT"`, `"author"`, `"homepage"`, `"bugs"`, and `"repository"` pointing to `https://github.com/valdevra-studio/valdevracms` with exact `"directory": "packages/cms/<pkg>"` (framework `@valdevra/*` packages point to `https://github.com/valdevra-studio/valdevra.js`)
   - `"engines": { "node": "^20.19.0 || >=22.12.0" }`
   - Explicit `"main"`, `"types"`, `"exports"`, and `"files": ["dist", "README.md", "CHANGELOG.md", "LICENSE"]`
   - Zero `"workspace:*"` dependency specifiers
2. **Compiled Artifacts (`dist/`):**
   - Clean ESM JavaScript (`dist/*.js`) + TypeScript declaration files (`dist/*.d.ts`) emitted via `tsc -p tsconfig.build.json` (`prepack` hook included)
   - Zero `src/`, `*.test.ts`, `.env`, or `.tsbuildinfo` files leaked into `npm pack --dry-run --json`
3. **Documentation & Legal:**
   - Per-package `README.md` with installation and API usage examples
   - Per-package `CHANGELOG.md`
   - Per-package `LICENSE` (MIT)
4. **Supply-Chain & Origin Artifacts:**
   - Clean `npm run origins:check` scan across `index.html`, `src/`, `packages/`, and `dist/` (zero blocked CDN/font/script/style origins and zero `workspace:` leaks)
   - Up-to-date CycloneDX 1.5 SBOM (`dist/sbom.cdx.json`) validated via `npm run sbom:check`
   - Up-to-date local in-toto v1 provenance (`dist/release-provenance.json`) linked to the SBOM and validated via `npm run provenance:check` (`unsigned-local`; `sigstoreVerified: false` until signed in CI)
5. **Independent Verification:**
   - Passing standalone `tsx --test` suite inside the package directory
   - Verified external `.tgz` extraction + `tsc --noEmit` + Node.js execution in an isolated `/tmp` consumer project

## Publication Status Boundary

All `@valdevra-cms/*` packages in this repository are prepared and verified as **`NPM ready`** only. No package is published automatically to the public npm registry during workspace builds or CI PR checks. Cryptographic publisher signing (Sigstore/cosign) requires external CI release credentials and is **not** performed locally.
