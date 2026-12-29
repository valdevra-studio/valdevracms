## Summary
Describe the changes made and why.

## Checklist
- [ ] `npm run release:gate` passes cleanly (DAG, alignment, readiness, changelogs, origins, SBOM, provenance, release tests)
- [ ] `npm run typecheck` passes cleanly
- [ ] `npm run lint` passes with zero errors
- [ ] `npm test` and Node test suites pass
- [ ] `npm run valdevra -- doctor` and `audit` pass
- [ ] `npm run build` succeeds without warnings
- [ ] Extensions strictly import only from `@cmsvaldevra/sdk`, `react`, `zod`, and `lucide-react` (zero `workspace:*` leaks or remote CDN/font URLs)
- [ ] UI changes checked in both light and dark modes (desktop & mobile, zero console errors or overflow)
- [ ] Relevant documentation updated under `docs/` or `README.md`
