# Project Source Reconstruction Engine

The **Project Source Reconstruction Engine** is a Valdevra Studio-administered, strictly Project-scoped pipeline that reads an existing application directory read-only, converts every discovered text and binary file into a versioned internal JSON intermediate representation (IR), runs static security inspection, presents approval and exclusion controls, reconstructs real source files exclusively inside the target Project workspace, and verifies integrity independently against the internal JSON IR.

## Domain Boundaries

Valdevra Studio enforces strict separation across four domains:

| Domain | Writable by Reconstruction | Purpose |
| --- | --- | --- |
| **Valdevra Studio** (`studio`) | No | Central administration platform, auth/RBAC, governance, and engine console (`/admin/reconstruction`). |
| **Studio Catalog** (`studio-catalog`) | No | Protected, superadmin-only read-only repository of Studio Core modules. |
| **Project Catalog** (`project-catalog`) | No | Independent repository of distributable project plugins, themes, widgets, and packages. |
| **Individual Project** (`project`) | **Yes (selected project only)** | Isolated target workspace (`projects/<projectId>/workspace/`) and session storage (`projects/<projectId>/reconstruction/<sessionId>/`). |

Zero global writable reconstruction routes exist. Every API route is mounted strictly under `/api/studio/projects/:projectId/source/reconstruction/*`.

## Core Pipeline

1. **Read-Only Source Access** — Supports server-side local directory inspection (`POST .../read-local`, superadmin-only, canonical `realpath` checks) or browser read-only directory handles (`showDirectoryPicker({ mode: 'read' })`). Direct file uploads (`multipart/form-data`) and external JSON file imports are disabled.
2. **Complete Source Discovery** — Records regular text files, binary files, hidden dotfiles, directories, permissions, timestamps, BOMs (`utf8`, `utf16le`, `utf16be`, `none`), and line endings (`lf`, `crlf`, `cr`, `mixed`, `none`). Symlinks are recorded as anomalies and never followed. Excluded VCS/dependency/data directories (`node_modules`, `.git`, `.valdevra-data`), non-regular entries, and stat/read errors are logged explicitly in `skippedReadErrors` — never silently dropped.
3. **Internal JSON IR Conversion** — Produces `valdevra.project.reconstruction-ir/v1` with verbatim UTF-8 text (`ignoreBOM: true` so BOM bytes round-trip faithfully), lossless Base64 for binary assets, SHA-256 digests, parsed package manifests, dependency maps, and static module relationships.
4. **IR Integrity Validation** — Validates schema, `readerMode`, forbidden prototype-pollution keys, unique paths, safe `directories` entries, `relationships` entries, `totals.fileCount` consistency, byte sizes, and SHA-256 checksums before inspection and again immediately before reconstruction.
5. **Static Security Inspection (Zero Code Execution)** — Never executes, evaluates, loads, or installs imported code or package lifecycle scripts. Flags path traversal, symlinks, native executable extensions/magic headers, obfuscation, dangerous JS/TS/PHP/Python calls, embedded SVG scripts/handlers, service worker registrations, external redirects, sensitive browser permission APIs, embedded private keys, hardcoded provider tokens, sensitive `.env`/key files (while allowing `.example`/`.sample`/`.template`), suspicious dependencies, credential/exfiltration patterns, and imports targeting Valdevra Studio core/server/catalog internals.
6. **Review & Explicit Approval** — Every file is classified as `approved`, `approved_with_warnings`, `requires_manual_review`, `suspicious`, `blocked`, or `unsupported`. Blocked files can never be written even if requested. Suspicious/manual-review files require explicit approval. Users can exclude files or reject flagged dependencies (stripped safely from reconstructed `package.json` and reported honestly).
7. **Transactional Staging & Atomic Write** — Creates a safety backup first, detects destination directory collisions without crashing, writes and SHA-256-verifies every approved file in a session-local staging directory, commits atomically into the target Project workspace, rolls back modified files if a write error occurs mid-transaction, and removes temporary staging files in `finally`.
8. **Independent Integrity Verification & Outcome Classification** — Re-reads every target file from disk and compares SHA-256 (including recorded hashes for explicitly security-modified files), byte size, encoding, line ending, and BOM against the validated internal JSON IR. Reports the 8 mandatory accounting buckets and an explicit outcome label:
   - `EXACT RECONSTRUCTION` — Every discovered file reconstructed faithfully with zero skips, blocks, modifications, or mismatches.
   - `FILTERED RECONSTRUCTION` — Clean reconstruction of approved files where items were blocked, excluded, unsupported, preserved, or skipped (e.g., `node_modules`).
   - `MODIFIED RECONSTRUCTION` — Approved reconstruction included explicit user-requested security modifications (e.g., stripping rejected dependencies).
   - `PARTIAL RECONSTRUCTION` — Files remain awaiting manual review approval.
   - `FAILED RECONSTRUCTION` — Zero discovered files, or any missing file, hash/size/encoding/BOM/line-ending mismatch, destination collision, or aborted write transaction.

## Routes

| Method | Path | Permission |
| --- | --- | --- |
| `GET` | `/api/studio/projects/:projectId/source/reconstruction/engine-manifest` | `projects:read` |
| `POST` | `/api/studio/projects/:projectId/source/reconstruction/read-local` | `projects:write` + verified superadmin |
| `GET` | `/api/studio/projects/:projectId/source/reconstruction/sessions` | `projects:read` |
| `POST` | `/api/studio/projects/:projectId/source/reconstruction/sessions` | `projects:write` |
| `GET` | `/api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId` | `projects:read` (owner verified) |
| `GET` | `/api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId/file` | `projects:read` (owner verified) |
| `POST` | `/api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId/preview` | `projects:read` (owner verified, dry-run) |
| `POST` | `/api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId/reconstruct` | `projects:write` (owner verified) |
| `POST` | `/api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId/verify` | `projects:read` (owner verified) |
| `DELETE` | `/api/studio/projects/:projectId/source/reconstruction/sessions/:sessionId` | `projects:write` (owner verified) |

UI entry points:
- Studio console: `/admin/reconstruction`
- Project workspace tab: `/admin/projects/:projectId/source?tab=reconstruct`

## Honest Limits & Security Posture

- **Static analysis disclaimer**: Static inspection reduces risk by detecting known suspicious patterns and enforcing structural boundaries, but **cannot guarantee** a project is malware-free.
- **Process isolation model**: In the single-process Node.js runtime, isolation is enforced logically via project RBAC (`401` before `404`), session ownership checks, canonical `realpath` boundary validation, symlink blocking, and zero execution of imported code. OS-level per-project container/cgroup sandboxing is not active in this environment.
- **Resource limits**: Local sessions enforce explicit limits of **800 files** and **32 MB** total payload size per session. Larger multi-GB repositories require streaming/chunked checkpointing outside this local limit.

## Verification

```bash
npx tsx --test src/core/projectReconstruction.test.ts src/core/projectSourceValidation.test.ts src/core/projectDomainPolicy.test.ts
npx vitest run src/core/__tests__/project-reconstruction-isolation.vitest.test.ts src/core/__tests__/project-source-isolation.vitest.test.ts src/core/__tests__/domain-catalog-separation.vitest.test.ts
npm run docs:check
```

See also: [Documentation Hub](./README.md) · [Security Policy](../SECURITY.md) · [API & CLI Reference](./API_AND_CLI_REFERENCE.md).
