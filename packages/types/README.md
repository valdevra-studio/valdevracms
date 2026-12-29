# @valdevra/types

Shared strict TypeScript architectural contracts and adapter interfaces for **Valdevra Web Framework Pro (VWF)** with zero runtime dependencies.

## Install

```bash
npm install -D @valdevra/types
```

## Included Contracts

- **Application Kernel & SDK**: `VwfApplication`, `VwfRuntimeContext`, `VwfPluginContext`, `VwfModuleDefinition`, `VwfPluginDefinition`, `VwfDiagnosticsReport`
- **DI & Validation**: `InjectionToken`, `ServiceScope`, `ServiceGraphNode`, `AnyValidationSchema`
- **Ecosystem Adapters**: `ValdevraLoggerAdapter`, `StandardSchemaV1`, `ValidationAdapter`, `CacheAdapter`, `DatabaseDriverAdapter`, `AuthProviderAdapter`, `HttpServerAdapter`, `TestRunnerAdapter`
- **HTTP, Data & Observability**: `EndpointDefinition`, `PageDefinition`, `SecurityHeadersOptions`, `TableDefinition`, `MigrationDefinition`, `TraceRecord`, `PolicyRule`, `StreamingIslandSlot`

## Usage

```ts
import type { VwfApplication, DatabaseDriverAdapter } from '@valdevra/types';
```

## Guides & Repository

- [Valdevra.js Repository](https://github.com/valdevra-studio/valdevra.js)
- [Valdevra.js Getting Started](https://github.com/valdevra-studio/valdevra.js/blob/main/docs/GETTING_STARTED.md)
- [Compatibility matrix](https://github.com/valdevra-studio/valdevra.js/blob/main/COMPATIBILITY.md)
- [ValdevraCMS Integration Reference](../../docs/VALDEVRA_FRAMEWORK.md)
- [Contributing](../../CONTRIBUTING.md)

## License

MIT
