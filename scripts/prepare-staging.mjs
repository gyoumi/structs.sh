#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { readdirSync, realpathSync } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, brotliDecompress, constants } from 'node:zlib';

const compress = promisify(brotliCompress);
const decompress = promisify(brotliDecompress);

/** Cloudflare refuses an upload that contains a larger file. */
const MAX_FILE_BYTES = 25 * 1024 * 1024;

// Quality 11 takes minutes on the compiler, so results are kept between runs.
const QUALITY = 11;
const CACHE_FOLDER = fileURLToPath(new URL('../.cache/brotli', import.meta.url));

const HEADERS = `/*
  X-Robots-Tag: noindex
/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;

const nameIn = (folder, path) => relative(folder, path).replace(/\\/g, '/');

const unpacksTo = (copy, original) =>
  decompress(copy).then(
    (unpacked) => unpacked.equals(original),
    () => false
  );

/** Compresses original, or reuses an earlier result that still unpacks to it. */
async function compressCached(original, cacheFolder) {
  const hash = createHash('sha256').update(original).digest('hex');
  const cached = join(cacheFolder, `${hash}-q${QUALITY}.br`);
  const earlier = await readFile(cached).catch(() => null);
  if (earlier && (await unpacksTo(earlier, original))) return { copy: earlier, reused: true };

  const copy = await compress(original, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: QUALITY,
      [constants.BROTLI_PARAM_LGWIN]: constants.BROTLI_MAX_WINDOW_BITS,
      [constants.BROTLI_PARAM_SIZE_HINT]: original.length,
    },
  });
  await mkdir(cacheFolder, { recursive: true });
  const temp = `${cached}.${process.pid}-${randomUUID()}.tmp`;
  await writeFile(temp, copy);
  await rename(temp, cached);
  return { copy, reused: false };
}

async function shrink(folder, path, limit, cacheFolder) {
  const name = nameIn(folder, path);
  if (!name.startsWith('assets/')) {
    throw new Error(`${name} is over ${limit} bytes, and staging/worker.mjs only unpacks files in assets/.`);
  }
  const original = await readFile(path);
  const { copy, reused } = await compressCached(original, cacheFolder);
  if (copy.length > limit) {
    throw new Error(`${name} is ${copy.length} bytes after compression, over the limit of ${limit}.`);
  }
  await writeFile(`${path}.br`, copy);
  await rm(path);
  console.log(`${name}: ${original.length} bytes, stored as ${copy.length}${reused ? ' (cached)' : ''}`);
}

/** Changes a built client in place so Cloudflare accepts it. */
export async function prepareStaging(folder, { limit = MAX_FILE_BYTES, cacheFolder = CACHE_FOLDER } = {}) {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  const sizes = await Promise.all(files.map(async (path) => ({ path, size: (await stat(path)).size })));
  // Cloudflare doesn't compress .tar files itself, so they are compressed at any size.
  const needed = ({ path, size }) =>
    size > limit || (nameIn(folder, path).startsWith('assets/') && path.endsWith('.tar'));
  await Promise.all(sizes.filter(needed).map(({ path }) => shrink(folder, path, limit, cacheFolder)));
  await writeFile(join(folder, '_headers'), HEADERS);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  await prepareStaging(fileURLToPath(new URL('../client/build', import.meta.url)));
}
