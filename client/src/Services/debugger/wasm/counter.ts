import type { Allocations } from './allocations';
import type { Limits, StoppedEnd } from './recorder';
import { type TraceEvent, WAITING_FOR_INPUT } from './run';

/** wasm passes pointers and sizes as signed 32-bit numbers. */
export const unsigned = (value: number) => (value < 0 ? value + 2 ** 32 : value);

export class LimitReached extends Error {
  constructor(readonly end: StoppedEnd) {
    super();
  }
}

/** Stops a run past the statement or time limit. */
export const createStatementLimits = ({ statementLimit, timeLimitMs }: Limits) => {
  let statementsRun = 0;
  const deadline = performance.now() + timeLimitMs;
  const checkTime = () => {
    if (performance.now() > deadline) throw new LimitReached({ timeLimit: timeLimitMs });
  };
  return {
    checkTime,
    countStatement() {
      statementsRun += 1;
      if (statementsRun > statementLimit) throw new LimitReached({ stepLimit: statementLimit });
      checkTime();
    },
  };
};

type AllocationEvent = Extract<TraceEvent, { type: 'allocated' | 'freed' | 'reallocated' }>;

const isAllocationEvent = (event: TraceEvent): event is AllocationEvent =>
  event.type === 'allocated' || event.type === 'freed' || event.type === 'reallocated';

/** Something else that keeps up with the allocations, told of each change by address and size. */
export type AllocationFollower = {
  allocated?: (start: number, size: number) => void;
  freed: (start: number) => void;
  reallocated: (old: number, start: number, size: number) => void;
};

/** Keeps `allocations` up to date with the C library's malloc, free and realloc. */
export const trackAllocation = (
  allocations: Pick<Allocations, 'add' | 'remove'>,
  event: AllocationEvent,
  followers: AllocationFollower[] = []
) => {
  switch (event.type) {
    case 'allocated': {
      if (event.pointer === 0) return;
      const start = unsigned(event.pointer);
      const size = unsigned(event.size);
      allocations.add(start, size);
      followers.forEach((follower) => follower.allocated?.(start, size));
      return;
    }
    case 'freed': {
      const start = unsigned(event.pointer);
      allocations.remove(start);
      followers.forEach((follower) => follower.freed(start));
      return;
    }
    case 'reallocated': {
      if (event.pointer === 0) return;
      const old = unsigned(event.old);
      const start = unsigned(event.pointer);
      const size = unsigned(event.size);
      allocations.remove(old);
      followers.forEach((follower) => follower.reallocated(old, start, size));
      allocations.add(start, size);
      return;
    }
    default:
      event satisfies never;
  }
};

/** How a run that threw ended, from the error a limit or the program threw. */
export const endOf = (error: unknown): StoppedEnd =>
  error instanceof LimitReached
    ? error.end
    : { crashed: error instanceof Error ? error.message : String(error) };

/**
 * Runs within the statement and time limits, keeping `allocations` up to date,
 * and records nothing.
 */
export const createCounter = (allocations: Allocations, limits: Limits) => {
  const { countStatement } = createStatementLimits(limits);
  return {
    onTrace: (event: TraceEvent) => {
      if (event.type === 'line') countStatement();
      else if (isAllocationEvent(event)) trackAllocation(allocations, event);
    },
    /** How the run ended, given what it threw. */
    stoppedBy: (error: unknown): StoppedEnd =>
      error === WAITING_FOR_INPUT ? { waitingForInput: true } : endOf(error),
  };
};
