# Changelog — @valdevra-cms/projects

All notable changes to this package are documented in this file.

## [1.0.0] - 2026-12-27

### Added
- Multi-project domain types, root-project defaults (`DEFAULT_ROOT_PROJECT_ID`), and `PROJECT_ROLE_PERMISSIONS` RBAC matrix.
- `ApplicationBlueprintRegistry` with `BUILTIN_APPLICATION_BLUEPRINTS`, `isBuiltin()`, and safe `unregister()` for custom blueprints.
- Project route normalization, reserved platform prefix guards, and `DNS_ADAPTER_REGISTRY` / `HOSTING_ADAPTER_REGISTRY` descriptors.
- Isolated project registry and lifecycle helpers enforcing strict multi-project boundaries.
