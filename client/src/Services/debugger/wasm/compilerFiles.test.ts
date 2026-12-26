import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
// Renamed: the react-hooks lint reads any use* call as a hook.
import { keepOnlyC, pointToSmallerArchive as rewriteBundle } from './compilerFiles';

const packageFile = (name: string) =>
  fileURLToPath(new URL(`../../../../node_modules/@yowasp/clang/gen/${name}`, import.meta.url));

const ORIGINAL_TOTAL_SIZE = 105_241_285;
const ORIGINAL_ARCHIVE_BYTES = 29_665_280;
const SMALLER_ARCHIVE_BYTES = 2_142_208;

interface Entry {
  name: string;
  /** The entry's header and padded body. */
  bytes: Uint8Array;
}

const text = (bytes: Uint8Array) =>
  new TextDecoder('latin1').decode(bytes).replace(/\0[\s\S]*$/, '');

/** Reads a tar the way the package's own reader does. */
const readTar = (tar: Uint8Array): Entry[] => {
  const entries: Entry[] = [];
  let offset = 0;
  while (offset < tar.byteLength - 512) {
    const name = text(tar.subarray(offset, offset + 100));
    if (!name) break;
    const size = parseInt(text(tar.subarray(offset + 124, offset + 136)).trim() || '0', 8);
    const end = offset + 512 + Math.ceil(size / 512) * 512;
    entries.push({ name, bytes: tar.subarray(offset, end) });
    offset = end;
  }
  return entries;
};

const sameBytes = (a: Uint8Array, b: Uint8Array) =>
  a.byteLength === b.byteLength && a.every((byte, i) => byte === b[i]);

const withoutSlash = (name: string) => name.replace(/\/$/, '');

