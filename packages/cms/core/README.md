# `@valdevra-cms/core`

Headless ValdevraCMS microkernel, `DisposalRegistry`, capability-proxied plugin API, and `@valdevra/core` (`^1.1.0`) DI & lifecycle integration.

## Installation

```bash
npm install @valdevra-cms/core @valdevra/core
```

## Quick Start

```ts
import { createValdevraKernel } from '@valdevra-cms/core';

const kernel = createValdevraKernel();
await kernel.boot();

const posts = await kernel.queryContent('post', { status: 'published' });
console.log(posts.length);
await kernel.destroy();
```

## Subpath Exports

- `@valdevra-cms/core` — Full headless microkernel exports
- `@valdevra-cms/core/disposal` — `DisposalRegistry` lifecycle cleanup helper
- `@valdevra-cms/core/proxy` — Capability-enforced plugin API proxy
- `@valdevra-cms/core/runtime` — `@valdevra/core` DI tokens and signal runtime integration

## Repository

Part of [`valdevra-studio/valdevracms`](https://github.com/valdevra-studio/valdevracms).

## License

MIT
