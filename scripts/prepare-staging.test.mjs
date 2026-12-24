import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { brotliDecompressSync } from 'node:zlib';
import { prepareStaging } from './prepare-staging.mjs';

const LIMIT = 1000;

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

  await prepareStaging(folder, LIMIT);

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
  await prepareStaging(folder, LIMIT);
  assert.equal(readFileSync(join(folder, 'assets/app.js')).length, LIMIT, 'a 1000-byte file fits a 1000-byte limit');
  assert.equal(existsSync(join(folder, 'assets/app.js.br')), false, 'a file that fits needs no .br copy');
});

test('a file that is still too big once compressed stops the deploy and is named', async (t) => {
  const folder = buildFolder(t, { 'assets/noise.bin': randomBytes(LIMIT * 5) });
  await assert.rejects(
    prepareStaging(folder, LIMIT),
    /noise\.bin/,
    'random bytes cannot be compressed under the limit, so the error should name noise.bin'
  );
});

test('a file outside /assets/ that is too big stops the deploy and is named', async (t) => {
  const folder = buildFolder(t, { 'big.json': Buffer.alloc(LIMIT * 5, 'a') });
  await assert.rejects(
    prepareStaging(folder, LIMIT),
    /big\.json/,
    'the Worker only unpacks files under /assets/, so big.json would be unreachable'
  );
});

test('files Cloudflare serves directly are kept out of search and cached by hash', async (t) => {
  const folder = buildFolder(t, {});
  await prepareStaging(folder, LIMIT);
  const headers = readFileSync(join(folder, '_headers'), 'utf8');
  assert.match(headers, /^\/\*\n\s+X-Robots-Tag: noindex$/m, '_headers should mark every path noindex');
  assert.match(headers, /^\/assets\/\*\n\s+Cache-Control: .*immutable$/m, '_headers should cache /assets/ for good');
});
