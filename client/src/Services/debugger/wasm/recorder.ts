import type { Allocations } from './allocations';
import { createHeapSharing } from './heapSharing';
import { createOutputLimit } from './outputLimit';
import { createRememberedStructs } from './rememberedStructs';
import { TraceEvent, WAITING_FOR_INPUT } from './run';
import type { DebugSection } from './debugSection';
import { HeapEntry, readHeap } from './heap';
import { formatAddress } from './values';
import { readVariables, Variable } from './variables';

/**
 * How many statements a program may run before it is stopped. Repeats that
 * don't become steps count too, so a loop that only repeats one line still
 * stops.
 */
export const STATEMENT_LIMIT = 100_000;

export const TIME_LIMIT_MS = 10_000;

/** Roughly how many bytes of snapshots a recording may hold, measured as JSON. */
export const RECORDING_SIZE_LIMIT_BYTES = 50_000_000;

export type Limits = { statementLimit: number; timeLimitMs: number; sizeLimit: number };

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

/** wasm passes pointers and sizes as signed 32-bit numbers. */
const unsigned = (value: number) => (value < 0 ? value + 2 ** 32 : value);

/** A read's quotes and comma in JSON. */
const READ_OVERHEAD_BYTES = 3;

class LimitReached extends Error {
  constructor(readonly end: StoppedEnd) {
    super();
  }
}

/** A call's latest step, and the allocations it has read, by start. */
type Latest = { step: Step; read: Set<number> };

type CallStage =
  | { stage: 'entered' }
  | { stage: 'stepped'; latest: Latest }
  | { stage: 'returnedFromCallee'; latest: Latest | null };

type Call = {
  function: string;
  at: { statement: number; line: number | null; frameBase: number } | null;
  stage: CallStage;
};

const latestOf = (stage: CallStage) => (stage.stage === 'entered' ? null : stage.latest);

/**
 * Turns one run's trace into steps. A step is one statement: a repeat of the
 * same line in the same call is skipped, even after a call made from that
 * line returns. Returning from a call isn't a step. A run that goes past a
 * limit is stopped by onTrace throwing, and its steps up to then are kept.
 * `allocations` is the heap's live allocations, which the trace keeps up to
 * date.
 */
export const createRecorder = (
  debug: DebugSection,
  { allocationOf, ...allocations }: Allocations,
  { statementLimit, timeLimitMs, sizeLimit }: Limits
) => {
  const steps: Step[] = [];
  const calls: Call[] = [];
  let outputBeforeFirstStep = '';
  let statementsRun = 0;
  const limitOutput = createOutputLimit();
  const deadline = performance.now() + timeLimitMs;

  const checkTime = () => {
    if (performance.now() > deadline) throw new LimitReached({ timeLimit: timeLimitMs });
  };

  const remembered = createRememberedStructs(debug.types, allocationOf);
  const shareUnchanged = createHeapSharing();
  let recordedSize = 0;
  const countSize = (size: number) => {
    if (recordedSize + size > sizeLimit) throw new LimitReached({ sizeLimit });
    recordedSize += size;
  };

  const captureStepWithinLimits = (call: Call, memory: () => DataView): Step | null => {
    if (call.at === null || call.at.line === null) return null;
    const view = memory();
    const variables = readVariables(debug, call.at.statement, call.at.frameBase, view);
    const callFrames = calls.flatMap(({ at }) => (at === null ? [] : [at]));
    const { heap, size: heapSize } = shareUnchanged(
      readHeap(debug, callFrames, view, allocationOf, checkTime, {
        roots: remembered.roots(),
        onRemembered: remembered.remember,
        onOverlapped: remembered.forget,
      })
    );
    countSize(JSON.stringify(variables).length + heapSize);

    return {
      function: call.function,
      line: call.at.line,
      depth: calls.indexOf(call),
      output: '',
      variables,
      heap,
      reads: [],
    };
  };

  const addStep = (call: Call, memory: () => DataView) => {
    if ((latestOf(call.stage)?.step.line ?? null) === (call.at?.line ?? null)) return;
    const step = captureStepWithinLimits(call, memory);
    if (!step) return;
    steps.push(step);
    call.stage = { stage: 'stepped', latest: { step, read: new Set() } };
  };

  const addRead = (address: number) => {
    const latest = latestOf(calls.at(-1)?.stage ?? { stage: 'entered' });
    if (!latest) return;
    const allocation = allocationOf(address);
    if (!allocation || latest.read.has(allocation.start)) return;
    const key = formatAddress(allocation.start);
    countSize(key.length + READ_OVERHEAD_BYTES);
    latest.read.add(allocation.start);
    latest.step.reads.push(key);
  };

  let latestMemory: (() => DataView) | null = null;

  const captureStepAfterReturn = (): Step | null => {
    const call = calls.at(-1);
    if (call?.stage.stage !== 'returnedFromCallee' || !latestMemory) return null;
    try {
      return captureStepWithinLimits(call, latestMemory);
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
    latestMemory = memory;
    if (event.type === 'enter') {
      const name = debug.functions[event.function] ?? `function ${event.function}`;
      calls.push({ function: name, at: null, stage: { stage: 'entered' } });
    } else if (event.type === 'line') {
      statementsRun += 1;
      if (statementsRun > statementLimit) throw new LimitReached({ stepLimit: statementLimit });
      checkTime();
      const call = calls.at(-1);
      if (!call) return;
      call.at = {
        statement: event.statement,
        line: debug.statements[event.statement]?.line ?? null,
        frameBase: event.frameBase,
      };
      addStep(call, memory);
    } else if (event.type === 'exit') {
      calls.pop();
      const caller = calls.at(-1);
      if (caller) caller.stage = { stage: 'returnedFromCallee', latest: latestOf(caller.stage) };
    } else if (event.type === 'allocated') {
      if (event.pointer !== 0) allocations.add(unsigned(event.pointer), unsigned(event.size));
    } else if (event.type === 'freed') {
      allocations.remove(unsigned(event.pointer));
      remembered.freed(unsigned(event.pointer));
    } else if (event.pointer !== 0) {
      const old = unsigned(event.old);
      const start = unsigned(event.pointer);
      const size = unsigned(event.size);
      allocations.remove(old);
      remembered.reallocated(old, start, size);
      allocations.add(start, size);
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
      return { crashed: error instanceof Error ? error.message : String(error) };
    },
  };
};
