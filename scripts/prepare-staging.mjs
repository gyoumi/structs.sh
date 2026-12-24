#!/usr/bin/env node
import { readdirSync, realpathSync } from 'node:fs';
import { readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';

const compress = promisify(brotliCompress);

/** Cloudflare refuses an upload that contains a larger file. */
const MAX_FILE_BYTES = 25 * 1024 * 1024;

const HEADERS = `/*
  X-Robots-Tag: noindex
/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;

async function shrink(folder, path, limit) {
  const name = relative(folder, path).replace(/\\/g, '/');
  if (!name.startsWith('assets/')) {
    throw new Error(`${name} is over ${limit} bytes, and staging/worker.mjs only unpacks files in assets/.`);
  }
  const original = await readFile(path);
  const copy = await compress(original, {
    params: {
      // Levels above 9 take minutes on the compiler.
      [constants.BROTLI_PARAM_QUALITY]: 9,
      [constants.BROTLI_PARAM_LGWIN]: constants.BROTLI_MAX_WINDOW_BITS,
      [constants.BROTLI_PARAM_SIZE_HINT]: original.length,
    },
  });
  if (copy.length > limit) {
    throw new Error(`${name} is ${copy.length} bytes after compression, over the limit of ${limit}.`);
  }
  await writeFile(`${path}.br`, copy);
  await rm(path);
  console.log(`${name}: ${original.length} bytes, stored as ${copy.length}`);
}

/** Changes a built client in place so Cloudflare accepts it. */
export async function prepareStaging(folder, limit = MAX_FILE_BYTES) {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  const sizes = await Promise.all(files.map(async (path) => ({ path, size: (await stat(path)).size })));
  await Promise.all(sizes.filter(({ size }) => size > limit).map(({ path }) => shrink(folder, path, limit)));
  await writeFile(join(folder, '_headers'), HEADERS);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  await prepareStaging(fileURLToPath(new URL('../client/build', import.meta.url)));
}
