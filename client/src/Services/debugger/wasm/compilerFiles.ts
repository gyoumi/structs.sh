import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const BLOCK = 512;
const BUNDLE = '/@yowasp/clang/gen/bundle.js';
const VIRTUAL_ID = 'virtual:compiler-files';
const RESOLVED_VIRTUAL_ID = `\0${VIRTUAL_ID}`;
const ARCHIVE_URL = 'new URL("./llvm-resources.tar", import.meta.url)';
const TOTAL_SIZE = /var totalSize = (\d+);/g;
// An unused fallback that Vite turns into a glob of every file next to the
// script, which would also ship the original archive.
const ANY_FILE_URL = /new URL\(`\.\/\$\{name\}`, import\.meta\.url\)/;

const clientFolder = fileURLToPath(new URL('../../../../', import.meta.url));
const smallerArchive = join(clientFolder, 'node_modules/.cache/compiler-files/llvm-resources.tar');

// clang's own headers that C programs can use. The C library's headers are in
// include/wasm32-wasip1/.
const C_HEADERS = new Set([
  'float.h',
  'inttypes.h',
  'iso646.h',
  'limits.h',
  'stdalign.h',
  'stdarg.h',
  'stdatomic.h',
  'stdbool.h',
  'stdckdint.h',
  'stdcountof.h',
  'stddef.h',
  'stddefer.h',
  'stdint.h',
  'stdnoreturn.h',
  'tgmath.h',
  'unwind.h',
  'varargs.h',
  'wasm_simd128.h',
]);

const keeps = (name: string) => {
  const [top, ...rest] = name.split('/');
  if (rest.length === 0) return top === 'include' || top === 'lib';
  const file = rest[rest.length - 1];
  if (top === 'include') {
    if (rest[0] === 'wasm32-wasip1') return true;
    return rest.length === 1 && (C_HEADERS.has(file) || /^__(float|stdarg|stddef)_/.test(file));
  }
  if (top === 'lib') {
    return !file.startsWith('libc++') && !file.endsWith('.so') && file !== 'libclang_rt.profile.a';
  }
  return false;
};

const field = (tar: Uint8Array, start: number, length: number) => {
  const bytes = tar.subarray(start, start + length);
  const end = bytes.indexOf(0);
  return new TextDecoder().decode(end === -1 ? bytes : bytes.subarray(0, end));
};

/** Copies a tar without the files C programs can't use. Entry bytes (header + padded body) are copied unchanged. */
export function keepOnlyC(tar: Uint8Array): Uint8Array {
  const kept: Uint8Array[] = [];
  let offset = 0;
  // Stops where the package's own reader does.
  while (offset < tar.byteLength - BLOCK) {
    const name = field(tar, offset, 100);
    if (!name) break;
    const size = Number.parseInt(field(tar, offset + 124, 12), 8);
    const end = offset + BLOCK + Math.ceil(size / BLOCK) * BLOCK;
    if (keeps(name)) kept.push(tar.subarray(offset, end));
    offset = end;
  }
  const length = kept.reduce((sum, entry) => sum + entry.byteLength, 0);
  // The two zero blocks that end a tar.
  const copy = new Uint8Array(length + 2 * BLOCK);
  kept.reduce((at, entry) => {
    copy.set(entry, at);
    return at + entry.byteLength;
  }, 0);
  return copy;
}

const findOnce = (code: string, pattern: string | RegExp, piece: string) => {
  const found =
    typeof pattern === 'string'
      ? code.split(pattern).length - 1
      : [...code.matchAll(pattern)].length;
  if (found !== 1) {
    throw new Error(
      `Expected ${piece} once in @yowasp/clang's bundle.js, found it ${found} times.`
    );
  }
};

/** Rewrites the package's script to load the smaller archive. Throws if the script no longer looks as expected. */
export function pointToSmallerArchive(
  code: string,
  archivePath: string,
  savedBytes: number
): string {
  findOnce(code, ARCHIVE_URL, 'new URL("./llvm-resources.tar", import.meta.url)');
  findOnce(code, TOTAL_SIZE, '"var totalSize = N;"');
  // Without the lower total the loading percentage would stop at 74%.
  return code
    .replace(ARCHIVE_URL, () => `new URL(${JSON.stringify(archivePath)}, import.meta.url)`)
    .replace(TOTAL_SIZE, (_, total) => `var totalSize = ${Number(total) - savedBytes};`);
}

// The page build and the worker build can both get here at the same time, so
// each writes under its own name and the identical result replaces the file.
async function writeSmallerArchive(packageFolder: string) {
  const original = await readFile(join(packageFolder, 'llvm-resources.tar'));
  const smaller = keepOnlyC(original);
  const existing = await readFile(smallerArchive).catch(() => null);
  if (!existing?.equals(smaller)) {
    await mkdir(dirname(smallerArchive), { recursive: true });
    const temp = `${smallerArchive}.${process.pid}-${randomUUID()}.tmp`;
    await writeFile(temp, smaller);
    await rename(temp, smallerArchive);
  }
  return original.byteLength - smaller.byteLength;
}

const slash = (path: string) => path.replace(/\\/g, '/');

/**
 * Serves clang a copy of its resources without the C++ and other processors'
 * files, and provides virtual:compiler-files with the compiler's final URLs.
 */
export function compilerFiles(): Plugin {
  const packageFolder = dirname(
    createRequire(join(clientFolder, 'package.json')).resolve('@yowasp/clang')
  );
  let savedBytes: Promise<number> | null = null;
  const prepare = () => {
    savedBytes ??= writeSmallerArchive(packageFolder);
    return savedBytes;
  };

  return {
    name: 'compiler-files',
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_VIRTUAL_ID : null;
    },
    async load(id) {
      if (id !== RESOLVED_VIRTUAL_ID) return null;
      await prepare();
      const core = JSON.stringify(`${slash(join(packageFolder, 'llvm.core.wasm'))}?url`);
      const archive = JSON.stringify(`${slash(smallerArchive)}?url`);
      return [
        `import core from ${core};`,
        `import archive from ${archive};`,
        `export default [core, archive];`,
      ].join('\n');
    },
    async transform(code, id) {
      const path = slash(id).split('?')[0];
      if (!path.endsWith(BUNDLE)) return null;
      const saved = await prepare();
      const archivePath = slash(relative(dirname(path), smallerArchive));
      const rewritten = pointToSmallerArchive(code, archivePath, saved);
      // Only the .wasm files: `./${name.slice(0, -5)}.wasm`.
      const wasmOnly = (url: string) => url.replace('name}`', 'name.slice(0, -5)}.wasm`');
      return { code: rewritten.replace(ANY_FILE_URL, wasmOnly), map: null };
    },
  };
}
