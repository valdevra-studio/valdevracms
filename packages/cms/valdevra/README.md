# `@valdevra-cms/valdevra`

Official Valdevra.js (`^1.1.0`) integration layer for ValdevraCMS: runtime lifecycle, standard Web Fetch handler, OpenAPI/SDK endpoints, SEO sitemap/robots routes, and Express adapter.

## Installation

```bash
npm install @valdevra-cms/valdevra @valdevra-cms/core @valdevra/core @valdevra/server
```

## Quick Start (Web Fetch / Edge)

```ts
import { createValdevraKernel } from '@valdevra-cms/core';
import { createCmsValdevraRuntime, createCmsFetchHandler } from '@valdevra-cms/valdevra';

const runtime = createCmsValdevraRuntime({
  kernelFactory: () => createValdevraKernel(),
});

const fetchHandler = createCmsFetchHandler(runtime);
const res = await fetchHandler(new Request('http://localhost/api/health'));
console.log(await res.json());
```

## Subpath Exports

- `@valdevra-cms/valdevra` — Full Valdevra.js CMS runtime integration exports
- `@valdevra-cms/valdevra/fetch` — Standard Web Fetch / Edge handler adapter
- `@valdevra-cms/valdevra/express` — Express mount helper

## Repository

Part of [`valdevra-studio/valdevracms`](https://github.com/valdevra-studio/valdevracms).

## License

MIT
