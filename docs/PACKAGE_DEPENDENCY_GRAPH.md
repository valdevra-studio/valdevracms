# Package Dependency Graph & Topological Layering

Every `@valdevra-cms/*` package in [`valdevra-studio/valdevracms`](https://github.com/valdevra-studio/valdevracms) follows a strict **directed acyclic graph (DAG)** verified automatically via `npm run deps:check` (`node tools/scripts/build-packages.mjs --check-cycles`).

```text
Layer 0 (Zero Internal Deps)
  └── @valdevra-cms/shared

Layer 1 (Shared Only / Framework Peer)
  ├── @valdevra-cms/cache        ──▶ shared (peer: @valdevra/core)
  ├── @valdevra-cms/logger       ──▶ shared
  ├── @valdevra-cms/projects     ──▶ shared
  ├── @valdevra-cms/scheduler    ──▶ shared
  ├── @valdevra-cms/seo          ──▶ shared
  └── @valdevra-cms/validation   ──▶ shared, @valdevra/core

Layer 2 (Validation, Schema & Storage)
  ├── @valdevra-cms/config        ──▶ shared, validation
  ├── @valdevra-cms/content-types ──▶ shared, validation
  ├── @valdevra-cms/navigation    ──▶ shared, validation
  ├── @valdevra-cms/permissions   ──▶ shared, validation
  ├── @valdevra-cms/storage       ──▶ shared, validation
  └── @valdevra-cms/themes        ──▶ shared, validation

Layer 3 (Domain Services)
  ├── @valdevra-cms/content      ──▶ content-types, scheduler, shared, validation
  ├── @valdevra-cms/extensions   ──▶ cache, logger, permissions, scheduler, shared, themes, validation, @valdevra/core
  ├── @valdevra-cms/media        ──▶ shared, storage, validation
  └── @valdevra-cms/users        ──▶ permissions, shared

Layer 4 (Microkernel)
  └── @valdevra-cms/core         ──▶ all 16 foundation/domain packages + @valdevra/core (peer: @valdevra/types)

Layer 5 (Transport & API Contracts)
  └── @valdevra-cms/api          ──▶ config, content, content-types, core, media, navigation, seo, shared, themes, users, @valdevra/core, @valdevra/server (peer: @valdevra/types)

Layer 6 (Valdevra.js Runtime Adapter)
  └── @valdevra-cms/valdevra     ──▶ api, config, core, seo, shared, @valdevra/core, @valdevra/server (peers: @valdevra/types, express)
```

## Graph Invariants

1. **Zero Circular Dependencies:** No package in a lower layer may import from a higher layer or sibling at the same layer if a cycle could form.
2. **No React/DOM Lock-In in Core Packages:** Layers 0–6 (`packages/cms/*`) compile as pure headless ESM modules with zero `react`, `react-dom`, `next`, or Express hard dependencies (`express` is accepted only as an optional peer/duck-typed target in `@valdevra-cms/valdevra/express`).
3. **Subpath Export Discipline:** Explicit subpaths declared in `package.json#exports` resolve identically in NodeNext, Vite, Vitest, and TypeScript:
   - `@valdevra-cms/shared`: `./sanitizer`, `./semver`, `./resilience`
   - `@valdevra-cms/validation`: `./schemas`, `./signing`, `./archive`
   - `@valdevra-cms/themes`: `./audit`
   - `@valdevra-cms/content`: `./review`
   - `@valdevra-cms/core`: `./disposal`, `./proxy`, `./runtime`
   - `@valdevra-cms/api`: `./endpoints`, `./pages`
   - `@valdevra-cms/valdevra`: `./fetch`, `./express`
4. **Build Order Guarantee:** `npm run build:packages` builds `@valdevra/{types,core,server,react,cli}` (`v1.1.0`, [`valdevra-studio/valdevra.js`](https://github.com/valdevra-studio/valdevra.js)) first and then compiles all 20 `@valdevra-cms/*` packages (`v1.0.0`) in exact topological order.
