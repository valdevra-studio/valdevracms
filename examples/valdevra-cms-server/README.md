# Valdevra.js CMS Server & Fetch Example

Demonstrates booting `@valdevra-cms/valdevra` (`createCmsValdevraRuntime` + `createCmsFetchHandler`) alongside `@valdevra-cms/core` and `@valdevra/core` (`v1.1.0`) for portable Web Fetch, OpenAPI, manifest, and SEO route serving.

Part of [`valdevra-studio/valdevracms`](https://github.com/valdevra-studio/valdevracms) (powered by [`valdevra-studio/valdevra.js`](https://github.com/valdevra-studio/valdevra.js)).

## Run & Typecheck

```bash
npm run build:packages
npm --workspace @valdevra-cms/example-valdevra-cms-server run typecheck
npx tsx examples/valdevra-cms-server/src/index.ts
```

## Expected Output

```text
Valdevra.js release: 1.1.0
Health status: 200 healthy
Mounted endpoints: 8
Robots sitemap line: Sitemap: https://cms.example.com/sitemap.xml
```
