import { compileC, compileReactorC } from './clang';
import { CompileResult } from './compilerTypes';

const INSTRUMENTER_URL = new URL('./generated/instrumenter.wasm', import.meta.url);

/** What the instrumenter's wasm exports: see instrumenter/src/ffi.rs. */
type InstrumenterExports = {
  memory: WebAssembly.Memory;
  alloc: (length: number) => number;
  instrument: (
    wasmPointer: number,
    wasmLength: number,
    sourcePointer: number,
    sourceLength: number
  ) => number;
  result_ptr: () => number;
  result_len: () => number;
  free_result: () => void;
};

const readBytes = async (url: URL) => {
  if (url.protocol === 'file:') {
    const { readFile } = await import('node:fs/promises');
    return new Uint8Array(await readFile(url));
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return new Uint8Array(await response.arrayBuffer());
};

let instrumenterLoad: Promise<InstrumenterExports> | null = null;

/** Loads the instrumenter once. A failed load can be tried again. */
export const loadInstrumenter = () => {
  instrumenterLoad ??= readBytes(INSTRUMENTER_URL)
    .then((bytes) => WebAssembly.instantiate(bytes, {}))
    .then(({ instance }) => instance.exports as unknown as InstrumenterExports)
    .catch((error) => {
      instrumenterLoad = null;
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `The instrumenter could not be loaded (run "pnpm run instrumenter" to build it): ${reason}`
      );
    });
  return instrumenterLoad;
};

export const instrumentProgram = async (
  wasm: Uint8Array<ArrayBuffer>,
  source: string
): Promise<Uint8Array<ArrayBuffer>> => {
  const instrumenter = await loadInstrumenter();
  const sourceBytes = new TextEncoder().encode(source);
  const wasmInput = instrumenter.alloc(wasm.length);
  const sourceInput = instrumenter.alloc(sourceBytes.length);
  // Copy after both allocs: the second may have grown memory.
  const { buffer } = instrumenter.memory;
  new Uint8Array(buffer, wasmInput, wasm.length).set(wasm);
  new Uint8Array(buffer, sourceInput, sourceBytes.length).set(sourceBytes);
  const status = instrumenter.instrument(wasmInput, wasm.length, sourceInput, sourceBytes.length);
  // Read after the call: the instrumenter's memory may have grown.
  const output = new Uint8Array(
    instrumenter.memory.buffer,
    instrumenter.result_ptr(),
    instrumenter.result_len()
  ).slice();
  instrumenter.free_result();
  if (status !== 0) {
    throw new Error(`The instrumenter failed: ${new TextDecoder().decode(output)}`);
  }
  return output;
};

const instrumentCompiled = async (
  compiled: CompileResult,
  source: string
): Promise<CompileResult> => {
  if (!compiled.ok) return compiled;
  try {
    return { ok: true, wasm: await instrumentProgram(compiled.wasm, source) };
  } catch (error) {
    return { ok: false, errors: error instanceof Error ? error.message : String(error) };
  }
};

export const compileAndInstrument = async (
  fileName: string,
  source: string
): Promise<CompileResult> => instrumentCompiled(await compileC(fileName, source), source);

// The instrumenter checks the annotations properly; this only finds the names.
const SESSION_FUNCTION = /^[ \t]*\/\/@structs[ \t]+(?:op|start)[ \t]*\([ \t]*([A-Za-z_]\w*)/gm;

/**
 * Compiles annotated C without a main to instrumented wasm for openSession:
 * every function an `op` or `start` annotation names is exported.
 */
export const compileSession = async (fileName: string, source: string): Promise<CompileResult> => {
  const functions = [...source.matchAll(SESSION_FUNCTION)].map(([, name]) => name);
  return instrumentCompiled(await compileReactorC(fileName, source, functions), source);
};
