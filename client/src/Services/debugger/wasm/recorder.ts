import type { Allocations } from './allocations';
import {
  type ArraySnapshot,
  type ArraySource,
  type ArrayStepTracker,
  createArrayRecorder,
  type StepArray,
} from './arrayRecorder';
import { createStatementLimits, endOf, LimitReached, trackAllocation, unsigned } from './counter';
import { createHeapSharing } from './heapSharing';
import { createOutputLimit } from './outputLimit';
import { createRememberedStructs } from './rememberedStructs';
import { TraceEvent, WAITING_FOR_INPUT } from './run';
import type { DebugSection } from './debugSection';
import { HeapEntry, readHeap } from './heap';
import { createTypeTable } from './typeTable';
import { formatAddress } from './values';
import { LocatedVariable, locateVariables, readVariables, Variable } from './variables';
import { createWrittenMemory } from './writtenMemory';

/**
 * How many statements a program may run before it is stopped. Repeats that
 * don't become steps count too, so a loop that only repeats one line still stops.
 */
export const STATEMENT_LIMIT = 100_000;
export const TIME_LIMIT_MS = 10_000;
/** Roughly how many bytes of snapshots a recording may hold, measured as JSON. */
export const RECORDING_SIZE_LIMIT_BYTES = 50_000_000;

export type Limits = { statementLimit: number; timeLimitMs: number; sizeLimit: number };
export type { ArraySnapshot, ArraySource, StepArray };

export type Step = {
  /** The C name of the function it's in. */
  function: string;
  line: number;
  /** 0 in the function the run starts in, 1 in a function it called, and so on. */
  depth: number;
  /** What the program printed while running this statement. */
  output: string;
  /** The variables in scope as the statement starts, innermost first. */
  variables: Record<string, Variable>;
  /**
   * The structs on the heap that any frame's variables reach, and those
   * remembered from an earlier step that aren't freed yet, by address. An entry that didn't
   * change since the step before is the same object.
   */
  heap: Record<string, HeapEntry>;
  /**
   * The heap allocations this statement read from, each once and in the order
   * first read, written like the keys of `heap`.
   */
  reads: string[];
  /** Present on sessions with an `array` annotation: the live array and indices read on this step. */
  array?: StepArray;
};

export type RunEnd =
  | { exitCode: number }
  | { crashed: string }
  | { stepLimit: number }
  | { timeLimit: number }
  | { sizeLimit: number }
  /**
   * It read past the input typed so far; typing more records it again. `at`
   * is where it's paused when that's in a call with no step since a call it
   * made returned (as in `scanf("%d", &values[slot()])`), so the last step
   * isn't where it is. It's not a step, as stepping on after more input is
   * typed goes by step number.
   */
  | { waitingForInput: true; at?: Step };

/** How a run that threw ended, without `exitCode`, which only a finished run has. */
export type StoppedEnd = Exclude<RunEnd, { exitCode: number }>;

/** A read's quotes and comma in JSON. */
const READ_OVERHEAD_BYTES = 3;

/** A call's latest step, and the allocations and array indices it has read. */
type Latest = {
  step: Step;
  read: Set<number>;
  array: ArrayStepTracker | null;
};

type CallStage =
  | { stage: 'entered' }
  | { stage: 'stepped'; latest: Latest }
  | { stage: 'returnedFromCallee'; latest: Latest | null };

const once = <T>(compute: () => T) => {
  let kept: { value: T } | null = null;
  return () => {
    if (kept === null) kept = { value: compute() };
    return kept.value;
  };
};

type Call = {
  function: string;
  at: { line: number | null; variables: () => LocatedVariable[] } | null;
  stage: CallStage;
};

const latestOf = (stage: CallStage) => (stage.stage === 'entered' ? null : stage.latest);

/**
 * Turns one run's trace into steps. A step is one statement: a repeat of the
 * same line in the same call is skipped, even after a call made from that
 * line returns. Returning from a call isn't a step. A run that goes past a
 * limit is stopped by onTrace throwing, and its steps up to then are kept.
 * `allocations` is the heap's live allocations, which the trace keeps up to
 * date. With `notesUnset`, a field nothing has been written to since its
 * allocation was made is marked `unset`, which needs a trace from the start
 * of the program.
 */
