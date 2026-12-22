import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import type { Plugin } from 'vite';

const QUERY = '?session';

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

/**
 * Compiles a C file imported as `file.c?session` with compileSession, and
 * gives the instrumented wasm as the module's default export. A file that
 * doesn't compile fails the build or the import with the compiler's message.
 */
export const sessionPlugin = (): Plugin => ({
  name: 'structs-session',
  async load(id) {
    if (!id.endsWith(`.c${QUERY}`)) return null;
    const file = id.slice(0, -QUERY.length);
    this.addWatchFile(file);
    const source = await readFile(file, 'utf8');
    const { compileSession } = await import('./instrumenter');
    const result = await compileSession(basename(file), source);
    if (!result.ok) this.error(`${file} could not be compiled for a session:\n${result.errors}`);
    return `export default Uint8Array.from(atob(${JSON.stringify(base64(result.wasm))}), (c) => c.charCodeAt(0));\n`;
  },
});
