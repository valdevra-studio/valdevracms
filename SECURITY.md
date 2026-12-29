# Security Policy

## Supported Versions

Security fixes are applied to the active `1.x` release line of **ValdevraCMS** on the default branch of [`valdevra-studio/valdevracms`](https://github.com/valdevra-studio/valdevracms).

## Security Architecture

- **Capability-Enforced Extension Boundary:** Extensions communicate exclusively through the frozen `@cmsvaldevra/sdk` API proxy and must declare granular permissions in their manifest.
- **Pre-Install Static & Sandbox Verification:** External packages (`.valdevra.json`) and folder extensions undergo strict Zod schema validation, boundary AST/source scanning, network-call blocking (`fetch`, `XMLHttpRequest`, `WebSocket`, `axios`), unsafe-sink blocking (`eval`, `new Function`, unsanitized `innerHTML`), and isolated dry-run verification prior to activation.
- **HTML/URL Sanitization:** Rich content, block attributes, and metadata pass through `sanitizeHtml()`, `sanitizeUrl()`, and `sanitizeMetaText()` before DOM injection.
- **Authentication, Session & RBAC Hardening:** Studio passcodes use salted `scrypt` hashes, browser session tokens stay strictly in memory (`Authorization: Bearer`), revoked/reset accounts invalidate tokens immediately via `tokenVersion` / `revokedUsers`, and protected project routes enforce authentication (`401`) before existence checks (`404`) and project-scoped role checks (`403`).
- **Server Security Middleware:** Express endpoints run behind Valdevra.js middleware (`requestId`, `securityHeaders` with `hidePoweredBy: true`, fail-closed same-origin CORS by default, `rateLimit`, strict schema validation, and redacted production error responses).
- **Local Supply-Chain & Origin Controls:** `npm run origins:check` blocks remote CDN/font/script/style origins and `workspace:` leaks; `npm run sbom:check` verifies the deterministic CycloneDX 1.5 SBOM (`dist/sbom.cdx.json`); and `npm run provenance:check` validates local in-toto v1 provenance (`dist/release-provenance.json`).
- **Known Local Boundaries:** Local provenance records `signingStatus: "unsigned-local"` (`sigstoreVerified: false`) and OS-level per-project container/cgroup sandboxing is not active in standalone single-process mode.

## Reporting a Vulnerability

Please report suspected security vulnerabilities privately rather than opening a public issue on [`valdevra-studio/valdevracms`](https://github.com/valdevra-studio/valdevracms):

- **Contact:** `vyeron.com@gmail.com`
- **Include:** Affected version/commit, reproduction steps, potential impact, and any suggested mitigation.

We aim to acknowledge reports within 48 hours and coordinate a verified fix and release advisory promptly.
