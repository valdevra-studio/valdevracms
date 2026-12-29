# Standalone Headless Content App Example

Demonstrates composing `@valdevra-cms/core`, `@valdevra-cms/content`, `@valdevra-cms/content-types`, `@valdevra-cms/media`, `@valdevra-cms/seo`, and `@valdevra-cms/storage` without Express or React UI dependencies.

Part of [`valdevra-studio/valdevracms`](https://github.com/valdevra-studio/valdevracms).

## Run & Typecheck

```bash
npm run build:packages
npm --workspace @valdevra-cms/example-standalone-content-app run typecheck
npx tsx examples/standalone-content-app/src/index.ts
```

## Expected Output

```text
Kernel booted: true
Published entry: modular-microkernel-publishing
Article JSON-LD type: Article
Sitemap URLs: 11
```
