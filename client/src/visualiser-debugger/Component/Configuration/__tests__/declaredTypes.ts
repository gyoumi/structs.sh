import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, vi } from 'vitest';
import { record } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';

/** The struct types of the C program `source`, as the debugger is told of them after compiling and running it. */
export const declaredTypes = async (name: string, source: string): Promise<TypeDeclaration[]> =>
  (await record(name, source)).types;

/**
 * Lets a test file in jsdom compile C. There the instrumenter's URL is on the page's server, which
 * isn't running, so `fetch` reads it from client/ instead.
 */
export const compileInJsdom = () => {
  beforeAll(() => {
    const readFromClient = async (url: URL) =>
      new Response(await readFile(join(process.cwd(), url.pathname)));
    vi.stubGlobal('fetch', readFromClient);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });
};
