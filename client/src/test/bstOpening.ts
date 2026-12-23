import { vi } from 'vitest';
import bst from '@/visualiser-src/binary-search-tree-visualiser/c/bst.c?session';

// Holds back the opening of bst.c, so a test can see c/bstProgram.ts while it
// opens, fail it, and let it open. Only the boundary is replaced:
// WebAssembly.compile, for bst.c's bytes alone. Everything else, bstProgram
// included, is the real code. A test using it imports bstProgram (and anything
// that imports it) afresh, after vi.resetModules(), so the module opens again
// under the hold and other tests keep the one that opened normally.

const isBst = (bytes: unknown) => {
  const view =
    bytes instanceof Uint8Array
      ? bytes
      : bytes instanceof ArrayBuffer
        ? new Uint8Array(bytes)
        : ArrayBuffer.isView(bytes)
          ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
          : null;
  return view !== null && view.length === bst.length && view.every((byte, i) => byte === bst[i]);
};

type Held = { open: () => void; fail: () => void };

/** Every compile of bst.c from now on waits until the test opens or fails it, in order. */
export const holdBstCompiles = () => {
  const real = WebAssembly.compile.bind(WebAssembly);
  const held: Held[] = [];
  const spy = vi.spyOn(WebAssembly, 'compile').mockImplementation((bytes) => {
    if (!isBst(bytes)) return real(bytes);
    return new Promise<WebAssembly.Module>((resolve, reject) => {
      held.push({
        open: () => resolve(real(bytes)),
        fail: () => reject(new Error('The test made compiling bst.c fail.')),
      });
    });
  });
  const nth = (attempt: number) => {
    const found = held[attempt - 1];
    if (!found) {
      throw new Error(
        `bst.c was compiled ${held.length} time(s), so there is no attempt ${attempt} to finish: does c/bstProgram.ts open bst.c with openSession (WebAssembly.compile)?`
      );
    }
    return found;
  };
  return {
    /** How many times bst.c has started compiling. */
    compiles: () => held.length,
    /** Lets compile number `attempt` (from 1) finish. */
    open: (attempt: number) => nth(attempt).open(),
    /** Makes compile number `attempt` (from 1) fail. */
    fail: (attempt: number) => nth(attempt).fail(),
    release: () => spy.mockRestore(),
  };
};

/** c/bstProgram.ts, imported afresh, so it starts opening now. */
export const freshBstProgram = async () => {
  vi.resetModules();
  return import('@/visualiser-src/binary-search-tree-visualiser/c/bstProgram');
};
