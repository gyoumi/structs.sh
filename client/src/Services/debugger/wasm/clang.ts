import { commands, Exit } from '@yowasp/clang';
import { CompileResult } from './compilerTypes';

const OUTPUT = 'program.wasm';

const inputPath = (fileName: string) => (fileName.startsWith('-') ? `./${fileName}` : fileName);

let clangLoad: Promise<void> | null = null;

/**
 * Downloads and prepares clang, once: later calls share the same load, so
 * a compile that starts while the compiler is still loading doesn't download
 * it again. onProgress (bytes done, bytes in total) only hears from the call
 * that started the load. A failed load can be tried again.
 */
export const loadClang = (onProgress: (done: number, total: number) => void = () => {}) => {
  clangLoad ??= Promise.resolve(
    commands.clang(undefined, undefined, {
      fetchProgress: ({ doneLength, totalLength }) => onProgress(doneLength, totalLength),
    })
  ).then(
    () => {},
    (error) => {
      clangLoad = null;
      throw error;
    }
  );
  return clangLoad;
};

type ClangFiles = Record<string, string | Uint8Array>;

const runClang = async (
  args: string[],
  files: ClangFiles,
  output: string
): Promise<CompileResult> => {
  await loadClang();
  const decoder = new TextDecoder();
  let errors = '';

  try {
    const produced = await commands.clang(
      ['-fno-color-diagnostics', '-o', output, ...args],
      files,
      {
        stderr: (bytes) => {
          errors += decoder.decode(bytes ?? undefined, { stream: bytes !== null });
        },
      }
    );
    return { ok: true, wasm: produced?.[output] as Uint8Array<ArrayBuffer> };
  } catch (error) {
    if (error instanceof Exit) return { ok: false, errors };
    throw error;
  }
};

// -x c compiles the file as C whatever its name ends in. clang reads a name
// like "-main.c" as an option even after --, so it gets a ./ path.
const sourceArgs = (fileName: string) => ['-x', 'c', inputPath(fileName)];

export const compileC = (fileName: string, source: string): Promise<CompileResult> =>
  runClang(['-g', '-O0', ...sourceArgs(fileName)], { [fileName]: source }, OUTPUT);

const UNBUFFERED_SOURCE = 'structs-unbuffered-stdout.c';
const UNBUFFERED_OBJECT = 'structs-unbuffered-stdout.o';

// Without -g, so the instrumenter leaves it alone.
const unbufferedStdout = () =>
  runClang(
    ['-c', '-O2', '-x', 'c', UNBUFFERED_SOURCE],
    {
      [UNBUFFERED_SOURCE]: `#include <stdio.h>
__attribute__((constructor)) static void unbuffered_stdout(void) {
    setvbuf(stdout, NULL, _IONBF, 0);
}
`,
    },
    UNBUFFERED_OBJECT
  ).then((result) => {
    if (!result.ok) throw new Error(result.errors);
    return result.wasm;
  });

let unbufferedObject: Promise<Uint8Array> | null = null;

/**
 * Compiles C without a main as a WASI reactor that exports `functions` where
 * the source defines them, with stdout unbuffered. The linker keeps functions
 * nothing uses, so the instrumenter can still check the annotations when a
 * mistake in one leaves nothing exported.
 */
export const compileReactorC = async (
  fileName: string,
  source: string,
  functions: string[]
): Promise<CompileResult> => {
  unbufferedObject ??= unbufferedStdout().catch((error) => {
    unbufferedObject = null;
    throw error;
  });
  const object = await unbufferedObject;
  return runClang(
    [
      '-g',
      '-O0',
      '-mexec-model=reactor',
      '-Wl,--no-gc-sections',
      ...functions.map((name) => `-Wl,--export-if-defined=${name}`),
      ...sourceArgs(fileName),
      '-x',
      'none',
      UNBUFFERED_OBJECT,
    ],
    { [fileName]: source, [UNBUFFERED_OBJECT]: object },
    OUTPUT
  );
};
