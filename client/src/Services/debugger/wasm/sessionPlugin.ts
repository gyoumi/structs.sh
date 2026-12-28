import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vitest/config';

const QUERY = '?session';

const INSTRUMENTER = fileURLToPath(new URL('./generated/instrumenter.wasm', import.meta.url));

const isSession = (id: string) => id.endsWith(`.c${QUERY}`);

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

/**
 * What Vitest adds to a module's key in its cache, which it keeps between runs. Compiled C
 * depends on the instrumenter, which Vitest can't see. False: don't cache the module.
 */
export const sessionCacheKey = (id: string, instrumenter: string): string | false | null => {
  if (!isSession(id)) return null;
  if (!existsSync(instrumenter)) return false;
  return createHash('sha256').update(readFileSync(instrumenter)).digest('hex');
};

/**
 * Compiles a C file imported as `file.c?session` with compileSession, and
 * gives the instrumented wasm as the module's default export. A file that
 * doesn't compile fails the build or the import with the compiler's message.
 */
export const sessionPlugin = (): Plugin => ({
  name: 'structs-session',
  configureVitest({ defineCacheKeyGenerator }) {
    // The process keeps the instrumenter it loads. Once another is seen in watch mode, or none,
    // compiled C can come from either, so it isn't cached again.
    let first: string | false | null = null;
    defineCacheKeyGenerator(({ id }) => {
      const key = sessionCacheKey(id, INSTRUMENTER);
      if (key === null) return null;
      first ??= key;
      if (key !== first) first = false;
      return first;
    });
  },
  async load(id) {
    if (!isSession(id)) return null;
    const file = id.slice(0, -QUERY.length);
    this.addWatchFile(file);
    const source = await readFile(file, 'utf8');
    const { compileSession } = await import('./instrumenter');
    const result = await compileSession(basename(file), source);
    if (!result.ok) this.error(`${file} could not be compiled for a session:\n${result.errors}`);
    return `export default Uint8Array.from(atob(${JSON.stringify(base64(result.wasm))}), (c) => c.charCodeAt(0));\n`;
  },
});
