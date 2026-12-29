// WASI preview 1 error numbers, from wasi_snapshot_preview1's errno type.
const SUCCESS = 0;
const BADF = 8;
const NOSYS = 52;
const SPIPE = 70;

const STDIN = 0;
const STDOUT = 1;
const STDERR = 2;

const FILETYPE_CHARACTER_DEVICE = 2;
// The fd_read (bit 1) and fd_write (bit 6) rights, and not fd_seek or fd_tell.
const STDIO_RIGHTS = 0x42n;

// wasi_snapshot_preview1's clock ids.
const CLOCK_REALTIME = 0;

const NEWLINE = 0x0a;

// crypto.getRandomValues fills at most this many bytes per call.
const MAX_RANDOM_BYTES = 65_536;

/**
 * What an instrumented program reports as it runs (see instrumenter/src/lib.rs):
 * entering one of the program's functions, starting a statement, and
 * returning. `function` and `statement` index the program's `structs.debug`
 * section, and `frameBase` is where most of the current call's variables are
 * found.
 */
export type TraceEvent =
  | { type: 'enter'; function: number }
  /** Before a `line`: a wasm local that holds the address of a variable there. */
  | { type: 'local'; index: number; value: number }
  | { type: 'line'; statement: number; frameBase: number }
  | { type: 'exit' }
  /** The C library's malloc, calloc, realloc and free. */
  | { type: 'allocated'; pointer: number; size: number }
  | { type: 'freed'; pointer: number }
  | { type: 'reallocated'; old: number; pointer: number; size: number }
  /**
   * Each load and memory.copy the program's own functions make, after its
   * NULL check: where the read starts, unsigned.
   */
  | { type: 'read'; address: number }
  /**
   * Each store, memory.copy and memory.fill outside the stack, the C
   * library's too, before it's made, and all that calloc allocates. Also what
   * this host writes for fd_read and random_get, on the stack or not. Both
   * numbers are unsigned.
   */
  | { type: 'written'; address: number; size: number };

export const NULL_DEREFERENCE_MESSAGE = 'NULL pointer dereference';

export type RunOptions = {
  /** Called with stdout and stderr text as the program writes it. */
  onOutput: (text: string) => void;
  /**
   * Called as an instrumented program runs, with the program's memory to read
   * its variables from. It may throw to stop the program; runWasi then
   * rejects with that error.
   */
  onTrace?: (event: TraceEvent, memory: () => DataView) => void;
  /**
   * What the program reads from stdin: the text typed so far, and whether
   * end-of-file has been sent. Reading past the text before then throws
   * WAITING_FOR_INPUT. Without it, stdin is empty and at its end.
   */
  input?: { text: string; eof: boolean };
};

export const WAITING_FOR_INPUT = new Error('The program is waiting for input.');

export class ProcExit {
  constructor(readonly code: number) {}
}

/** wasm passes addresses and sizes as signed 32-bit numbers. */
const unsigned = (value: number) => (value < 0 ? value + 2 ** 32 : value);

const isStdio = (fd: number) => fd === STDIN || fd === STDOUT || fd === STDERR;

type HostRun =
  | { status: 'idle' }
  | {
      status: 'running';
      onOutput: RunOptions['onOutput'];
      onTrace: RunOptions['onTrace'];
      eof: boolean;
      stdin: Uint8Array;
      stdinRead: number;
      decoders: Map<number, TextDecoder>;
    };

/**
 * The imports a WASI program compiled by compileC needs, for any number of
 * instances of `module` and any number of runs. stdout and stderr stream
 * through each run's onOutput, and there are no arguments, environment
 * variables or files.
 */
