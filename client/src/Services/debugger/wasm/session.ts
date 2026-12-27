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
import { readArrayFromRoot, resolveArrayLayout } from './sessionArray';
import { formatAddress } from './values';
import { readVisualSection, type VisualParam, type VisualSection } from './visualSection';

const PAGE_BYTES = 65_536;

/** Not at its end, so an operation that reads input stops rather than reading nothing. */
const NO_INPUT = { text: '', eof: false };

export type OperationEnd = { returned: true } | Exclude<StoppedEnd, { waitingForInput: true }>;

export type OperationRun = {
  /** What the user gave, in order, as the C function got it. */
  arguments: number[];
  /** What the debugger would record for the call, from the operation at depth 0. */
  steps: Step[];
  outputBeforeFirstStep: string;
  end: OperationEnd;
  /** The root after the call, as `Session.root` gives it. */
  root: string | null;
  /** Present on sessions with an `array` annotation: the array's elements after the call. */
  array?: number[];
};

/** The structure as it was: restoring it gives the same recordings, addresses included. */
export type SessionSnapshot = {
  readonly memory: Uint8Array;
  readonly allocations: readonly [number, number][];
  readonly root: number;
};

export type Session = {
  visual: VisualSection;
  /**
   * The structure's root, as its key in a step's `heap`. Null when a tree is
   * empty; the root a `start` function made is never null.
   */
  root(): string | null;
  /** The live array's current elements, or null when the program has no `array` annotation. */
  array(): number[] | null;
  /**
   * Runs one operation on the structure and records it. A call that doesn't return
   * changes nothing. Throws, without running anything, for a function that
   * isn't an operation or the wrong number of arguments.
   */
  call(operation: string, ...args: number[]): OperationRun;
  /**
   * Runs one operation like `call`, but records nothing. The structure, the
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
 * Opens a program compiled by compileSession, with an empty structure. With a
 * `start` annotation, that function makes the root, which then stays the same.
 * Without one, the root starts as NULL, and an operation returns the new root,
 * or nothing if the root can't change.
 */
export const openSession = (
  wasm: Uint8Array<ArrayBuffer>,
  {
    statementLimit = STATEMENT_LIMIT,
    timeLimitMs = TIME_LIMIT_MS,
    sizeLimit = RECORDING_SIZE_LIMIT_BYTES,
  }: Partial<Limits> = {}
): Session => {
  const limits = { statementLimit, timeLimitMs, sizeLimit };
  const module = new WebAssembly.Module(wasm);
  const visual = readVisualSection(module);
  if (!visual) throw new Error('The program has no structs.visual section to open a session on.');
  const debug = readDebugSection(module);
  const arrayLayout = visual.array ? resolveArrayLayout(debug, visual.array) : null;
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

  visual.operations.forEach(({ function: name, params }) => {
    const exported = live.exports[name];
    if (typeof exported !== 'function') {
      throw new Error(`The operation's function ${name} isn't exported by the program.`);
    }
    if (exported.length !== params.length) {
      throw new Error(
        `The operation's function ${name} takes ${exported.length} parameters, ` +
          `but its annotation describes ${params.length}.`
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

  const readLiveArray = (view: DataView = new DataView(live.memory.buffer)) => {
    if (!arrayLayout) return null;
    return readArrayFromRoot(
      arrayLayout,
      debug.types,
      view,
      live.allocations.allocationOf,
      live.root
    );
  };

  type Operation = { run: (...params: number[]) => unknown; params: VisualParam[] };

  const operationNamed = (operation: string, args: number[]): Operation => {
    const op = visual.operations.find(({ function: name }) => name === operation);
    if (!op) throw new Error(`${operation} isn't one of the program's operations.`);
    if (args.length !== op.arguments.length) {
      throw new Error(
        `${operation} takes ${op.arguments.length} argument(s), but was given ${args.length}.`
      );
    }
    return { run: live.exports[operation] as Operation['run'], params: op.params };
  };

  const runTraced = (run: () => void, tracer: Tracer): OperationEnd => {
    const before = snapshot();
    const { stoppedBy, ...options } = tracer;
    try {
      host.run({ ...options, input: NO_INPUT }, run);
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

  const unrecorded = (): Tracer => ({
    ...createCounter(live.allocations, limits),
    ...ignoreOutput,
  });

  const callParams = (params: VisualParam[], args: number[]): number[] => {
    const current = params.some((param) => param === 'data' || param === 'size')
      ? readLiveArray()
      : null;
    let argIndex = 0;
    return params.map((param) => {
      switch (param) {
        case 'root':
          return live.root;
        case 'data':
          return current?.dataAddr ?? 0;
        case 'size':
          return current?.size ?? 0;
        case 'int': {
          const value = args[argIndex];
          argIndex += 1;
          return value;
        }
        default: {
          const exhaustive: never = param;
          throw new Error(`Unsupported parameter kind: ${String(exhaustive)}`);
        }
      }
    });
  };

  const runOperation = ({ run, params }: Operation, args: number[], tracer: Tracer) =>
    runTraced(() => {
      const returned = run(...callParams(params, args));
      if (visual.start === null && typeof returned === 'number') live.root = unsigned(returned);
    }, tracer);

  const startRoot = (name: string) => {
    const start = live.exports[name];
    if (typeof start !== 'function') {
      throw new Error(`The start function ${name} isn't exported by the program.`);
    }
    if (start.length !== 0) {
      throw new Error(`The start function ${name} takes ${start.length} parameter(s), not none.`);
    }
    let root: unknown;
    const end = runTraced(() => {
      root = start();
    }, unrecorded());
    if (!('returned' in end)) {
      throw new Error(`The start function ${name} didn't return: ${JSON.stringify(end)}`);
    }
    if (typeof root !== 'number') {
      throw new Error(`The start function ${name} doesn't return the root.`);
    }
    if (root === 0) throw new Error(`The start function ${name} returned NULL.`);
    const address = unsigned(root);
    if (live.allocations.allocationOf(address)?.start !== address) {
      throw new Error(`The start function ${name} didn't return memory it allocated.`);
    }
    return address;
  };

  if (visual.start !== null) live.root = startRoot(visual.start);

  return {
    visual,
    root: rootKey,
    array: () => readLiveArray()?.values ?? null,
    call(operation, ...args) {
      const named = operationNamed(operation, args);
      const arraySource = arrayLayout
        ? {
            read: (view: DataView) =>
              readArrayFromRoot(
                arrayLayout,
                debug.types,
                view,
                live.allocations.allocationOf,
                live.root
              ),
          }
        : undefined;
      const recorder = createRecorder(debug, live.allocations, limits, { arraySource });
      const end = runOperation(named, args, recorder);
      const afterArray = readLiveArray();
      return {
        arguments: [...Int32Array.from(args)],
        steps: recorder.steps,
        outputBeforeFirstStep: recorder.outputBeforeFirstStep(),
        end,
        root: rootKey(),
        ...(afterArray ? { array: afterArray.values } : {}),
      };
    },
    apply(operation, ...args) {
      return runOperation(operationNamed(operation, args), args, unrecorded());
    },
    snapshot,
    restore,
  };
};
