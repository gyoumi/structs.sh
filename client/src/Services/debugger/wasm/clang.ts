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

/**
 * An object file to link beside the program, compiled the first time it's
 * needed and without -g, so the instrumenter and the debugger don't take it for
 * part of the program. A failed compile can be tried again.
 */
const helperObject = (what: string, source: string) => {
  let compile: Promise<Uint8Array> | null = null;
  return () => {
    compile ??= runClang(['-O2', '-c', '-x', 'c', 'helper.c'], { 'helper.c': source }, 'helper.o')
      .then((result) => {
        if (!result.ok) throw new Error(result.errors);
        if (!(result.wasm instanceof Uint8Array)) throw new Error('clang left no object file');
        return result.wasm;
      })
      .catch((error) => {
        compile = null;
        throw new Error(`The ${what} helper could not be compiled: ${error}`);
      });
    return compile;
  };
};

/**
 * C says a line-buffered stream's pending text goes out when a read has to
 * fetch more input (C11 7.21.3p3), so a prompt without a newline shows before
 * its answer. This C library doesn't do that, so the linker sends its reads
 * through here. Doing it on every read, and not only when the program waits,
 * keeps each step's output the same when more input records the run again.
 */
const flushBeforeRead = helperObject(
  'input',
  `
#include <stdio.h>
#include <stdio_ext.h>
size_t __real___stdio_read(FILE *stream, unsigned char *buffer, size_t length);
size_t __wrap___stdio_read(FILE *stream, unsigned char *buffer, size_t length) {
  if (__flbf(stdout)) fflush(stdout);
  return __real___stdio_read(stream, buffer, length);
}
`
);

const unbufferedStdout = helperObject(
  'output',
  `
#include <stdio.h>
__attribute__((constructor)) static void unbuffered_stdout(void) {
  setvbuf(stdout, NULL, _IONBF, 0);
}
`
);

/**
 * The arguments and files that compile `source` with the helper object linked in.
 * -x c compiles the file as C whatever its name ends in. clang reads a name
 * like "-main.c" as an option even after --, so it gets a ./ path.
 */
const withHelper = (fileName: string, source: string, helper: Uint8Array) => {
  // Longer than the program's own name, so it can't be the same.
  const helperPath = `helper-${fileName}.o`;
  return {
    args: ['-x', 'c', inputPath(fileName), '-x', 'none', helperPath],
    files: { [fileName]: source, [helperPath]: helper },
  };
};

export const compileC = async (fileName: string, source: string): Promise<CompileResult> => {
  const { args, files } = withHelper(fileName, source, await flushBeforeRead());
  return runClang(
    [
      '-g',
      '-O0',
      // Otherwise clang builds a local struct that's returned in the caller's
      // memory, and its debug info doesn't always say where that is.
      '-fno-elide-constructors',
      // 1 MiB: the default 64 KiB is too little for programs that return large
      // structs, as -fno-elide-constructors keeps a second copy on the stack.
      '-Wl,-z,stack-size=1048576',
      '-Wl,--wrap=__stdio_read',
      ...args,
    ],
    files,
    OUTPUT
  );
};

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
  const { args, files } = withHelper(fileName, source, await unbufferedStdout());
  return runClang(
    [
      '-g',
      '-O0',
      '-mexec-model=reactor',
      '-Wl,--no-gc-sections',
      ...functions.map((name) => `-Wl,--export-if-defined=${name}`),
      ...args,
    ],
    files,
    OUTPUT
  );
};
