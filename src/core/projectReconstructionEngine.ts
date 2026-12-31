/**
 * Project-Independent Read-Only Source Reader & Internal JSON IR Converter.
 *
 * ARCHITECTURAL INVARIANTS:
 * - Zero dependencies on Valdevra Studio global state or remote services.
 * - Runs completely locally inside the owning project (browser or Node runtime).
 * - Strictly READ-ONLY against the source application directory.
 * - Converts EVERY discovered file (text verbatim + line endings/encoding,
 *   binary as lossless Base64 + SHA-256 + metadata) into the mandatory
 *   intermediate `InternalProjectIR` JSON format before inspection or writing.
 */
import {
  hasUnsafeObjectKey,
  normalizeSafeRelativePath,
  safeParseJsonObject,
} from './projectSourceValidation.ts';

export const RECONSTRUCTION_IR_SCHEMA = 'valdevra.project.reconstruction-ir/v1' as const;

export type SourceLineEnding = 'lf' | 'crlf' | 'cr' | 'mixed' | 'none';
export type SourceFileEncoding = 'utf8' | 'base64';
export type SourceBom = 'none' | 'utf8' | 'utf16le' | 'utf16be';

export type SourceFileRole =
  | 'manifest'
  | 'lockfile'
  | 'entry-point'
  | 'build-config'
  | 'test-config'
  | 'config'
  | 'plugin'
  | 'theme'
  | 'component'
  | 'module'
  | 'page'
  | 'service'
  | 'hook'
  | 'template'
  | 'style'
  | 'static-asset'
  | 'binary-asset'
  | 'test'
  | 'documentation'
  | 'script'
  | 'source'
  | 'hidden'
  | 'unknown';

export interface DiscoveredFileInput {
  /** Relative POSIX-style path inside the original project root. */
  path: string;
  /** Raw bytes of the file. */
  bytes: Uint8Array;
  /** MIME type reported by browser/OS if available. */
  mimeType?: string;
  /** Last modified timestamp (epoch ms) if available. */
  lastModifiedMs?: number;
  /** POSIX file permission mode string (e.g., "0644") when supported. */
  permissions?: string;
  /** True if the reader detected a symbolic link entry (never followed!). */
  isSymlink?: boolean;
}

export interface IRFileRecord {
  path: string;
  directory: string;
  name: string;
  extension: string;
  isHidden: boolean;
  isSymlink: boolean;
  role: SourceFileRole;
  fileType: 'text' | 'binary';
  mimeType: string;
  encoding: SourceFileEncoding;
  lineEnding: SourceLineEnding;
  bom?: SourceBom;
  sizeBytes: number;
  sha256: string;
  lastModified?: string;
  permissions?: string;
  /** Complete verbatim content for text files, or lossless Base64 for binary files. */
  content: string;
  /** Extracted module relationships for source files. */
  imports: string[];
  exports: string[];
}

export interface IRPackageManifest {
  path: string;
  name?: string;
  version?: string;
  private?: boolean;
  type?: string;
  main?: string;
  module?: string;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  peerDependencies: Record<string, string>;
  optionalDependencies: Record<string, string>;
  scripts: Record<string, string>;
  lifecycleScripts: string[];
}

export interface IRRelationship {
  from: string;
  specifier: string;
  resolvedPath?: string;
  kind: 'import' | 'export' | 'require' | 'dynamic-import' | 'asset-ref' | 'stylesheet' | 'script-tag';
  external: boolean;
}

export interface InternalProjectIR {
  schema: typeof RECONSTRUCTION_IR_SCHEMA;
  generatedAt: string;
  sourceName: string;
  readerMode: 'read-only';
  totals: {
    fileCount: number;
    directoryCount: number;
    textFileCount: number;
    binaryFileCount: number;
    hiddenFileCount: number;
    symlinkCount: number;
    totalBytes: number;
    manifestCount: number;
    relationshipCount: number;
  };
  directories: string[];
  files: IRFileRecord[];
  packageManifests: IRPackageManifest[];
  dependencies: {
    runtime: Record<string, string>;
    dev: Record<string, string>;
    peer: Record<string, string>;
    optional: Record<string, string>;
  };
  relationships: IRRelationship[];
  inventory: {
    entryPoints: string[];
    buildConfigs: string[];
    testConfigs: string[];
    configFiles: string[];
    plugins: string[];
    themes: string[];
    components: string[];
    modules: string[];
    templates: string[];
    pages: string[];
    services: string[];
    hooks: string[];
    styles: string[];
    staticAssets: string[];
    binaryAssets: string[];
    tests: string[];
    documentation: string[];
    scripts: string[];
    hiddenFiles: string[];
  };
  skippedReadErrors: Array<{ path: string; reason: string }>;
}

export interface IRValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