export const createRecorder = (
  debug: DebugSection,
  { allocationOf, ...allocations }: Allocations,
  limits: Limits,
  { notesUnset = false, arraySource }: { notesUnset?: boolean; arraySource?: ArraySource } = {}
) => {
  const steps: Step[] = [];
  const calls: Call[] = [];
  /** What `structs.local` reported since the last `structs.line`. */
  let locals = new Map<number, number>();
  let outputBeforeFirstStep = '';
  const limitOutput = createOutputLimit();
  const { checkTime, countStatement } = createStatementLimits(limits);

  const typeTable = createTypeTable(debug.types);
  const { types } = typeTable;
  const remembered = createRememberedStructs(types, allocationOf);
  const rememberedFromStatics = createRememberedStructs(types, allocationOf);
  const writtenMemory = notesUnset ? createWrittenMemory(allocationOf) : null;
  const allocationFollowers = writtenMemory
    ? [remembered, rememberedFromStatics, writtenMemory]
    : [remembered, rememberedFromStatics];
  const shareUnchanged = createHeapSharing();
  let recordedSize = 0;
  const countSize = (size: number) => {
    if (recordedSize + size > limits.sizeLimit) {
      throw new LimitReached({ sizeLimit: limits.sizeLimit });
    }
    recordedSize += size;
  };
  const arrayRecorder = createArrayRecorder(arraySource, countSize);

  const readStepHeap = (frames: LocatedVariable[][], view: DataView) =>
    shareUnchanged(
      readHeap(
        types,
        frames,
        view,
        allocationOf,
        checkTime,
        {
          roots: remembered.roots(),
          onRemembered: remembered.remember,
          onOverlapped: (address, type) => {
            remembered.forget(address, type);
            rememberedFromStatics.forget(address, type);
          },
        },
        {
          roots: rememberedFromStatics.roots(),
          onRemembered: rememberedFromStatics.remember,
          onOverlapped: rememberedFromStatics.forget,
        },
        writtenMemory?.isWritten
      )
    );

  const captureStepWithinLimits = (
    call: Call,
    memory: () => DataView
  ): { step: Step; array: ArrayStepTracker | null } | null => {
    if (call.at === null || call.at.line === null) return null;
    const view = memory();
    const variables = readVariables(types, call.at.variables(), view);
    const frames = calls.map(({ at }) => at?.variables() ?? []);
    const { heap, size: heapSize } = readStepHeap(frames, view);
    countSize(JSON.stringify(variables).length + heapSize);
    const array = arrayRecorder.capture(view);

    return {
      step: {
        function: call.function,
        line: call.at.line,
        depth: calls.indexOf(call),
        output: '',
        variables,
        heap,
        reads: [],
        ...(array ? { array: array.array } : {}),
      },
      array,
    };
  };

  const addStep = (call: Call, memory: () => DataView) => {
    if ((latestOf(call.stage)?.step.line ?? null) === (call.at?.line ?? null)) return;
    const captured = captureStepWithinLimits(call, memory);
    if (!captured) return;
    steps.push(captured.step);
    call.stage = {
      stage: 'stepped',
      latest: { step: captured.step, read: new Set(), array: captured.array },
    };
  };

  const addRead = (address: number) => {
    const latest = latestOf(calls.at(-1)?.stage ?? { stage: 'entered' });
    if (!latest) return;
    const allocation = allocationOf(address);
    if (!allocation) return;
    if (!latest.read.has(allocation.start)) {
      const key = formatAddress(allocation.start);
      countSize(key.length + READ_OVERHEAD_BYTES);
      latest.read.add(allocation.start);
      latest.step.reads.push(key);
    }
    latest.array?.recordRead(address);
  };

  let latestMemory: (() => DataView) | null = null;

  const captureStepAfterReturn = (): Step | null => {
    const call = calls.at(-1);
    if (call?.stage.stage !== 'returnedFromCallee' || !latestMemory) return null;
    try {
      return captureStepWithinLimits(call, latestMemory)?.step ?? null;
    } catch (error) {
      if (error instanceof LimitReached || error instanceof RangeError) return null;
      throw error;
    }
  };

  const onTrace = (event: TraceEvent, memory: () => DataView) => {
    if (event.type === 'read') {
      addRead(event.address);
      return;
    }
    if (event.type === 'written') {
      writtenMemory?.written(event.address, event.size);
      return;
    }
    latestMemory = memory;
    if (event.type === 'enter') {
      const name = debug.functions[event.function] ?? `function ${event.function}`;
      calls.push({ function: name, at: null, stage: { stage: 'entered' } });
    } else if (event.type === 'local') {
      locals.set(event.index, unsigned(event.value));
    } else if (event.type === 'line') {
      countStatement();
      const call = calls.at(-1);
      const statement = debug.statements[event.statement];
      const frame = { statement: event.statement, frameBase: event.frameBase, locals };
      locals = new Map();
      if (!call) return;
      call.at = {
        line: statement?.line ?? null,
        variables: once(() => locateVariables(debug, typeTable, frame, memory())),
      };
      if (!statement?.onlyJumps) addStep(call, memory);
    } else if (event.type === 'exit') {
      calls.pop();
      const caller = calls.at(-1);
      if (caller) caller.stage = { stage: 'returnedFromCallee', latest: latestOf(caller.stage) };
    } else {
      trackAllocation(allocations, event, allocationFollowers);
    }
  };

  return {
    steps,
    outputBeforeFirstStep: () => outputBeforeFirstStep,
    onOutput: (text: string) => {
      const kept = limitOutput(text);
      const last = steps.at(-1);
      if (last) last.output += kept;
      else outputBeforeFirstStep += kept;
    },
    onTrace,
    /** How the run ended, given what it threw. */
    stoppedBy(error: unknown): StoppedEnd {
      if (error instanceof LimitReached) return error.end;
      if (error === WAITING_FOR_INPUT) {
        const at = captureStepAfterReturn();
        return at ? { waitingForInput: true, at } : { waitingForInput: true };
      }
      const at = captureStepAfterReturn();
      if (at) steps.push(at);
      return endOf(error);
    },
  };
};