export const createWasiHost = (module: WebAssembly.Module) => {
  let memory: WebAssembly.Memory | undefined;
  let run: HostRun = { status: 'idle' };
  const running = () => {
    if (run.status === 'idle') throw new Error('The program ran outside a run.');
    return run;
  };
  // Memory can grow while the program runs, which replaces its buffer, so
  // look it up on every call.
  const view = () => new DataView(memory!.buffer);
  const bytes = (pointer: number, length: number) =>
    new Uint8Array(memory!.buffer, pointer, length);

  const trace = (event: TraceEvent) => running().onTrace?.(event, view);
  const reportWritten = (address: number, size: number) =>
    trace({ type: 'written', address: unsigned(address), size: unsigned(size) });

  const endOfLineSoRerunsReadAlike = ({ stdin, stdinRead }: ReturnType<typeof running>) => {
    const newline = stdin.indexOf(NEWLINE, stdinRead);
    return newline === -1 ? stdin.length : newline + 1;
  };

  const writeEmptyList = (countPointer: number, sizePointer: number) => {
    view().setUint32(countPointer, 0, true);
    view().setUint32(sizePointer, 0, true);
    return SUCCESS;
  };

  const wasi: Record<string, (...args: never[]) => number> = {
    fd_write(fd: number, iovs: number, iovsLength: number, writtenPointer: number) {
      const { decoders, onOutput } = running();
      const decoder = decoders.get(fd);
      if (!decoder) return BADF;
      let written = 0;
      let text = '';
      for (let i = 0; i < iovsLength; i++) {
        const pointer = view().getUint32(iovs + i * 8, true);
        const length = view().getUint32(iovs + i * 8 + 4, true);
        text += decoder.decode(bytes(pointer, length), { stream: true });
        written += length;
      }
      if (text) onOutput(text);
      view().setUint32(writtenPointer, written, true);
      return SUCCESS;
    },
    fd_read(fd: number, iovs: number, iovsLength: number, readPointer: number) {
      if (fd !== STDIN) return BADF;
      const input = running();
      const { stdin } = input;
      let wanted = 0;
      for (let i = 0; i < iovsLength; i++) wanted += view().getUint32(iovs + i * 8 + 4, true);
      if (wanted > 0 && input.stdinRead === stdin.length && !input.eof) throw WAITING_FOR_INPUT;
      const lineEnd = endOfLineSoRerunsReadAlike(input);
      let read = 0;
      for (let i = 0; i < iovsLength && input.stdinRead < lineEnd; i++) {
        const pointer = view().getUint32(iovs + i * 8, true);
        const length = view().getUint32(iovs + i * 8 + 4, true);
        const chunk = stdin.subarray(input.stdinRead, Math.min(input.stdinRead + length, lineEnd));
        reportWritten(pointer, chunk.length);
        bytes(pointer, chunk.length).set(chunk);
        input.stdinRead += chunk.length;
        read += chunk.length;
      }
      // Nothing read means end-of-file.
      view().setUint32(readPointer, read, true);
      return SUCCESS;
    },
    // Describe stdin, stdout and stderr as an unseekable character device:
    // libc then treats them as a terminal and line-buffers stdout, so output
    // arrives as each line is printed, in order with stderr.
    fd_fdstat_get(fd: number, statPointer: number) {
      if (!isStdio(fd)) return BADF;
      const stat = view();
      stat.setUint8(statPointer, FILETYPE_CHARACTER_DEVICE);
      stat.setUint16(statPointer + 2, 0, true);
      stat.setBigUint64(statPointer + 8, STDIO_RIGHTS, true);
      stat.setBigUint64(statPointer + 16, 0n, true);
      return SUCCESS;
    },
    fd_seek: (fd: number) => (isStdio(fd) ? SPIPE : BADF),
    fd_close: (fd: number) => (isStdio(fd) ? SUCCESS : BADF),
    // No preopened directories, so there are no files to open.
    fd_prestat_get: () => BADF,
    proc_exit(code: number) {
      throw new ProcExit(code);
    },
    args_sizes_get: writeEmptyList,
    args_get: () => SUCCESS,
    environ_sizes_get: writeEmptyList,
    environ_get: () => SUCCESS,
    clock_time_get(id: number, _precision: bigint, timePointer: number) {
      const milliseconds = id === CLOCK_REALTIME ? Date.now() : performance.now();
      view().setBigUint64(timePointer, BigInt(Math.round(milliseconds * 1e6)), true);
      return SUCCESS;
    },
    random_get(pointer: number, length: number) {
      reportWritten(pointer, length);
      for (let offset = 0; offset < length; offset += MAX_RANDOM_BYTES) {
        crypto.getRandomValues(
          bytes(pointer + offset, Math.min(MAX_RANDOM_BYTES, length - offset))
        );
      }
      return SUCCESS;
    },
  };

  // Anything else the program imports, such as path_open, reports that it
  // isn't supported rather than failing to instantiate.
  WebAssembly.Module.imports(module)
    .filter(
      ({ module: name, name: field }) => name === 'wasi_snapshot_preview1' && !(field in wasi)
    )
    .forEach(({ name: field }) => {
      wasi[field] = () => NOSYS;
    });

  const structs = {
    enter: (index: number) => trace({ type: 'enter', function: index }),
    local: (index: number, value: number) => trace({ type: 'local', index, value }),
    line: (statement: number, frameBase: number) => trace({ type: 'line', statement, frameBase }),
    exit: () => trace({ type: 'exit' }),
    allocated: (pointer: number, size: number) => trace({ type: 'allocated', pointer, size }),
    freed: (pointer: number) => trace({ type: 'freed', pointer }),
    reallocated: (old: number, pointer: number, size: number) =>
      trace({ type: 'reallocated', old, pointer, size }),
    read: (address: number) => trace({ type: 'read', address: unsigned(address) }),
    written: reportWritten,
    null: () => {
      throw new Error(NULL_DEREFERENCE_MESSAGE);
    },
  };

  return {
    imports: { wasi_snapshot_preview1: wasi, structs },
    /** The memory of the instance the next runs use. */
    useMemory(instanceMemory: WebAssembly.Memory) {
      memory = instanceMemory;
    },
    /**
     * Runs `body`, which calls into the instance, with `options` for its
     * output, trace and stdin, and returns or throws what it does.
     */
    run<T>({ onOutput, onTrace, input = { text: '', eof: true } }: RunOptions, body: () => T): T {
      // One decoder per stream, so a character split across two writes still
      // decodes.
      const decoders = new Map([
        [STDOUT, new TextDecoder()],
        [STDERR, new TextDecoder()],
      ]);
      const flushDecoders = () =>
        decoders.forEach((decoder) => {
          const rest = decoder.decode();
          if (rest) onOutput(rest);
        });
      run = {
        status: 'running',
        onOutput,
        onTrace,
        eof: input.eof,
        stdin: new TextEncoder().encode(input.text),
        stdinRead: 0,
        decoders,
      };
      try {
        const result = body();
        flushDecoders();
        return result;
      } catch (error) {
        const holdBackPartialCharacter = error === WAITING_FOR_INPUT;
        if (!holdBackPartialCharacter) flushDecoders();
        throw error;
      } finally {
        run = { status: 'idle' };
      }
    },
  };
};

/**
 * Runs a WASI program compiled by compileC to completion. stdout and stderr
 * stream through onOutput, and there are no arguments, environment variables
 * or files. Rejects with a WebAssembly.RuntimeError if the program traps.
 */
export const runWasi = async (
  wasm: Uint8Array<ArrayBuffer>,
  options: RunOptions
): Promise<{ exitCode: number }> => {
  const module = await WebAssembly.compile(wasm);
  const host = createWasiHost(module);
  const instance = await WebAssembly.instantiate(module, host.imports);
  host.useMemory(instance.exports.memory as WebAssembly.Memory);
  try {
    host.run(options, () => (instance.exports._start as () => void)());
    return { exitCode: 0 };
  } catch (error) {
    if (error instanceof ProcExit) return { exitCode: error.code };
    throw error;
  }
};