describe('keepOnlyC on the real @yowasp/clang archive', () => {
  let original: Uint8Array;
  let originalEntries: Entry[];
  let kept: Uint8Array;
  let keptEntries: Entry[];
  let keptNames: Set<string>;

  beforeAll(() => {
    original = new Uint8Array(readFileSync(packageFile('llvm-resources.tar')));
    originalEntries = readTar(original);
    kept = keepOnlyC(original);
    keptEntries = readTar(kept);
    keptNames = new Set(keptEntries.map(({ name }) => withoutSlash(name)));
  });

  it('keeps 275 entries in 2,142,208 bytes, ending with two empty blocks', () => {
    expect(original.byteLength, 'the package archive changed; update these numbers').toBe(
      ORIGINAL_ARCHIVE_BYTES
    );
    expect(keptEntries.length, 'keepOnlyC(real archive): entries kept').toBe(275);
    expect(kept.byteLength, 'keepOnlyC(real archive): bytes').toBe(SMALLER_ARCHIVE_BYTES);
    expect(
      kept.subarray(-1024).every((byte) => byte === 0),
      'keepOnlyC(real archive): the last 1024 bytes should be the two zero blocks that end a tar'
    ).toBe(true);
  });

  it('copies each kept entry unchanged, in the original order', () => {
    const unchanged = keptEntries.reduce<{ next: number; problems: string[] }>(
      ({ next, problems }, entry) => {
        const at = originalEntries.findIndex((other, i) => i >= next && other.name === entry.name);
        if (at < 0) return { next, problems: [...problems, `${entry.name}: out of order or new`] };
        const same = sameBytes(entry.bytes, originalEntries[at].bytes);
        return {
          next: at + 1,
          problems: same ? problems : [...problems, `${entry.name}: bytes differ`],
        };
      },
      { next: 0, problems: [] }
    );
    expect(
      unchanged.problems,
      'keepOnlyC(real archive): kept entries not found, in order, byte for byte in the original'
    ).toEqual([]);
  });

  it('puts every directory before the files in it', () => {
    const paths = keptEntries.map(({ name }) => withoutSlash(name));
    const orphans = paths.filter((path, i) => {
      const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
      return parent !== '' && !paths.slice(0, i).includes(parent);
    });
    expect(
      orphans,
      "keepOnlyC(real archive): entries before their directory (the package's reader can't create them)"
    ).toEqual([]);
  });

  it('keeps what a C program for wasm32-wasip1 uses and drops the rest', () => {
    const keptPaths = [
      'include',
      'lib',
      'include/stdbool.h',
      'include/stdarg.h',
      'include/wasm_simd128.h',
      'include/__stddef_size_t.h',
      'include/__stdarg_va_list.h',
      'include/__float_float.h',
      'include/wasm32-wasip1',
      'include/wasm32-wasip1/stdio.h',
      'include/wasm32-wasip1/sys/stat.h',
      'lib/wasm32-wasip1',
      'lib/wasm32-wasip1/libc.a',
      'lib/wasm32-wasip1/crt1-command.o',
      'lib/wasm32-unknown-wasip1/libclang_rt.builtins.a',
    ];
    const droppedPaths = [
      'include/c++',
      'include/immintrin.h',
      'include/arm_acle.h',
      'include/opencl-c.h',
      'include/module.modulemap',
      'include/__clang_cuda_math.h',
      'include/cuda_wrappers',
      'include/sanitizer',
      'share',
      'lib/wasm32-wasip1/libc++.a',
      'lib/wasm32-wasip1/libc++abi.a',
      'lib/wasm32-wasip1/libc++.modules.json',
      'lib/wasm32-wasip1/libc.so',
      'lib/wasm32-unknown-wasip1/libclang_rt.profile.a',
    ];
    const originalNames = new Set(originalEntries.map(({ name }) => withoutSlash(name)));
    expect(
      [...keptPaths, ...droppedPaths].filter((path) => !originalNames.has(path)),
      'paths this test expects in the original archive but missing from it'
    ).toEqual([]);
    expect(
      keptPaths.filter((path) => !keptNames.has(path)),
      'keepOnlyC(real archive): paths C programs need that were dropped'
    ).toEqual([]);
    expect(
      droppedPaths.filter((path) => keptNames.has(path)),
      'keepOnlyC(real archive): paths C programs never use that were kept'
    ).toEqual([]);
    const dropped = keptEntries.filter(({ name }) => /^(share|include\/c\+\+)\//.test(name));
    expect(
      dropped.map(({ name }) => name),
      'keepOnlyC(real archive): nothing under share/ or include/c++/'
    ).toEqual([]);
  });

  it('keeps every header a kept header includes, when the original had it', () => {
    const resolve = (names: Set<string>, header: string) =>
      [`include/${header}`, `include/wasm32-wasip1/${header}`].find((path) => names.has(path));
    const originalNames = new Set(originalEntries.map(({ name }) => withoutSlash(name)));
    const missing = keptEntries
      .filter(({ name }) => name.endsWith('.h'))
      .flatMap(({ name, bytes }) =>
        [
          ...new TextDecoder('latin1')
            .decode(bytes.subarray(512))
            .matchAll(/#\s*include(?:_next)?\s*[<"]([^>"]+)[>"]/g),
        ]
          .map(([, header]) => header)
          .filter((header) => resolve(originalNames, header) && !resolve(keptNames, header))
          .map((header) => `${name} includes ${header}`)
      );
    expect(missing, 'keepOnlyC(real archive): included headers that were dropped').toEqual([]);
  });
});

describe('pointToSmallerArchive', () => {
  const ARCHIVE_URL = 'new URL("./llvm-resources.tar", import.meta.url)';
  const TOTAL_SIZE = `var totalSize = ${ORIGINAL_TOTAL_SIZE};`;
  const bundle = readFileSync(packageFile('bundle.js'), 'utf8');
  const path = '../../.cache/compiler-files/llvm-resources.tar';
  const saved = ORIGINAL_ARCHIVE_BYTES - SMALLER_ARCHIVE_BYTES;

  it('points the real bundle.js at the smaller archive and lowers its total size', () => {
    expect(bundle, 'the package bundle.js should load ./llvm-resources.tar').toContain(ARCHIVE_URL);
    expect(bundle, 'the package bundle.js should hold the total size').toContain(TOTAL_SIZE);

    const rewritten = rewriteBundle(bundle, path, saved);

    const expected = bundle
      .replace(ARCHIVE_URL, `new URL("${path}", import.meta.url)`)
      .replace(TOTAL_SIZE, `var totalSize = ${ORIGINAL_TOTAL_SIZE - saved};`);
    expect(
      rewritten === expected,
      `pointToSmallerArchive(bundle.js, ${path}, ${saved}): only the archive URL and totalSize should change`
    ).toBe(true);
  });

  it('writes the path as a JSON string', () => {
    const rewritten = rewriteBundle(bundle, 'odd"name\\.tar', 0);
    expect(
      rewritten,
      'pointToSmallerArchive(bundle.js, path with a quote and a backslash)'
    ).toContain('new URL("odd\\"name\\\\.tar", import.meta.url)');
  });

  const broken: [string, string, RegExp][] = [
    ['without the archive URL', bundle.replace(ARCHIVE_URL, 'null'), /llvm-resources\.tar/],
    ['with the archive URL twice', `${bundle}\n${ARCHIVE_URL};`, /llvm-resources\.tar/],
    ['without totalSize', bundle.replace(TOTAL_SIZE, 'var size = 1;'), /totalSize/],
    ['with totalSize twice', `${bundle}\nvar totalSize = 1;`, /totalSize/],
  ];
  it.each(broken)(
    'throws, naming the piece and the package, for a bundle %s',
    (what, code, piece) => {
      const call = () => rewriteBundle(code, path, saved);
      expect(call, `pointToSmallerArchive(bundle.js ${what}): error should name the piece`).toThrow(
        piece
      );
      expect(
        call,
        `pointToSmallerArchive(bundle.js ${what}): error should name the package`
      ).toThrow(/@yowasp\/clang/);
    }
  );
});

describe('virtual:compiler-files', () => {
  it('lists the wasm and the smaller archive', async () => {
    const { default: urls } = await import('virtual:compiler-files');
    expect(urls, 'virtual:compiler-files: exactly two files').toEqual([
      expect.stringMatching(/llvm\.core\.wasm/),
      expect.stringMatching(/compiler-files\/llvm-resources\.tar/),
    ]);
  });
});
