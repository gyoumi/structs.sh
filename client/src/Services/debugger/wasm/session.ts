import { type Allocations, createAllocations } from './allocations';
import { createCounter } from './counter';
import { readDebugSection } from './debugSection';
import {
  createRecorder,
  type Limits,
  RECORDING_SIZE_LIMIT_BYTES,
  STATEMENT_LIMIT,
  type Step,
  type StoppedEnd,
  TIME_LIMIT_MS,
} from './recorder';
import { createWasiHost, ProcExit, type RunOptions } from './run';
import { formatAddress } from './values';
import { readVisualSection, type VisualSection } from './visualSection';

const PAGE_BYTES = 65_536;

/** Not at its end, so an operation that reads input stops rather than reading nothing. */
const NO_INPUT = { text: '', eof: false };

export type OperationEnd = { returned: true } | Exclude<StoppedEnd, { waitingForInput: true }>;

export type OperationRun = {
  /** What the debugger would record for the call, from the operation at depth 0. */
  steps: Step[];
  outputBeforeFirstStep: string;
  end: OperationEnd;
  /** The root after the call, as its key in a step's `heap`, or null when the tree is empty. */
  root: string | null;
};

/** The tree as it was: restoring it gives the same recordings, addresses included. */
export type SessionSnapshot = {
  readonly memory: Uint8Array;
  readonly allocations: readonly [number, number][];
  readonly root: number;
};

export type Session = {
  visual: VisualSection;
  /** The tree's root, as its key in a step's `heap`, or null when the tree is empty. */
  root(): string | null;
  /**
   * Runs one operation on the tree and records it. A call that doesn't return
   * changes nothing. Throws, without running anything, for a function that
   * isn't an operation or the wrong number of arguments.
   */
  call(operation: string, ...args: number[]): OperationRun;
  /**
   * Runs one operation like `call`, but records nothing. The tree, the
   * addresses and what a later `call` records are the same as after `call`.
   * The same limits and errors apply, except the recording's size, and an
   * operation that doesn't return changes nothing.
   */
  apply(operation: string, ...args: number[]): OperationEnd;
  snapshot(): SessionSnapshot;
  restore(snapshot: SessionSnapshot): void;
};

type Live = {
  exports: WebAssembly.Exports;
  memory: WebAssembly.Memory;
  allocations: Allocations;
  root: number;
};

const unsigned = (value: number) => (value < 0 ? value + 2 ** 32 : value);

/** What follows a run of an operation, and how it ended once it threw. */
type Tracer = Pick<RunOptions, 'onOutput' | 'onTrace'> & {
  stoppedBy: (error: unknown) => StoppedEnd;
};

const asOperationEnd = (end: StoppedEnd): OperationEnd =>
  'waitingForInput' in end ? { crashed: 'The operation read input, but a session has none.' } : end;

/**
 * Opens a program compiled by compileSession, with an empty tree. Each
 * operation's function takes the root and then its arguments, and returns the
 * new root, or nothing if the root can't change.
 */
export const openSession = async (
  wasm: Uint8Array<ArrayBuffer>,
  {
    statementLimit = STATEMENT_LIMIT,
    timeLimitMs = TIME_LIMIT_MS,
    sizeLimit = RECORDING_SIZE_LIMIT_BYTES,
  }: Partial<Limits> = {}
): Promise<Session> => {
  const limits = { statementLimit, timeLimitMs, sizeLimit };
  const module = await WebAssembly.compile(wasm);
  const visual = readVisualSection(module);
  if (!visual) throw new Error('The program has no structs.visual section to open a session on.');
  const debug = readDebugSection(module);
  const host = createWasiHost(module);
  const ignoreOutput = { onOutput: () => {} };

  const instantiate = (memoryBytes: Uint8Array | null) => {
    const instance = new WebAssembly.Instance(module, host.imports);
    const memory = instance.exports.memory as WebAssembly.Memory;
    if (memoryBytes) {
      const missing = memoryBytes.byteLength - memory.buffer.byteLength;
      if (missing > 0) memory.grow(missing / PAGE_BYTES);
      new Uint8Array(memory.buffer).set(memoryBytes);
    }
    host.useMemory(memory);
    if (!memoryBytes && typeof instance.exports._initialize === 'function') {
      const initialize = instance.exports._initialize as () => void;
      host.run(ignoreOutput, initialize);
    }
    return { exports: instance.exports, memory };
  };

  let live: Live = { ...instantiate(null), allocations: createAllocations(), root: 0 };

  visual.operations.forEach(({ function: name, arguments: args }) => {
    const exported = live.exports[name];
    if (typeof exported !== 'function') {
      throw new Error(`The operation's function ${name} isn't exported by the program.`);
    }
    if (exported.length !== 1 + args.length) {
      throw new Error(
        `The operation's function ${name} takes ${exported.length} parameters, ` +
          `but is given the root and ${args.length} argument(s).`
      );
    }
  });

  const snapshot = (): SessionSnapshot => ({
    memory: new Uint8Array(live.memory.buffer).slice(),
    allocations: live.allocations.entries(),
    root: live.root,
  });

  const restore = (saved: SessionSnapshot) => {
    live = {
      ...instantiate(saved.memory),
      allocations: createAllocations(saved.allocations),
      root: saved.root,
    };
  };

  const rootKey = () => (live.root === 0 ? null : formatAddress(live.root));

  type Operation = (...params: number[]) => number | undefined;

  const operationNamed = (operation: string, args: number[]) => {
    const op = visual.operations.find(({ function: name }) => name === operation);
    if (!op) throw new Error(`${operation} isn't one of the program's operations.`);
    if (args.length !== op.arguments.length) {
      throw new Error(
        `${operation} takes ${op.arguments.length} argument(s), but was given ${args.length}.`
      );
    }
    return live.exports[operation] as Operation;
  };

  const runOperation = (run: Operation, args: number[], tracer: Tracer): OperationEnd => {
    const before = snapshot();
    const { stoppedBy, ...options } = tracer;
    try {
      const returned = host.run({ ...options, input: NO_INPUT }, () => run(live.root, ...args));
      if (typeof returned === 'number') live.root = unsigned(returned);
      return { returned: true };
    } catch (error) {
      const end = asOperationEnd(
        stoppedBy(
          error instanceof ProcExit ? new Error(`The program called exit(${error.code}).`) : error
        )
      );
      restore(before);
      return end;
    }
  };

  return {
    visual,
    root: rootKey,
    call(operation, ...args) {
      const run = operationNamed(operation, args);
      const recorder = createRecorder(debug, live.allocations, limits);
      const end = runOperation(run, args, recorder);
      return {
        steps: recorder.steps,
        outputBeforeFirstStep: recorder.outputBeforeFirstStep(),
        end,
        root: rootKey(),
      };
    },
    apply(operation, ...args) {
      const run = operationNamed(operation, args);
      return runOperation(run, args, {
        ...createCounter(live.allocations, limits),
        ...ignoreOutput,
      });
    },
    snapshot,
    restore,
  };
};