const LIFECYCLE_SCRIPT_NAMES = new Set([
  'preinstall',
  'install',
  'postinstall',
  'preuninstall',
  'uninstall',
  'postuninstall',
  'prepare',
  'prepack',
  'postpack',
  'prepublish',
  'prepublishOnly',
]);

const KNOWN_TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs',
  '.json', '.jsonc', '.json5', '.html', '.htm', '.xml', '.svg',
  '.css', '.scss', '.sass', '.less', '.pcss', '.styl',
  '.md', '.mdx', '.txt', '.csv', '.tsv', '.yaml', '.yml', '.toml', '.ini', '.conf', '.cfg',
  '.env', '.gitignore', '.gitattributes', '.editorconfig', '.npmrc', '.nvmrc', '.prettierrc',
  '.eslintrc', '.browserslistrc', '.dockerignore', '.sh', '.bash', '.zsh', '.fish', '.bat',
  '.cmd', '.ps1', '.sql', '.graphql', '.gql', '.prisma', '.proto', '.vue', '.svelte', '.astro',
  '.py', '.rb', '.go', '.rs', '.java', '.kt', '.swift', '.php', '.c', '.cc', '.cpp', '.h',
  '.hpp', '.cs', '.lock', '.log', '.map',
]);

const KNOWN_BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.bmp', '.ico', '.tif', '.tiff',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.mp3', '.wav', '.ogg', '.flac', '.m4a', '.mp4', '.webm', '.mov', '.avi',
  '.pdf', '.zip', '.gz', '.tgz', '.tar', '.bz2', '.7z', '.rar',
  '.wasm', '.exe', '.dll', '.so', '.dylib', '.bin', '.msi', '.dmg', '.app',
  '.db', '.sqlite', '.sqlite3', '.class', '.pyc', '.o', '.a',
]);

const MIME_BY_EXT: Record<string, string> = {
  '.ts': 'text/typescript',
  '.tsx': 'text/tsx',
  '.js': 'text/javascript',
  '.jsx': 'text/jsx',
  '.mjs': 'text/javascript',
  '.cjs': 'text/javascript',
  '.json': 'application/json',
  '.html': 'text/html',
  '.htm': 'text/html',
  '.css': 'text/css',
  '.scss': 'text/x-scss',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown',
  '.mdx': 'text/mdx',
  '.txt': 'text/plain',
  '.yaml': 'application/yaml',
  '.yml': 'application/yaml',
  '.toml': 'application/toml',
  '.xml': 'application/xml',
  '.sql': 'application/sql',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.pdf': 'application/pdf',
  '.wasm': 'application/wasm',
  '.zip': 'application/zip',
  '.gz': 'application/gzip',
  '.tgz': 'application/gzip',
};

const SKIPPED_READ_DIRECTORIES = new Set(['node_modules', '.git', '.valdevra-data']);

// --- Isomorphic Base64 & UTF-8 helpers ---

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function utf8ToBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  // ignoreBOM: true preserves leading UTF-8 BOM bytes (0xEF 0xBB 0xBF) so SHA-256 and BOM round-trip faithfully.
  return new TextDecoder('utf-8', { fatal: false, ignoreBOM: true }).decode(bytes);
}

export function detectBom(bytes: Uint8Array): SourceBom {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return 'utf8';
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return 'utf16le';
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return 'utf16be';
  }
  return 'none';
}

/**
 * Pure-JS FIPS 180-4 SHA-256 fallback so hashing works identically in
 * browser, Node.js, and insecure HTTP contexts without external dependencies.
 */
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256HexSync(data: Uint8Array): string {
  const len = data.length;
  const bitLenHi = Math.floor((len * 8) / 0x100000000);
  const bitLenLo = (len * 8) >>> 0;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

export async function sha256HexAsync(data: Uint8Array): Promise<string> {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return sha256HexSync(data);
}

// --- Path & format classification helpers ---

function splitPathParts(relPath: string): { directory: string; name: string; extension: string; isHidden: boolean } {
  const idx = relPath.lastIndexOf('/');
  const directory = idx === -1 ? '' : relPath.slice(0, idx);
  const name = idx === -1 ? relPath : relPath.slice(idx + 1);
  const dotIdx = name.lastIndexOf('.');
  const extension = dotIdx > 0 ? name.slice(dotIdx).toLowerCase() : dotIdx === 0 ? name.toLowerCase() : '';
  const isHidden = relPath.split('/').some((seg) => seg.startsWith('.') && seg.length > 1);
  return { directory, name, extension, isHidden };
}

export function detectLineEnding(text: string): SourceLineEnding {
  let crlf = 0;
  let lf = 0;
  let cr = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (ch === 13) {
      if (text.charCodeAt(i + 1) === 10) {
        crlf++;
        i++;
      } else {
        cr++;
      }
    } else if (ch === 10) {
      lf++;
    }
  }
  const kinds = (crlf > 0 ? 1 : 0) + (lf > 0 ? 1 : 0) + (cr > 0 ? 1 : 0);
  if (kinds === 0) return 'none';
  if (kinds > 1) return 'mixed';
  if (crlf > 0) return 'crlf';
  if (cr > 0) return 'cr';
  return 'lf';
}

