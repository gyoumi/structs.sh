import { compileC, compileReactorC } from './clang';
import { CompileResult } from './compilerTypes';
import { staticScopes } from './staticScopes';

const INSTRUMENTER_URL = new URL('./generated/instrumenter.wasm', import.meta.url);

/** What the instrumenter's wasm exports: see instrumenter/src/ffi.rs. */
type InstrumenterExports = {
  memory: WebAssembly.Memory;
  alloc: (length: number) => number;
  instrument: (pointer: number, length: number, wasmLength: number, sourceLength: number) => number;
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
  const scopes = staticScopes(source);
  const length = wasm.length + sourceBytes.length + scopes.length;
  const input = instrumenter.alloc(length);
  const bytes = new Uint8Array(instrumenter.memory.buffer, input, length);
  bytes.set(wasm);
  bytes.set(sourceBytes, wasm.length);
  bytes.set(scopes, wasm.length + sourceBytes.length);
  const status = instrumenter.instrument(input, length, wasm.length, sourceBytes.length);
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
const SESSION_FUNCTION = /^\s*\/\/@structs[ \t]+(?:op|start)[ \t]*\([ \t]*([A-Za-z_]\w*)/gm;

/**
 * Compiles annotated C without a main to instrumented wasm for openSession:
 * every function an `op` or `start` annotation names is exported.
 */
export const compileSession = async (fileName: string, source: string): Promise<CompileResult> => {
  const functions = [...source.matchAll(SESSION_FUNCTION)].map(([, name]) => name);
  return instrumentCompiled(await compileReactorC(fileName, source, functions), source);
};
