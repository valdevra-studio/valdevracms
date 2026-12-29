# Contributing to ValdevraCMS

Thank you for contributing to **ValdevraCMS** ([`valdevra-studio/valdevracms`](https://github.com/valdevra-studio/valdevracms))!

- **CMS & Studio Repository:** [https://github.com/valdevra-studio/valdevracms](https://github.com/valdevra-studio/valdevracms)
- **Framework Repository:** [https://github.com/valdevra-studio/valdevra.js](https://github.com/valdevra-studio/valdevra.js)

## Development Setup

- Requires **Node.js `^20.19.0 || >=22.12.0`** and npm.
- Install dependencies with `npm install`.
- Build all 25 workspace packages (`5` `@valdevra/*` + `20` `@valdevra-cms/*`) with `npm run build:packages`.
- Start the local development server on port `3000` with `npm run dev`.

## Architecture & Extension Boundaries

- Core microkernel logic lives under `src/core/` and `src/modules/`.
- The public extension contract lives under `src/sdk/` (`@cmsvaldevra/sdk`).
- Built-in plugins (`src/plugins/*`), Core SDK Pro modules (`src/core-plugins/*`), and themes (`src/themes/*`) **must** import exclusively from `@cmsvaldevra/sdk`, `react`, `zod`, and `lucide-react`. Never import `src/core/*`, `src/modules/*`, or sibling extensions directly.
- Never embed secrets, API keys, raw `eval()`, `new Function()`, remote CDN/font imports, or unsanitized HTML injection.
- Never introduce `workspace:*` dependency specifiers into package manifests.

## Required Checks Before Opening a Pull Request

Run all relevant checks locally and verify zero errors:

```bash
# Monorepo & supply-chain verification
npm run deps:check
npm run valdevra:check
npm run build:packages
npm run test:packages
npm run release:gate        # Runs deps, alignment, readiness, changelogs, origins, SBOM, provenance & release tool tests
npm run docs:check          # Verifies zero broken links, zero legacy URLs, package repo links & subpath docs

# Root CMS application verification
npm run typecheck
npm run lint
npm test
node --test tools/testing/sbom.test.mjs tools/testing/origins.test.mjs tools/testing/provenance.test.mjs tools/testing/docs.test.mjs
npx tsx --test src/components/admin/shared/dashboardLayoutMode.test.ts src/core/__tests__/kernel.test.ts src/core/__tests__/routing.test.ts src/core/__tests__/valdevra-js-core.test.ts src/core/__tests__/valdevra-server-migration.test.ts src/valdevra/valdevra.test.ts packages/cli/src/cli.test.ts packages/core/src/core.test.ts packages/types/src/types.test.ts packages/server/src/server.test.ts packages/react/src/react.test.tsx
npm run valdevra -- doctor
npm run valdevra -- audit
npm run build
```

## Pull Request Guidelines

- Keep pull requests focused on a single feature, bugfix, or documentation improvement.
- Add or update unit tests in `src/core/__tests__/`, `tools/testing/`, or `packages/*/src/` for behavioral changes.
- Verify that Admin Studio (`/admin`), Project Overview (`/admin/projects/project-default`), and the active theme storefront (`/`) build cleanly with zero console or bundler warnings (check both light and dark modes for UI changes).
- Update the relevant doc under `docs/` whenever adding or changing CLI scripts, routes, catalog counts, or security boundaries.
