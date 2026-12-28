import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { prepareStaging } from './prepare-staging.mjs';

const LIMIT = 1000;

/** A cache folder of the test's own, so no test reads or fills the repo's real one. */
function cacheFor(t) {
  const folder = mkdtempSync(join(tmpdir(), 'prepare-staging-cache-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

function buildFolder(t, files) {
  const folder = mkdtempSync(join(tmpdir(), 'prepare-staging-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  mkdirSync(join(folder, 'assets'));
  writeFileSync(join(folder, 'index.html'), '<!doctype html>');
  for (const [name, content] of Object.entries(files)) writeFileSync(join(folder, name), content);
  return folder;
}

test('a file over the limit is replaced by a Brotli copy that unpacks to the original', async (t) => {
  const original = Buffer.alloc(LIMIT * 5, 'wasm');
  const folder = buildFolder(t, { 'assets/llvm.wasm': original });

  await prepareStaging(folder, { limit: LIMIT, cacheFolder: cacheFor(t) });

  assert.equal(
    existsSync(join(folder, 'assets/llvm.wasm')),
    false,
    'Cloudflare rejects the whole upload if the 5000-byte original is still there'
  );
  const copy = readFileSync(join(folder, 'assets/llvm.wasm.br'));
  assert.ok(copy.length <= LIMIT, `the .br copy should fit in ${LIMIT} bytes, got ${copy.length}`);
  assert.ok(brotliDecompressSync(copy).equals(original), 'the .br copy should unpack to the original bytes');
});

test('a file exactly at the limit is left alone', async (t) => {
  const folder = buildFolder(t, { 'assets/app.js': Buffer.alloc(LIMIT, 'a') });
  await prepareStaging(folder, { limit: LIMIT, cacheFolder: cacheFor(t) });
  assert.equal(readFileSync(join(folder, 'assets/app.js')).length, LIMIT, 'a 1000-byte file fits a 1000-byte limit');
  assert.equal(existsSync(join(folder, 'assets/app.js.br')), false, 'a file that fits needs no .br copy');
});

test('a file that is still too big once compressed stops the deploy and is named', async (t) => {
  const folder = buildFolder(t, { 'assets/noise.bin': randomBytes(LIMIT * 5) });
  await assert.rejects(
    prepareStaging(folder, { limit: LIMIT, cacheFolder: cacheFor(t) }),
    /noise\.bin/,
    'random bytes cannot be compressed under the limit, so the error should name noise.bin'
  );
});

test('a file outside /assets/ that is too big stops the deploy and is named', async (t) => {
  const folder = buildFolder(t, { 'big.json': Buffer.alloc(LIMIT * 5, 'a') });
  await assert.rejects(
    prepareStaging(folder, { limit: LIMIT, cacheFolder: cacheFor(t) }),
    /big\.json/,
    'the Worker only unpacks files under /assets/, so big.json would be unreachable'
  );
});

test('files Cloudflare serves directly are kept out of search and cached by hash', async (t) => {
  const folder = buildFolder(t, {});
  await prepareStaging(folder, { limit: LIMIT, cacheFolder: cacheFor(t) });
  const headers = readFileSync(join(folder, '_headers'), 'utf8');
  assert.match(headers, /^\/\*\n\s+X-Robots-Tag: noindex$/m, '_headers should mark every path noindex');
  assert.match(headers, /^\/assets\/\*\n\s+Cache-Control: .*immutable$/m, '_headers should cache /assets/ for good');
});

test('a small .tar in assets/ is replaced by a quality 11 Brotli copy', async (t) => {
  const original = Buffer.alloc(LIMIT / 2, 'header');
  const folder = buildFolder(t, { 'assets/llvm-resources.tar': original });

  await prepareStaging(folder, { limit: LIMIT, cacheFolder: cacheFor(t) });

  assert.equal(
    existsSync(join(folder, 'assets/llvm-resources.tar')),
    false,
    'Cloudflare does not compress .tar itself, so a 500-byte assets/llvm-resources.tar should be stored compressed'
  );
  const copy = readFileSync(join(folder, 'assets/llvm-resources.tar.br'));
  const expected = brotliCompressSync(original, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: 11,
      [constants.BROTLI_PARAM_LGWIN]: constants.BROTLI_MAX_WINDOW_BITS,
      [constants.BROTLI_PARAM_SIZE_HINT]: original.length,
    },
  });
  assert.ok(copy.equals(expected), 'the .tar.br copy should be Brotli quality 11, 24-bit window');
});

test('a small .tar outside assets/ is left alone', async (t) => {
  const folder = buildFolder(t, { 'notes.tar': Buffer.alloc(LIMIT / 2, 'n') });
  await prepareStaging(folder, { limit: LIMIT, cacheFolder: cacheFor(t) });
  assert.equal(
    readFileSync(join(folder, 'notes.tar')).length,
    LIMIT / 2,
    'a 500-byte notes.tar at the root should stay'
  );
  assert.equal(existsSync(join(folder, 'notes.tar.br')), false, 'only assets/ files are unpacked by the Worker');
});

/** Prepares a folder holding `original` as assets/llvm-resources.tar; returns the .br copy it stored. */
async function prepareCopy(t, original, cacheFolder) {
  const folder = buildFolder(t, { 'assets/llvm-resources.tar': original });
  await prepareStaging(folder, { limit: LIMIT, cacheFolder });
  return readFileSync(join(folder, 'assets/llvm-resources.tar.br'));
}

function onlyCachedCopy(cacheFolder) {
  const names = readdirSync(cacheFolder);
  assert.equal(names.length, 1, `one original compressed once should leave one cached copy, found ${names.join(', ')}`);
  return join(cacheFolder, names[0]);
}

test('a second run reuses the cached copy', async (t) => {
  const original = Buffer.alloc(LIMIT * 5, 'wasm');
  const cacheFolder = cacheFor(t);
  await prepareCopy(t, original, cacheFolder);

  // A different but valid encoding of the same bytes: only a run that reads
  // the cache can produce it.
  const cached = brotliCompressSync(original, { params: { [constants.BROTLI_PARAM_QUALITY]: 1 } });
  writeFileSync(onlyCachedCopy(cacheFolder), cached);

  const copy = await prepareCopy(t, original, cacheFolder);
  assert.ok(copy.equals(cached), 'the second run should store the cached copy instead of compressing again');
});

for (const [damage, spoil] of [
  ['cut short', (copy) => copy.subarray(0, copy.length >> 1)],
  ['unpacking to other bytes', () => brotliCompressSync(Buffer.alloc(LIMIT * 5, 'other'))],
]) {
  test(`a cached copy ${damage} is replaced`, async (t) => {
    const original = Buffer.alloc(LIMIT * 5, 'wasm');
    const cacheFolder = cacheFor(t);
    await prepareCopy(t, original, cacheFolder);
    const cachePath = onlyCachedCopy(cacheFolder);
    writeFileSync(cachePath, spoil(readFileSync(cachePath)));

    const copy = await prepareCopy(t, original, cacheFolder);
    assert.ok(
      brotliDecompressSync(copy).equals(original),
      `with a cached copy ${damage}, the stored .br should still unpack to the original`
    );
    assert.ok(
      brotliDecompressSync(readFileSync(onlyCachedCopy(cacheFolder))).equals(original),
      `a cached copy ${damage} should be replaced by a good one`
    );
  });
}
