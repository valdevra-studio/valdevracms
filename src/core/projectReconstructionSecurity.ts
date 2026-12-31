/**
 * Project-Independent Static Security Inspection Engine.
 *
 * Inspects an `InternalProjectIR` JSON representation strictly statically —
 * NEVER executes, evaluates, loads, or installs any discovered code.
 *
 * Honest security posture:
 * Static analysis cannot guarantee that a project is malware-free. It detects
 * known suspicious patterns, enforces structural safety boundaries, and
 * classifies every file for explicit user review and approval prior to
 * reconstruction.
 */
import { normalizeSafeRelativePath } from './projectSourceValidation.ts';
import {
  base64ToBytes,
  type IRFileRecord,
  type InternalProjectIR,
} from './projectReconstructionEngine.ts';

export const SECURITY_DISCLAIMER =
  'Static analysis reduces risk by detecting known dangerous patterns, but cannot guarantee a project is malware-free. Inspect flagged files and dependencies carefully before approval.' as const;

export type SecurityClassification =
  | 'approved'
  | 'approved_with_warnings'
  | 'suspicious'
  | 'blocked'
  | 'unsupported'
  | 'requires_manual_review';

export type SecuritySeverity = 'info' | 'low' | 'medium' | 'high' | 'critical';

export type SecurityCategory =
  | 'path-traversal'
  | 'symlink-escape'
  | 'executable-code'
  | 'obfuscation'
  | 'malicious-script'
  | 'network-exfiltration'
  | 'credential-theft'
  | 'suspicious-dependency'
  | 'dependency-confusion'
  | 'lifecycle-script'
  | 'dangerous-build-script'
  | 'unexpected-executable'
  | 'embedded-payload'
  | 'unexpected-binary'
  | 'dangerous-config'
  | 'external-resource'
  | 'unsafe-reference'
  | 'prototype-pollution'
  | 'dom-xss-sink'
  | 'unsupported-format';

export interface SecurityFinding {
  id: string;
  ruleId: string;
  category: SecurityCategory;
  severity: SecuritySeverity;
  path: string;
  line?: number;
  message: string;
  snippet?: string;
}

export interface DependencySecurityFinding {
  packageName: string;
  versionSpec: string;
  scope: 'dependencies' | 'devDependencies' | 'peerDependencies' | 'optionalDependencies';
  manifestPath: string;
  severity: SecuritySeverity;
  category: 'suspicious-dependency' | 'dependency-confusion';
  message: string;
}

export interface FileSecurityReport {
  path: string;
  classification: SecurityClassification;
  fileType: 'text' | 'binary';
  encoding: 'utf8' | 'base64';
  role: IRFileRecord['role'];
  sizeBytes: number;
  sha256: string;
  findings: SecurityFinding[];
  requiresExplicitApproval: boolean;
  canReconstruct: boolean;
}

export interface SecurityInspectionReport {
  inspectedAt: string;
  sourceName: string;
  staticAnalysisOnly: true;
  neverExecutedCode: true;
  disclaimer: string;
  summary: {
    totalFiles: number;
    approved: number;
    approvedWithWarnings: number;
    suspicious: number;
    blocked: number;
    unsupported: number;
    requiresManualReview: number;
    totalFindings: number;
    criticalFindings: number;
    highFindings: number;
    mediumFindings: number;
    lowFindings: number;
    dependencyFindings: number;
  };
  files: FileSecurityReport[];
  findings: SecurityFinding[];
  dependencyFindings: DependencySecurityFinding[];
  lifecycleScripts: Array<{ manifestPath: string; scriptName: string; command: string }>;
}

const EXECUTABLE_EXTENSIONS = new Set([
  '.exe', '.dll', '.so', '.dylib', '.msi', '.app', '.dmg', '.deb', '.rpm',
  '.com', '.scr', '.vbs', '.vbe', '.wsf', '.hta', '.jar', '.bin', '.elf',
]);

const SHELL_SCRIPT_EXTENSIONS = new Set(['.sh', '.bash', '.zsh', '.bat', '.cmd', '.ps1']);