export function detectIsBinary(bytes: Uint8Array, extension: string): boolean {
  if (KNOWN_BINARY_EXTENSIONS.has(extension)) return true;
  if (bytes.length === 0) return false;
  // Inspect up to first 8KB for null bytes or heavy non-printable control chars
  const sampleLen = Math.min(bytes.length, 8192);
  let controlCount = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = bytes[i];
    if (b === 0) return true;
    if (b < 7 || (b > 13 && b < 32 && b !== 27)) {
      controlCount++;
    }
  }
  if (!KNOWN_TEXT_EXTENSIONS.has(extension) && controlCount / sampleLen > 0.08) {
    return true;
  }
  return controlCount / sampleLen > 0.25;
}

function classifyFileRole(
  relPath: string,
  name: string,
  extension: string,
  isHidden: boolean,
  fileType: 'text' | 'binary'
): SourceFileRole {
  const lower = relPath.toLowerCase();
  const lowerName = name.toLowerCase();

  if (lowerName === 'package.json') return 'manifest';
  if (
    lowerName === 'package-lock.json' ||
    lowerName === 'pnpm-lock.yaml' ||
    lowerName === 'yarn.lock' ||
    lowerName === 'bun.lockb' ||
    lowerName === 'bun.lock'
  ) {
    return 'lockfile';
  }
  if (
    /^(vite|webpack|rollup|esbuild|next|nuxt|astro|svelte|tailwind|postcss|babel|tsup)\.config\./i.test(lowerName) ||
    lowerName === 'tsconfig.json' ||
    /^tsconfig\..+\.json$/i.test(lowerName)
  ) {
    return 'build-config';
  }
  if (
    /^(vitest|jest|playwright|cypress|mocha|ava)\.config\./i.test(lowerName) ||
    lowerName === '.mocharc.json'
  ) {
    return 'test-config';
  }
  if (
    lower === 'index.html' ||
    lower === 'src/main.tsx' ||
    lower === 'src/main.ts' ||
    lower === 'src/main.jsx' ||
    lower === 'src/main.js' ||
    lower === 'src/index.tsx' ||
    lower === 'src/index.ts' ||
    lower === 'src/app.tsx' ||
    lower === 'server.ts' ||
    lower === 'server.js' ||
    lower === 'src/server.ts'
  ) {
    return 'entry-point';
  }
  if (lower.startsWith('plugins/') || lower.includes('/plugins/')) return 'plugin';
  if (lower.startsWith('themes/') || lower.includes('/themes/')) return 'theme';
  if (/\.(test|spec)\.[cm]?[jt]sx?$/i.test(lowerName) || /(^|\/)(tests?|__tests__|e2e)\//.test(lower)) {
    return 'test';
  }
  if (/(^|\/)(docs?|documentation)\//.test(lower) || extension === '.md' || extension === '.mdx' || lowerName === 'license') {
    return 'documentation';
  }
  if (fileType === 'binary') return 'binary-asset';
  if (extension === '.svg' || /(^|\/)(public|assets|static|images|icons|fonts)\//.test(lower)) {
    return 'static-asset';
  }
  if (['.css', '.scss', '.sass', '.less', '.pcss', '.styl'].includes(extension) || /(^|\/)styles?\//.test(lower)) {
    return 'style';
  }
  if (/(^|\/)components?\//.test(lower)) return 'component';
  if (/(^|\/)pages?\//.test(lower) || /(^|\/)routes?\//.test(lower)) return 'page';
  if (/(^|\/)services?\//.test(lower) || /(^|\/)api\//.test(lower)) return 'service';
  if (/(^|\/)hooks?\//.test(lower)) return 'hook';
  if (/(^|\/)templates?\//.test(lower) || extension === '.html' || extension === '.htm') return 'template';
  if (/(^|\/)modules?\//.test(lower)) return 'module';
  if (['.sh', '.bash', '.zsh', '.bat', '.cmd', '.ps1'].includes(extension) || /(^|\/)scripts?\//.test(lower)) {
    return 'script';
  }
  if (isHidden) return 'hidden';
  if (['.json', '.yaml', '.yml', '.toml', '.ini', '.conf', '.cfg', '.xml'].includes(extension) || /(^|\/)config\//.test(lower)) {
    return 'config';
  }
  if (['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.py', '.go', '.rs', '.java', '.php', '.rb', '.vue', '.svelte', '.astro'].includes(extension)) {
    return 'source';
  }
  return 'unknown';
}

function guessMimeType(name: string, extension: string, reported?: string, fileType?: 'text' | 'binary'): string {
  if (reported && reported.trim()) return reported.trim();
  if (MIME_BY_EXT[extension]) return MIME_BY_EXT[extension];
  if (name.toLowerCase() === 'dockerfile' || name.toLowerCase() === 'makefile') return 'text/plain';
  return fileType === 'binary' ? 'application/octet-stream' : 'text/plain';
}

// --- Static import/export extraction ---

function extractModuleRefs(
  filePath: string,
  extension: string,
  content: string
): { imports: string[]; exports: string[]; relationships: IRRelationship[] } {
  const imports = new Set<string>();
  const exports = new Set<string>();
  const relationships: IRRelationship[] = [];

  const isCode = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.astro'].includes(extension);
  const isHtml = extension === '.html' || extension === '.htm';
  const isCss = ['.css', '.scss', '.sass', '.less'].includes(extension);

  if (isCode) {
    const importRe = /(?:^|\n)\s*import\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
    let m: RegExpExecArray | null;
    while ((m = importRe.exec(content)) !== null) {
      imports.add(m[1]);
      relationships.push({
        from: filePath,
        specifier: m[1],
        kind: 'import',
        external: !m[1].startsWith('.') && !m[1].startsWith('/'),
      });
    }

    const exportFromRe = /(?:^|\n)\s*export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s+from\s+['"]([^'"]+)['"]/g;
    while ((m = exportFromRe.exec(content)) !== null) {
      imports.add(m[1]);
      exports.add(m[1]);
      relationships.push({
        from: filePath,
        specifier: m[1],
        kind: 'export',
        external: !m[1].startsWith('.') && !m[1].startsWith('/'),
      });
    }

    const exportDeclRe = /(?:^|\n)\s*export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|var|interface|type|enum)\s+([A-Za-z0-9_$]+)/g;
    while ((m = exportDeclRe.exec(content)) !== null) {
      exports.add(m[1]);
    }

    const requireRe = /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    while ((m = requireRe.exec(content)) !== null) {
      imports.add(m[1]);
      relationships.push({
        from: filePath,
        specifier: m[1],
        kind: 'require',
        external: !m[1].startsWith('.') && !m[1].startsWith('/'),
      });
    }

    const dynImportRe = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    while ((m = dynImportRe.exec(content)) !== null) {
      imports.add(m[1]);
      relationships.push({
        from: filePath,
        specifier: m[1],
        kind: 'dynamic-import',
        external: !m[1].startsWith('.') && !m[1].startsWith('/'),
      });
    }
  } else if (isHtml) {
    let m: RegExpExecArray | null;
    const scriptRe = /<script[^>]+src=["']([^"']+)["']/gi;
    while ((m = scriptRe.exec(content)) !== null) {
      relationships.push({
        from: filePath,
        specifier: m[1],
        kind: 'script-tag',
        external: /^https?:\/\//i.test(m[1]) || m[1].startsWith('//'),
      });
    }
    const linkRe = /<link[^>]+href=["']([^"']+)["']/gi;
    while ((m = linkRe.exec(content)) !== null) {
      relationships.push({
        from: filePath,
        specifier: m[1],
        kind: 'stylesheet',
        external: /^https?:\/\//i.test(m[1]) || m[1].startsWith('//'),
      });
    }
    const imgRe = /<img[^>]+src=["']([^"']+)["']/gi;
    while ((m = imgRe.exec(content)) !== null) {
      relationships.push({
        from: filePath,
        specifier: m[1],
        kind: 'asset-ref',
        external: /^https?:\/\//i.test(m[1]) || m[1].startsWith('//'),
      });
    }
  } else if (isCss) {
    let m: RegExpExecArray | null;
    const urlRe = /url\(\s*['"]?([^'")]+)['"]?\s*\)/gi;
    while ((m = urlRe.exec(content)) !== null) {
      const ref = m[1].trim();
      if (ref.startsWith('data:')) continue;
      relationships.push({
        from: filePath,
        specifier: ref,
        kind: 'asset-ref',
        external: /^https?:\/\//i.test(ref) || ref.startsWith('//'),
      });
    }
  }

  return {
    imports: Array.from(imports).slice(0, 200),
    exports: Array.from(exports).slice(0, 200),
    relationships: relationships.slice(0, 300),
  };
}

function resolveRelativeTarget(fromPath: string, specifier: string, fileSet: Set<string>): string | undefined {
  if (!specifier.startsWith('.') && !specifier.startsWith('/')) return undefined;
  const baseParts = fromPath.split('/');
  baseParts.pop();
  const segments = specifier.startsWith('/')
    ? specifier.replace(/^\/+/, '').split('/')
    : [...baseParts, ...specifier.split('/')];
  const resolved: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (resolved.length === 0) return undefined; // escapes root
      resolved.pop();
      continue;
    }
    resolved.push(seg);
  }
  const candidate = resolved.join('/');
  if (fileSet.has(candidate)) return candidate;
  const exts = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '/index.ts', '/index.tsx', '/index.js', '/index.jsx'];
  for (const ext of exts) {
    if (fileSet.has(candidate + ext)) return candidate + ext;
  }
  return undefined;
}

function stripLeadingRootFolder(rawPath: string): string {
  return rawPath.replace(/\\/g, '/').replace(/^\.?\//, '');
}

/**
 * Strip a single common top-level directory (as reported by browser
 * `webkitRelativePath`, e.g., `my-app/src/App.tsx` -> `src/App.tsx`)
 * while preserving the source directory name separately.
 */
export function normalizeDiscoveredBatchPaths(
  inputs: DiscoveredFileInput[],
  fallbackSourceName = 'imported-application'
): { sourceName: string; files: DiscoveredFileInput[]; skipped: Array<{ path: string; reason: string }> } {
  const cleaned = inputs.map((item) => ({
    ...item,
    path: stripLeadingRootFolder(item.path),
  }));

  const topSegments = new Set<string>();
  let allHaveSlash = cleaned.length > 0;
  for (const item of cleaned) {
    const slashIdx = item.path.indexOf('/');
    if (slashIdx === -1) {
      allHaveSlash = false;
      break;
    }
    topSegments.add(item.path.slice(0, slashIdx));
  }

  const stripPrefix = allHaveSlash && topSegments.size === 1 ? `${Array.from(topSegments)[0]}/` : '';
  const sourceName = stripPrefix ? stripPrefix.slice(0, -1) : fallbackSourceName;

  const files: DiscoveredFileInput[] = [];
  const skipped: Array<{ path: string; reason: string }> = [];

  for (const item of cleaned) {
    const rel = stripPrefix ? item.path.slice(stripPrefix.length) : item.path;
    const segments = rel.split('/');
    const excludedSeg = segments.find((s) => SKIPPED_READ_DIRECTORIES.has(s));
    if (excludedSeg) {
      skipped.push({
        path: rel,
        reason: `Excluded VCS/dependency/Studio data directory (${excludedSeg}).`,
      });
      continue;
    }
    files.push({ ...item, path: rel });
  }

  return { sourceName, files, skipped };
}

function toStringRecord(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

/**
 * Convert discovered read-only source files into the mandatory
 * `InternalProjectIR` intermediate JSON representation.
 *
 * Never modifies the original source inputs.
 */
export function buildInternalProjectIR(
  rawInputs: DiscoveredFileInput[],
  options: {
    sourceName?: string;
    stripCommonRoot?: boolean;
    generatedAt?: string;
    skippedReadErrors?: Array<{ path: string; reason: string }>;
  } = {}
): InternalProjectIR {
  const { sourceName, files: normalizedInputs, skipped } = options.stripCommonRoot
    ? normalizeDiscoveredBatchPaths(rawInputs, options.sourceName)
    : {
        sourceName: options.sourceName ?? 'imported-application',
        files: rawInputs.map((f) => ({ ...f, path: stripLeadingRootFolder(f.path) })),
        skipped: [] as Array<{ path: string; reason: string }>,
      };
  if (options.skippedReadErrors && options.skippedReadErrors.length > 0) {
    skipped.push(...options.skippedReadErrors);
  }

  const directories = new Set<string>();
  const irFiles: IRFileRecord[] = [];
  const packageManifests: IRPackageManifest[] = [];
  const allRelationships: IRRelationship[] = [];
  const seenPaths = new Set<string>();

  const mergedDeps = {
    runtime: {} as Record<string, string>,
    dev: {} as Record<string, string>,
    peer: {} as Record<string, string>,
    optional: {} as Record<string, string>,
  };

  for (const input of normalizedInputs) {
    // Do NOT silently drop traversal paths — keep them sanitized if possible or record as skipped-read with alert.
    const rawRel = input.path;
    if (!rawRel || rawRel.includes('\0')) {
      skipped.push({ path: rawRel || '(empty)', reason: 'Invalid path containing null byte or empty name.' });
      continue;
    }

    // Track unsafe paths as symlink/traversal anomalies so security inspection still flags them!
    const safeCheck = normalizeSafeRelativePath(rawRel);
    const recordPath = safeCheck.ok ? safeCheck.path : rawRel;
    if (seenPaths.has(recordPath)) {
      skipped.push({ path: recordPath, reason: 'Duplicate file path discovered in source directory.' });
      continue;
    }
    seenPaths.add(recordPath);

    const { directory, name, extension, isHidden } = splitPathParts(recordPath);
    if (directory) {
      const parts = directory.split('/');
      let cur = '';
      for (const p of parts) {
        if (!p || p === '..' || p === '.') continue;
        cur = cur ? `${cur}/${p}` : p;
        directories.add(cur);
      }
    }

    const bytes = input.bytes instanceof Uint8Array ? input.bytes : new Uint8Array(input.bytes);
    const sha256 = sha256HexSync(bytes);
    const isBinary = detectIsBinary(bytes, extension);
    const fileType: 'text' | 'binary' = isBinary ? 'binary' : 'text';
    const encoding: SourceFileEncoding = isBinary ? 'base64' : 'utf8';
    const content = isBinary ? bytesToBase64(bytes) : bytesToUtf8(bytes);
    const bom: SourceBom = detectBom(bytes);
    const lineEnding: SourceLineEnding = isBinary ? 'none' : detectLineEnding(content);
    const role = classifyFileRole(recordPath, name, extension, isHidden, fileType);
    const mimeType = guessMimeType(name, extension, input.mimeType, fileType);
    const lastModified =
      typeof input.lastModifiedMs === 'number' && Number.isFinite(input.lastModifiedMs) && input.lastModifiedMs > 0
        ? new Date(input.lastModifiedMs).toISOString()
        : undefined;

    let imports: string[] = [];
    let exports: string[] = [];
    if (fileType === 'text') {
      const extracted = extractModuleRefs(recordPath, extension, content);
      imports = extracted.imports;
      exports = extracted.exports;
      allRelationships.push(...extracted.relationships);
    }

    if (role === 'manifest' && fileType === 'text') {
      const parsed = safeParseJsonObject(content);
      if (parsed.ok) {
        const pkg = parsed.data;
        const deps = toStringRecord(pkg.dependencies);
        const devDeps = toStringRecord(pkg.devDependencies);
        const peerDeps = toStringRecord(pkg.peerDependencies);
        const optDeps = toStringRecord(pkg.optionalDependencies);
        const scripts = toStringRecord(pkg.scripts);
        const lifecycleScripts = Object.keys(scripts).filter((k) => LIFECYCLE_SCRIPT_NAMES.has(k));

        packageManifests.push({
          path: recordPath,
          name: typeof pkg.name === 'string' ? pkg.name : undefined,
          version: typeof pkg.version === 'string' ? pkg.version : undefined,
          private: typeof pkg.private === 'boolean' ? pkg.private : undefined,
          type: typeof pkg.type === 'string' ? pkg.type : undefined,
          main: typeof pkg.main === 'string' ? pkg.main : undefined,
          module: typeof pkg.module === 'string' ? pkg.module : undefined,
          dependencies: deps,
          devDependencies: devDeps,
          peerDependencies: peerDeps,
          optionalDependencies: optDeps,
          scripts,
          lifecycleScripts,
        });

        // Root manifest dependencies win in summary view
        const isRoot = recordPath === 'package.json';
        for (const [k, v] of Object.entries(deps)) {
          if (isRoot || !(k in mergedDeps.runtime)) mergedDeps.runtime[k] = v;
        }
        for (const [k, v] of Object.entries(devDeps)) {
          if (isRoot || !(k in mergedDeps.dev)) mergedDeps.dev[k] = v;
        }
        for (const [k, v] of Object.entries(peerDeps)) {
          if (isRoot || !(k in mergedDeps.peer)) mergedDeps.peer[k] = v;
        }
        for (const [k, v] of Object.entries(optDeps)) {
          if (isRoot || !(k in mergedDeps.optional)) mergedDeps.optional[k] = v;
        }
      }
    }

    irFiles.push({
      path: recordPath,
      directory,
      name,
      extension,
      isHidden,
      isSymlink: Boolean(input.isSymlink),
      role,
      fileType,
      mimeType,
      encoding,
      lineEnding,
      bom,
      sizeBytes: bytes.byteLength,
      sha256,
      lastModified,
      permissions: input.permissions,
      content,
      imports,
      exports,
    });
  }

  irFiles.sort((a, b) => a.path.localeCompare(b.path));
  const sortedDirs = Array.from(directories).sort((a, b) => a.localeCompare(b));
  const filePathSet = new Set(irFiles.map((f) => f.path));

  for (const rel of allRelationships) {
    if (!rel.external) {
      rel.resolvedPath = resolveRelativeTarget(rel.from, rel.specifier, filePathSet);
    }
  }

  const byRole = (roles: SourceFileRole[]): string[] =>
    irFiles.filter((f) => roles.includes(f.role)).map((f) => f.path);

  const inventory = {
    entryPoints: byRole(['entry-point']),
    buildConfigs: byRole(['build-config']),
    testConfigs: byRole(['test-config']),
    configFiles: byRole(['config', 'manifest', 'lockfile']),
    plugins: byRole(['plugin']),
    themes: byRole(['theme']),
    components: byRole(['component']),
    modules: byRole(['module']),
    templates: byRole(['template']),
    pages: byRole(['page']),
    services: byRole(['service']),
    hooks: byRole(['hook']),
    styles: byRole(['style']),
    staticAssets: byRole(['static-asset']),
    binaryAssets: byRole(['binary-asset']),
    tests: byRole(['test']),
    documentation: byRole(['documentation']),
    scripts: byRole(['script']),
    hiddenFiles: irFiles.filter((f) => f.isHidden).map((f) => f.path),
  };

  const totalBytes = irFiles.reduce((sum, f) => sum + f.sizeBytes, 0);

  return {
    schema: RECONSTRUCTION_IR_SCHEMA,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    sourceName,
    readerMode: 'read-only',
    totals: {
      fileCount: irFiles.length,
      directoryCount: sortedDirs.length,
      textFileCount: irFiles.filter((f) => f.fileType === 'text').length,
      binaryFileCount: irFiles.filter((f) => f.fileType === 'binary').length,
      hiddenFileCount: irFiles.filter((f) => f.isHidden).length,
      symlinkCount: irFiles.filter((f) => f.isSymlink).length,
      totalBytes,
      manifestCount: packageManifests.length,
      relationshipCount: allRelationships.length,
    },
    directories: sortedDirs,
    files: irFiles,
    packageManifests,
    dependencies: mergedDeps,
    relationships: allRelationships,
    inventory,
    skippedReadErrors: skipped,
  };
}

/**
 * Decode an `IRFileRecord` back into its exact original byte representation.
 * Preserves verbatim UTF-8 content, line endings, and binary Base64 payloads.
 */
export function decodeIRFileBytes(record: IRFileRecord): Uint8Array {
  if (record.encoding === 'base64') {
    return base64ToBytes(record.content);
  }
  return utf8ToBytes(record.content);
}

/**
 * Validate an `InternalProjectIR` JSON object before security inspection or reconstruction.
 */
export function validateInternalProjectIR(raw: unknown): IRValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['Internal JSON IR must be a JSON object.'], warnings };
  }
  if (hasUnsafeObjectKey(raw)) {
    errors.push('Internal JSON IR contains forbidden prototype-pollution keys.');
  }

  const ir = raw as Partial<InternalProjectIR>;
  if (ir.schema !== RECONSTRUCTION_IR_SCHEMA) {
    errors.push(`Unsupported IR schema: expected "${RECONSTRUCTION_IR_SCHEMA}".`);
  }
  if (ir.readerMode !== 'read-only') {
    errors.push('IR readerMode must be "read-only".');
  }
  if (typeof ir.sourceName !== 'string' || !ir.sourceName.trim()) {
    errors.push('IR sourceName must be a non-empty string.');
  }
  if (!Array.isArray(ir.files)) {
    errors.push('IR files must be an array.');
    return { ok: false, errors, warnings };
  }

  const seen = new Set<string>();
  for (let i = 0; i < ir.files.length; i++) {
    const f = ir.files[i];
    if (!f || typeof f !== 'object') {
      errors.push(`IR file entry at index ${i} is invalid.`);
      continue;
    }
    if (typeof f.path !== 'string' || !f.path) {
      errors.push(`IR file entry at index ${i} is missing a path.`);
      continue;
    }
    if (seen.has(f.path)) {
      errors.push(`Duplicate IR file path: "${f.path}".`);
    }
    seen.add(f.path);

    if (f.encoding !== 'utf8' && f.encoding !== 'base64') {
      errors.push(`Invalid encoding "${String(f.encoding)}" on "${f.path}".`);
    }
    if (typeof f.content !== 'string') {
      errors.push(`File "${f.path}" content must be a string.`);
    } else if (f.sha256) {
      try {
        const bytes = decodeIRFileBytes(f);
        if (bytes.byteLength !== f.sizeBytes) {
          errors.push(`Size mismatch on "${f.path}": declared ${f.sizeBytes}, actual ${bytes.byteLength}.`);
        }
        const computed = sha256HexSync(bytes);
        if (computed !== f.sha256) {
          errors.push(`SHA-256 mismatch on "${f.path}": IR payload corrupted or altered.`);
        }
      } catch {
        errors.push(`Failed to decode content payload for "${f.path}".`);
      }
    } else {
      warnings.push(`File "${f.path}" is missing a SHA-256 integrity hash.`);
    }
  }

  if (ir.directories !== undefined) {
    if (!Array.isArray(ir.directories)) {
      errors.push('IR directories must be an array.');
    } else {
      for (const dirPath of ir.directories) {
        if (typeof dirPath !== 'string' || !dirPath || dirPath.includes('\0')) {
          errors.push('IR directories contains an invalid directory path entry.');
          break;
        }
        const dirCheck = normalizeSafeRelativePath(dirPath);
        if (!dirCheck.ok) {
          errors.push(`IR directory path "${dirPath}" is unsafe: ${dirCheck.error}`);
        }
      }
    }
  }

  if (ir.relationships !== undefined) {
    if (!Array.isArray(ir.relationships)) {
      errors.push('IR relationships must be an array.');
    } else {
      for (let i = 0; i < ir.relationships.length; i++) {
        const rel = ir.relationships[i];
        if (!rel || typeof rel !== 'object' || typeof rel.from !== 'string' || typeof rel.specifier !== 'string') {
          errors.push(`IR relationship entry at index ${i} is invalid.`);
          break;
        }
      }
    }
  }

  if (ir.totals && typeof ir.totals === 'object') {
    if (typeof ir.totals.fileCount === 'number' && ir.totals.fileCount !== ir.files.length) {
      errors.push(`IR totals.fileCount (${ir.totals.fileCount}) does not match files length (${ir.files.length}).`);
    }
  }

  if (ir.files.length === 0) {
    warnings.push('Internal JSON IR contains zero discovered files.');
  }

  return { ok: errors.length === 0, errors, warnings };
}

// --- Browser Read-Only Directory Readers (zero server upload) ---

export async function readBrowserFileListReadOnly(
  fileList: FileList | File[],
  options: { maxFiles?: number; maxTotalBytes?: number; onProgress?: (read: number, total: number) => void } = {}
): Promise<DiscoveredFileInput[]> {
  const maxFiles = options.maxFiles ?? 800;
  const maxTotalBytes = options.maxTotalBytes ?? 32 * 1024 * 1024;
  const items = Array.from(fileList);
  if (items.length > maxFiles) {
    throw new Error(`Selected directory has ${items.length} files, exceeding the project limit of ${maxFiles}.`);
  }
  const out: DiscoveredFileInput[] = [];
  let runningBytes = 0;

  for (let i = 0; i < items.length; i++) {
    const file = items[i];
    const relPath =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath?.trim() || file.name;
    runningBytes += file.size;
    if (runningBytes > maxTotalBytes) {
      throw new Error(`Selected directory exceeds the ${Math.round(maxTotalBytes / (1024 * 1024))} MB safety limit.`);
    }
    const buffer = await file.arrayBuffer();
    out.push({
      path: relPath,
      bytes: new Uint8Array(buffer),
      mimeType: file.type || undefined,
      lastModifiedMs: file.lastModified || undefined,
    });
    options.onProgress?.(i + 1, items.length);
  }

  return out;
}

interface MinimalFileSystemHandle {
  kind: 'file' | 'directory';
  name: string;
}
interface MinimalFileHandle extends MinimalFileSystemHandle {
  kind: 'file';
  getFile: () => Promise<File>;
}
interface MinimalDirHandle extends MinimalFileSystemHandle {
  kind: 'directory';
  values: () => AsyncIterable<MinimalFileSystemHandle>;
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

/**
 * Open a strictly READ-ONLY directory handle via the File System Access API.
 * Original files are never modified, renamed, deleted, executed, or uploaded.
 */
export async function pickAndReadDirectoryReadOnly(options: {
  maxFiles?: number;
  maxTotalBytes?: number;
  onProgress?: (discovered: number, currentPath: string) => void;
} = {}): Promise<{
  sourceName: string;
  files: DiscoveredFileInput[];
  skippedReadErrors: Array<{ path: string; reason: string }>;
}> {
  const picker = (window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'read' }) => Promise<MinimalDirHandle>;
  }).showDirectoryPicker;
  if (typeof picker !== 'function') {
    throw new Error('Read-only folder picker is unavailable in this browser; use the folder input button.');
  }

  const root = await picker({ mode: 'read' });
  const maxFiles = options.maxFiles ?? 800;
  const maxTotalBytes = options.maxTotalBytes ?? 32 * 1024 * 1024;
  const files: DiscoveredFileInput[] = [];
  const skippedReadErrors: Array<{ path: string; reason: string }> = [];
  let totalBytes = 0;

  const walk = async (dir: MinimalDirHandle, prefix: string): Promise<void> => {
    for await (const entry of dir.values()) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.kind === 'directory') {
        if (SKIPPED_READ_DIRECTORIES.has(entry.name)) {
          skippedReadErrors.push({
            path: rel,
            reason: `Excluded VCS/dependency/Studio data directory (${entry.name}).`,
          });
          continue;
        }
        await walk(entry as MinimalDirHandle, rel);
        continue;
      }
      if (files.length >= maxFiles) {
        throw new Error(`Selected directory exceeds the ${maxFiles}-file safety limit.`);
      }
      const file = await (entry as MinimalFileHandle).getFile();
      totalBytes += file.size;
      if (totalBytes > maxTotalBytes) {
        throw new Error(`Selected directory exceeds the ${Math.round(maxTotalBytes / (1024 * 1024))} MB safety limit.`);
      }
      const buffer = await file.arrayBuffer();
      files.push({
        path: rel,
        bytes: new Uint8Array(buffer),
        mimeType: file.type || undefined,
        lastModifiedMs: file.lastModified || undefined,
      });
      options.onProgress?.(files.length, rel);
    }
  };

  await walk(root, '');
  return { sourceName: root.name || 'selected-application', files, skippedReadErrors };
}
