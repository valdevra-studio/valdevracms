# @valdevra-cms/themes

CSS custom-property design token mappers, WCAG 2.1 contrast auditing, and headless theme registry utilities for **ValdevraCMS**.

## Installation

```bash
npm install @valdevra-cms/themes @valdevra-cms/shared @valdevra-cms/validation
```

## Usage

```ts
import { auditThemeTokens, themeTokensToCssVars } from '@valdevra-cms/themes';

const vars = themeTokensToCssVars(tokens);
const report = auditThemeTokens(tokens);
console.log(report.grade, report.score);
```

## Subpath Exports

- `@valdevra-cms/themes` — Theme registry and `--valdevra-*` token resolution utilities
- `@valdevra-cms/themes/audit` — WCAG 2.1 contrast and theme security auditor

## Repository

Part of [`valdevra-studio/valdevracms`](https://github.com/valdevra-studio/valdevracms).

## License

MIT