const UNSUPPORTED_EXTENSIONS = new Set([
  '.sqlite', '.sqlite3', '.db', '.mdb', '.pyc', '.class', '.o', '.a',
]);

const POPULAR_PACKAGES = [
  'react', 'react-dom', 'next', 'vite', 'vue', 'angular', 'svelte', 'express',
  'fastify', 'koa', 'lodash', 'axios', 'typescript', 'webpack', 'esbuild',
  'tailwindcss', 'postcss', 'eslint', 'prettier', 'vitest', 'jest', 'zod',
  'prisma', 'drizzle-orm', 'mongoose', 'dotenv', 'chalk', 'commander', 'fs-extra',
];

const TEXT_RULES: Array<{
  ruleId: string;
  category: SecurityCategory;
  severity: SecuritySeverity;
  pattern: RegExp;
  message: string;
  fileFilter?: (file: IRFileRecord) => boolean;
}> = [
  {
    ruleId: 'EXEC_EVAL',
    category: 'executable-code',
    severity: 'high',
    pattern: /\beval\s*\(/,
    message: 'Dynamic code execution via eval() detected.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'EXEC_NEW_FUNCTION',
    category: 'executable-code',
    severity: 'high',
    pattern: /\bnew\s+Function\s*\(/,
    message: 'Dynamic code generation via new Function() detected.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'EXEC_CHILD_PROCESS',
    category: 'executable-code',
    severity: 'high',
    pattern: /(?:from\s+['"](?:node:)?child_process['"]|require\s*\(\s*['"](?:node:)?child_process['"]\s*\))/,
    message: 'Direct OS process spawning via child_process imported.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'EXEC_VM_MODULE',
    category: 'executable-code',
    severity: 'high',
    pattern: /(?:from\s+['"](?:node:)?vm['"]|require\s*\(\s*['"](?:node:)?vm['"]\s*\))/,
    message: 'Node.js vm dynamic code execution module imported.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'EXEC_PROCESS_BINDING',
    category: 'executable-code',
    severity: 'critical',
    pattern: /\bprocess\.binding\s*\(|\bprocess\.dlopen\s*\(/,
    message: 'Low-level native runtime binding/dlopen call detected.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'SCRIPT_PIPE_TO_SHELL',
    category: 'malicious-script',
    severity: 'critical',
    pattern: /\b(?:curl|wget)\b[^|\n]{1,180}\|\s*(?:sudo\s+)?(?:sh|bash|zsh)\b/i,
    message: 'Remote download piped directly into a shell interpreter detected.',
  },
  {
    ruleId: 'SCRIPT_POWERSHELL_ENC',
    category: 'malicious-script',
    severity: 'critical',
    pattern: /\bpowershell(?:\.exe)?\b[^\n]{0,120}(?:-enc|-encodedcommand)\b/i,
    message: 'Encoded PowerShell command execution pattern detected.',
  },
  {
    ruleId: 'SCRIPT_DESTRUCTIVE_RM',
    category: 'dangerous-build-script',
    severity: 'critical',
    pattern: /\brm\s+-[a-z]*r[a-z]*f[a-z]*\s+(?:\/|~|\$HOME|\*)/i,
    message: 'Destructive recursive filesystem deletion command detected.',
  },
  {
    ruleId: 'OBF_FROM_CHAR_CODE',
    category: 'obfuscation',
    severity: 'high',
    pattern: /String\.fromCharCode\s*\((?:\s*\d+\s*,){6,}/,
    message: 'Long String.fromCharCode() obfuscated payload sequence detected.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'OBF_HEX_ESCAPES',
    category: 'obfuscation',
    severity: 'high',
    pattern: /(?:\\x[0-9a-fA-F]{2}){12,}/,
    message: 'Long hexadecimal escape sequence suggestive of obfuscated code.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'OBF_ATOB_EVAL',
    category: 'obfuscation',
    severity: 'critical',
    pattern: /\beval\s*\(\s*(?:atob|Buffer\.from)\s*\(/,
    message: 'Decoded Base64 payload passed directly to eval() detected.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'CRED_SSH_AWS_NPMRC',
    category: 'credential-theft',
    severity: 'critical',
    pattern: /(?:~\/\.ssh|\.ssh\/id_rsa|\.ssh\/id_ed25519|~\/\.aws\/credentials|~\/\.npmrc|Login Data|Cookies\.sqlite|keychain)/i,
    message: 'Reference to sensitive host credential or SSH/cloud key path detected.',
  },
  {
    ruleId: 'EXFIL_WEBHOOK',
    category: 'network-exfiltration',
    severity: 'critical',
    pattern: /https?:\/\/(?:discord(?:app)?\.com\/api\/webhooks|api\.telegram\.org\/bot|webhook\.site|requestbin|pipedream\.net)/i,
    message: 'Known external webhook/data-exfiltration endpoint detected.',
  },
  {
    ruleId: 'NET_RAW_IP',
    category: 'network-exfiltration',
    severity: 'medium',
    pattern: /\b(?:https?:\/\/)(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?(?:\/|\b)/,
    message: 'Hardcoded raw IP URL detected.',
  },
  {
    ruleId: 'NET_METADATA_SSRF',
    category: 'dangerous-config',
    severity: 'critical',
    pattern: /169\.254\.169\.254|metadata\.google\.internal/,
    message: 'Cloud instance metadata endpoint reference detected.',
  },
  {
    ruleId: 'NET_SEND_BEACON',
    category: 'network-exfiltration',
    severity: 'medium',
    pattern: /navigator\.sendBeacon\s*\(\s*['"]https?:\/\//i,
    message: 'External navigator.sendBeacon() telemetry/exfiltration call detected.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'PAYLOAD_EMBEDDED_PE_ELF',
    category: 'embedded-payload',
    severity: 'critical',
    pattern: /(?:TVqQAAMAAAAEAAAA|f0VMRgIBAQAAAAAAAA)/,
    message: 'Embedded Base64 Windows PE or Linux ELF binary header detected in text file.',
  },
  {
    ruleId: 'CFG_DISABLE_TLS',
    category: 'dangerous-config',
    severity: 'high',
    pattern: /NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0|rejectUnauthorized\s*:\s*false/,
    message: 'TLS certificate verification disabled in code or configuration.',
  },
  {
    ruleId: 'EXT_HTTP_SCRIPT',
    category: 'external-resource',
    severity: 'high',
    pattern: /<script[^>]+src=["']http:\/\//i,
    message: 'Insecure non-HTTPS external <script> resource reference detected.',
  },
  {
    ruleId: 'EXT_HTTPS_SCRIPT',
    category: 'external-resource',
    severity: 'medium',
    pattern: /<script[^>]+src=["']https:\/\//i,
    message: 'External remote <script> reference should be manually reviewed.',
  },
  {
    ruleId: 'EXT_JAVASCRIPT_URL',
    category: 'dom-xss-sink',
    severity: 'high',
    pattern: /(?:href|src|action)\s*=\s*["']javascript:/i,
    message: 'Inline javascript: URL scheme detected.',
  },
  {
    ruleId: 'DOM_DANGEROUS_HTML',
    category: 'dom-xss-sink',
    severity: 'medium',
    pattern: /\bdangerouslySetInnerHTML\b|\.innerHTML\s*=|\bdocument\.write\s*\(/,
    message: 'Direct HTML injection sink detected; verify strict sanitization.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'PROTO_POLLUTION_KEY',
    category: 'prototype-pollution',
    severity: 'medium',
    pattern: /\[['"](?:__proto__|constructor|prototype)['"]\]/,
    message: 'Dynamic bracket access to prototype-chain property detected.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'VALDEVRA_CORE_IMPORT',
    category: 'unsafe-reference',
    severity: 'high',
    pattern: /(?:from|require\s*\()\s*['"][^'"]*src\/core\//,
    message: 'Direct import into Valdevra Studio internal src/core/ detected.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'VALDEVRA_CATALOG_IMPORT',
    category: 'unsafe-reference',
    severity: 'high',
    pattern: /(?:from|require\s*\()\s*['"][^'"]*(?:src\/catalog\/|src\/server\/|studio-catalog|project-catalog)/,
    message: 'Direct reference to Valdevra Studio server or protected catalog internals detected.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'EXEC_PHP_SYSTEM',
    category: 'executable-code',
    severity: 'high',
    pattern: /\b(?:system|shell_exec|passthru|exec|proc_open|popen|eval)\s*\(/,
    message: 'Potentially dangerous PHP OS command or dynamic code execution call detected.',
    fileFilter: isPhpFile,
  },
  {
    ruleId: 'EXEC_PYTHON_SYSTEM',
    category: 'executable-code',
    severity: 'high',
    pattern: /\b(?:os\.system|os\.popen|subprocess\.(?:Popen|run|call|check_output)|pickle\.loads?|eval|exec)\s*\(/,
    message: 'Potentially dangerous Python command execution, deserialization, or eval call detected.',
    fileFilter: isPythonFile,
  },
  {
    ruleId: 'SW_UNEXPECTED_REGISTER',
    category: 'dangerous-config',
    severity: 'medium',
    pattern: /\bnavigator\.serviceWorker\.register\s*\(/,
    message: 'Service worker registration detected; verify scope and origin before approval.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'REDIRECT_META_REFRESH',
    category: 'external-resource',
    severity: 'medium',
    pattern: /<meta[^>]+http-equiv\s*=\s*["']refresh["'][^>]*url\s*=\s*https?:\/\//i,
    message: 'HTML meta refresh redirect to an external URL detected.',
    fileFilter: isHtmlFile,
  },
  {
    ruleId: 'REDIRECT_JS_EXTERNAL',
    category: 'external-resource',
    severity: 'medium',
    pattern: /\blocation\.(?:href\s*=|replace\s*\(|assign\s*\()\s*['"]https?:\/\//i,
    message: 'Hardcoded JavaScript redirect to an external URL detected.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'PERM_BROWSER_ABUSE',
    category: 'dangerous-config',
    severity: 'medium',
    pattern: /\b(?:Notification\.requestPermission|navigator\.mediaDevices\.getUserMedia|navigator\.clipboard\.writeText)\s*\(/,
    message: 'Sensitive browser permission API usage detected; verify user intent.',
    fileFilter: isCodeFile,
  },
  {
    ruleId: 'SVG_INLINE_SCRIPT',
    category: 'dom-xss-sink',
    severity: 'high',
    pattern: /<script\b|\bon(?:load|error|click|mouseover|focus)\s*=/i,
    message: 'Embedded script or inline event handler detected inside SVG asset.',
    fileFilter: isSvgFile,
  },
  {
    ruleId: 'SECRET_PRIVATE_KEY_HEADER',
    category: 'credential-theft',
    severity: 'critical',
    pattern: /-----BEGIN\s+(?:(?:RSA|EC|DSA|OPENSSH|ENCRYPTED)\s+)?PRIVATE\s+KEY-----/,
    message: 'Embedded private cryptographic key material detected in file content.',
  },
  {
    ruleId: 'SECRET_PROVIDER_TOKEN',
    category: 'credential-theft',
    severity: 'high',
    pattern: /\b(?:AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,}|sk_live_[A-Za-z0-9]{16,}|xox[baprs]-[A-Za-z0-9-]{16,})\b/,
    message: 'Potential hardcoded cloud/API secret token detected; verify and strip before reconstruction.',
  },
];

function isCodeFile(file: IRFileRecord): boolean {
  return ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.astro', '.html', '.htm'].includes(file.extension);
}

function isPhpFile(file: IRFileRecord): boolean {
  return file.extension === '.php';
}

function isPythonFile(file: IRFileRecord): boolean {
  return file.extension === '.py';
}

function isHtmlFile(file: IRFileRecord): boolean {
  return file.extension === '.html' || file.extension === '.htm';
}

function isSvgFile(file: IRFileRecord): boolean {
  return file.extension === '.svg';
}

function findLineNumber(text: string, matchIndex: number): number {
  let line = 1;
  for (let i = 0; i < matchIndex && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function snippetAround(text: string, lineNum: number): string {
  const lines = text.split(/\r?\n/);
  const target = lines[lineNum - 1] ?? '';
  return target.trim().slice(0, 140);
}

function detectBinaryMagic(bytes: Uint8Array): string | null {
  if (bytes.length < 4) return null;
  // ELF
  if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) return 'Linux ELF executable';
  // PE / MZ
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) return 'Windows PE/MZ executable';
  // Mach-O 32/64/fat
  if (
    (bytes[0] === 0xfe && bytes[1] === 0xed && bytes[2] === 0xfa && (bytes[3] === 0xce || bytes[3] === 0xcf)) ||
    (bytes[3] === 0xfe && bytes[2] === 0xed && bytes[1] === 0xfa && (bytes[0] === 0xce || bytes[0] === 0xcf))
  ) {
    return 'macOS Mach-O executable';
  }
  // Java class / Mach-O fat
  if (bytes[0] === 0xca && bytes[1] === 0xfe && bytes[2] === 0xba && bytes[3] === 0xbe) {
    return 'Java bytecode / Mach-O fat binary';
  }
  // Shebang in binary file
  if (bytes[0] === 0x23 && bytes[1] === 0x21) return 'Executable shebang script';
  return null;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      dp[j] = Math.min(
        dp[j] + 1,
        dp[j - 1] + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      prev = temp;
    }
  }
  return dp[b.length];
}

function inspectObfuscationHeuristics(file: IRFileRecord, makeFinding: (f: Omit<SecurityFinding, 'id' | 'path'>) => void): void {
  if (!isCodeFile(file) || file.fileType !== 'text') return;
  // Minified vendor bundles (.min.js) should be flagged for manual review rather than falsely marked malicious
  const isMinified = /\.min\.[cm]?js$/i.test(file.name);
  const lines = file.content.split(/\r?\n/);

  const hexVarMatches = file.content.match(/\b_0x[0-9a-f]{4,}\b/gi) ?? [];
  if (hexVarMatches.length >= 12) {
    makeFinding({
      ruleId: 'OBF_HEX_IDENTIFIERS',
      category: 'obfuscation',
      severity: 'high',
      message: `Detected ${hexVarMatches.length} obfuscator-style _0x identifiers.`,
    });
  }

  let maxLineLen = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].length > maxLineLen) maxLineLen = lines[i].length;
    if (lines[i].length > 5000 && !isMinified) {
      makeFinding({
        ruleId: 'OBF_LONG_LINE',
        category: 'obfuscation',
        severity: 'medium',
        line: i + 1,
        message: `Unusually long single line (${lines[i].length} chars) may hide obfuscated code.`,
      });
      break;
    }
  }

  if (isMinified && maxLineLen > 2000) {
    makeFinding({
      ruleId: 'OBF_MINIFIED_BUNDLE',
      category: 'obfuscation',
      severity: 'low',
      message: 'Minified JavaScript bundle requires manual review to verify origin.',
    });
  }
}

function inspectDependencySpecs(ir: InternalProjectIR): DependencySecurityFinding[] {
  const findings: DependencySecurityFinding[] = [];
  for (const manifest of ir.packageManifests) {
    const groups: Array<{
      scope: DependencySecurityFinding['scope'];
      record: Record<string, string>;
    }> = [
      { scope: 'dependencies', record: manifest.dependencies },
      { scope: 'devDependencies', record: manifest.devDependencies },
      { scope: 'peerDependencies', record: manifest.peerDependencies },
      { scope: 'optionalDependencies', record: manifest.optionalDependencies },
    ];

    for (const group of groups) {
      for (const [pkg, spec] of Object.entries(group.record)) {
        const s = spec.trim();
        if (/^(?:file:|link:)/i.test(s) && s.includes('..')) {
          findings.push({
            packageName: pkg,
            versionSpec: s,
            scope: group.scope,
            manifestPath: manifest.path,
            severity: 'high',
            category: 'suspicious-dependency',
            message: `Local dependency "${pkg}" escapes the project root (${s}).`,
          });
        } else if (/^http:\/\//i.test(s)) {
          findings.push({
            packageName: pkg,
            versionSpec: s,
            scope: group.scope,
            manifestPath: manifest.path,
            severity: 'high',
            category: 'suspicious-dependency',
            message: `Insecure HTTP tarball dependency "${pkg}" (${s}).`,
          });
        } else if (/^(?:git\+ssh:|git:|https?:\/\/)/i.test(s)) {
          findings.push({
            packageName: pkg,
            versionSpec: s,
            scope: group.scope,
            manifestPath: manifest.path,
            severity: 'medium',
            category: 'suspicious-dependency',
            message: `External Git/URL dependency "${pkg}" bypasses standard registry integrity checks.`,
          });
        } else if (s === '*' || s.toLowerCase() === 'latest' || s === 'x') {
          findings.push({
            packageName: pkg,
            versionSpec: s,
            scope: group.scope,
            manifestPath: manifest.path,
            severity: 'medium',
            category: 'dependency-confusion',
            message: `Unpinned version "${s}" on "${pkg}" increases dependency confusion risk.`,
          });
        }

        // Typosquatting heuristic for unscoped packages very close to popular packages
        if (!pkg.startsWith('@') && !POPULAR_PACKAGES.includes(pkg)) {
          for (const popular of POPULAR_PACKAGES) {
            if (pkg.length >= 4 && levenshtein(pkg, popular) === 1) {
              findings.push({
                packageName: pkg,
                versionSpec: s,
                scope: group.scope,
                manifestPath: manifest.path,
                severity: 'medium',
                category: 'dependency-confusion',
                message: `Package "${pkg}" closely resembles popular package "${popular}" — verify legitimacy.`,
              });
              break;
            }
          }
        }
      }
    }
  }
  return findings;
}

function classifyFromFindings(
  file: IRFileRecord,
  findings: SecurityFinding[]
): { classification: SecurityClassification; requiresExplicitApproval: boolean; canReconstruct: boolean } {
  const hasCritical = findings.some((f) => f.severity === 'critical');
  const hasHigh = findings.some((f) => f.severity === 'high');
  const hasMedium = findings.some((f) => f.severity === 'medium');
  const hasLow = findings.some((f) => f.severity === 'low');
  const hasTraversalOrSymlink = findings.some(
    (f) => f.category === 'path-traversal' || f.category === 'symlink-escape'
  );
  const hasUnsupported = findings.some((f) => f.category === 'unsupported-format');
  const hasExecutableBinary = findings.some((f) => f.category === 'unexpected-executable');

  if (hasTraversalOrSymlink || hasExecutableBinary || hasCritical) {
    return { classification: 'blocked', requiresExplicitApproval: false, canReconstruct: false };
  }
  if (hasUnsupported) {
    return { classification: 'unsupported', requiresExplicitApproval: false, canReconstruct: false };
  }
  if (hasHigh) {
    return { classification: 'suspicious', requiresExplicitApproval: true, canReconstruct: true };
  }
  if (hasMedium) {
    return { classification: 'requires_manual_review', requiresExplicitApproval: true, canReconstruct: true };
  }
  if (hasLow) {
    return { classification: 'approved_with_warnings', requiresExplicitApproval: false, canReconstruct: true };
  }
  // Shell scripts always deserve at least manual review even without bad regex matches
  if (SHELL_SCRIPT_EXTENSIONS.has(file.extension)) {
    return { classification: 'requires_manual_review', requiresExplicitApproval: true, canReconstruct: true };
  }
  return { classification: 'approved', requiresExplicitApproval: false, canReconstruct: true };
}

/**
 * Execute full static security inspection over an `InternalProjectIR`.
 * Never executes any discovered code.
 */
export function inspectInternalProjectIR(ir: InternalProjectIR): SecurityInspectionReport {
  const allFindings: SecurityFinding[] = [];
  const fileReports: FileSecurityReport[] = [];
  const lifecycleScripts: Array<{ manifestPath: string; scriptName: string; command: string }> = [];
  let seq = 1;

  const dependencyFindings = inspectDependencySpecs(ir);

  for (const manifest of ir.packageManifests) {
    for (const scriptName of manifest.lifecycleScripts) {
      lifecycleScripts.push({
        manifestPath: manifest.path,
        scriptName,
        command: manifest.scripts[scriptName] ?? '',
      });
    }
  }

  for (const file of ir.files) {
    const fileFindings: SecurityFinding[] = [];
    const add = (f: Omit<SecurityFinding, 'id' | 'path'>) => {
      const finding: SecurityFinding = { id: `sec-${seq++}`, path: file.path, ...f };
      fileFindings.push(finding);
      allFindings.push(finding);
    };

    // 1. Path traversal / unsafe path
    const pathCheck = normalizeSafeRelativePath(file.path);
    if (!pathCheck.ok) {
      add({
        ruleId: 'PATH_TRAVERSAL',
        category: 'path-traversal',
        severity: 'critical',
        message: pathCheck.error,
      });
    }

    // 2. Symlink escape
    if (file.isSymlink) {
      add({
        ruleId: 'SYMLINK_ESCAPE',
        category: 'symlink-escape',
        severity: 'critical',
        message: 'Symbolic links are blocked to prevent directory escape attacks.',
      });
    }

    // 3. Unexpected executable / unsupported extensions
    if (EXECUTABLE_EXTENSIONS.has(file.extension)) {
      add({
        ruleId: 'UNEXPECTED_EXECUTABLE',
        category: 'unexpected-executable',
        severity: 'critical',
        message: `Executable or native binary extension "${file.extension}" is blocked by default.`,
      });
    } else if (UNSUPPORTED_EXTENSIONS.has(file.extension)) {
      add({
        ruleId: 'UNSUPPORTED_FORMAT',
        category: 'unsupported-format',
        severity: 'info',
        message: `Binary database/bytecode format "${file.extension}" is unsupported for automatic source reconstruction.`,
      });
    } else if (SHELL_SCRIPT_EXTENSIONS.has(file.extension)) {
      add({
        ruleId: 'SHELL_SCRIPT_REVIEW',
        category: 'dangerous-build-script',
        severity: 'medium',
        message: `Shell/command script "${file.name}" requires manual review before reconstruction.`,
      });
    }

    // 3b. Sensitive credential / private key / dotenv filenames (allow .example/.sample/.template)
    const lowerName = file.name.toLowerCase();
    const isEnvTemplate =
      lowerName.endsWith('.example') ||
      lowerName.endsWith('.sample') ||
      lowerName.endsWith('.template');
    if (
      !isEnvTemplate &&
      (lowerName === '.env' ||
        /^\.env\.(?:local|prod|production|dev|development|staging|secret)$/i.test(lowerName) ||
        lowerName === 'id_rsa' ||
        lowerName === 'id_ed25519' ||
        file.extension === '.pem' ||
        file.extension === '.key')
    ) {
      add({
        ruleId: 'DOTENV_SENSITIVE_FILE',
        category: 'credential-theft',
        severity: 'high',
        message: `Sensitive environment or key file "${file.name}" requires explicit manual review before reconstruction.`,
      });
    }

    // 4. Binary payload magic-byte inspection
    if (file.fileType === 'binary') {
      try {
        const bytes = base64ToBytes(file.content);
        const magic = detectBinaryMagic(bytes);
        if (magic) {
          add({
            ruleId: 'BINARY_EXECUTABLE_MAGIC',
            category: 'unexpected-executable',
            severity: 'critical',
            message: `Binary header matches ${magic} — blocked regardless of filename extension.`,
          });
        }
        if (file.sizeBytes > 5 * 1024 * 1024) {
          add({
            ruleId: 'BINARY_LARGE_ASSET',
            category: 'unexpected-binary',
            severity: 'low',
            message: `Large binary asset (${Math.round(file.sizeBytes / 1024)} KB) — verify necessity.`,
          });
        }
      } catch {
        add({
          ruleId: 'BINARY_DECODE_FAILED',
          category: 'unexpected-binary',
          severity: 'high',
          message: 'Failed to decode Base64 binary payload for integrity inspection.',
        });
      }
    }

    // 5. Text content rules
    if (file.fileType === 'text') {
      for (const rule of TEXT_RULES) {
        if (rule.fileFilter && !rule.fileFilter(file)) continue;
        const m = rule.pattern.exec(file.content);
        if (m) {
          const line = findLineNumber(file.content, m.index);
          add({
            ruleId: rule.ruleId,
            category: rule.category,
            severity: rule.severity,
            line,
            message: rule.message,
            snippet: snippetAround(file.content, line),
          });
        }
      }

      // 6. Combined credential + network exfiltration check
      if (/\bprocess\.env\b/.test(file.content) && /\b(?:fetch|axios|http\.request|https\.request|sendBeacon)\s*\(/.test(file.content)) {
        add({
          ruleId: 'CRED_ENV_WITH_NETWORK',
          category: 'credential-theft',
          severity: 'medium',
          message: 'File reads process.env and performs outbound network calls — review to ensure secrets are not transmitted.',
        });
      }

      // 7. Obfuscation heuristics
      inspectObfuscationHeuristics(file, add);

      // 8. Package manifest lifecycle scripts & suspicious commands
      if (file.role === 'manifest') {
        const manifest = ir.packageManifests.find((m) => m.path === file.path);
        if (manifest) {
          for (const ls of manifest.lifecycleScripts) {
            add({
              ruleId: 'PKG_LIFECYCLE_SCRIPT',
              category: 'lifecycle-script',
              severity: 'high',
              message: `Package manifest defines lifecycle script "${ls}" ("${manifest.scripts[ls]}"). Scripts are NEVER executed automatically.`,
            });
          }
          for (const df of dependencyFindings.filter((d) => d.manifestPath === file.path)) {
            add({
              ruleId: df.category === 'dependency-confusion' ? 'DEP_CONFUSION' : 'DEP_SUSPICIOUS',
              category: df.category,
              severity: df.severity,
              message: df.message,
            });
          }
        }
      }

      // 9. Relative import escaping project root
      for (const imp of file.imports) {
        if (imp.startsWith('..')) {
          const depth = file.directory ? file.directory.split('/').filter(Boolean).length : 0;
          const upMatches = imp.match(/^\.\.(?:\/\.\.)*/);
          const ups = upMatches ? upMatches[0].split('/').length : 0;
          if (ups > depth) {
            add({
              ruleId: 'REF_ESCAPE_ROOT',
              category: 'unsafe-reference',
              severity: 'high',
              message: `Import "${imp}" escapes the reconstructed project root boundary.`,
            });
          }
        }
      }
    }

    const { classification, requiresExplicitApproval, canReconstruct } = classifyFromFindings(file, fileFindings);
    fileReports.push({
      path: file.path,
      classification,
      fileType: file.fileType,
      encoding: file.encoding,
      role: file.role,
      sizeBytes: file.sizeBytes,
      sha256: file.sha256,
      findings: fileFindings,
      requiresExplicitApproval,
      canReconstruct,
    });
  }

  return {
    inspectedAt: new Date().toISOString(),
    sourceName: ir.sourceName,
    staticAnalysisOnly: true,
    neverExecutedCode: true,
    disclaimer: SECURITY_DISCLAIMER,
    summary: {
      totalFiles: fileReports.length,
      approved: fileReports.filter((f) => f.classification === 'approved').length,
      approvedWithWarnings: fileReports.filter((f) => f.classification === 'approved_with_warnings').length,
      suspicious: fileReports.filter((f) => f.classification === 'suspicious').length,
      blocked: fileReports.filter((f) => f.classification === 'blocked').length,
      unsupported: fileReports.filter((f) => f.classification === 'unsupported').length,
      requiresManualReview: fileReports.filter((f) => f.classification === 'requires_manual_review').length,
      totalFindings: allFindings.length,
      criticalFindings: allFindings.filter((f) => f.severity === 'critical').length,
      highFindings: allFindings.filter((f) => f.severity === 'high').length,
      mediumFindings: allFindings.filter((f) => f.severity === 'medium').length,
      lowFindings: allFindings.filter((f) => f.severity === 'low').length,
      dependencyFindings: dependencyFindings.length,
    },
    files: fileReports,
    findings: allFindings,
    dependencyFindings,
    lifecycleScripts,
  };
}
