# @valdevra-cms/projects

Multi-project domain package, root-project routing, isolation policies, application blueprints, and lifecycle protection for **ValdevraCMS Studio**.

## Installation

```bash
npm install @valdevra-cms/projects @valdevra-cms/shared
```

## Usage

```ts
import {
  DEFAULT_ROOT_PROJECT_ID,
  defaultBlueprintRegistry,
  resolveProjectRoute,
} from '@valdevra-cms/projects';

const blueprints = defaultBlueprintRegistry.list();
```

## Repository

Part of [`valdevra-studio/valdevracms`](https://github.com/valdevra-studio/valdevracms).

## License

MIT
