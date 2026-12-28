import type { HashSlot, HashStep } from '@/Services/crumbs/crumbs';
import { type CodeStop, codeStops, intVar } from '../../../Services/compiler/codeStops';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation } from '../../../Services/debugger/wasm/visualSection';
import type { HashTableStep } from './hashTableStep';

/** `set` only builds the table an operation starts from. */
export type HashOperation = 'set' | 'insert' | 'search' | 'delete';

/** `State` in linear_probing.c, whose values the session reads as numbers. */
const EMPTY = 0;
const OCCUPIED = 1;
const DELETED = 2;

/** The number `set` takes for a slot's state. */
export const stateOf = (slot: HashSlot): number => {
  switch (slot.kind) {
    case 'empty':
      return EMPTY;
    case 'occupied':
      return OCCUPIED;
    case 'tombstone':
      return DELETED;
    default:
      return slot satisfies never;
  }
};

const slotsOf = (keys: readonly number[] = [], states: readonly number[] = []): HashSlot[] =>
  states.map((state, index): HashSlot => {
    switch (state) {
      case EMPTY:
        return { kind: 'empty' };
      case OCCUPIED:
        return { kind: 'occupied', key: keys[index] };
      case DELETED:
        return { kind: 'tombstone' };
      default:
        throw new Error(`Bucket ${index} of the hash table has the state ${state}.`);
    }
  });

/** A stop is from before its line runs, so `start` is set at the one after. */
const computeHash = (
  stop: CodeStop,
  slots: readonly HashSlot[],
  next: CodeStop | undefined
): HashStep | null =>
  next === undefined
    ? null
    : {
        kind: 'computeHash',
        key: intVar(stop, 'key'),
        capacity: slots.length,
        index: intVar(next, 'start'),
      };

/** The probe of bucket `idx`, if the bucket is what this line looks for. */
const probeOf = (
  stop: CodeStop,
  slots: readonly HashSlot[],
  kinds: readonly HashSlot['kind'][],
  firstTombstone: number | null
): HashStep | null => {
  const index = intVar(stop, 'idx');
  const slot = slots[index];
  if (!kinds.includes(slot.kind)) return null;
  return { kind: 'probe', index, slot, probeNumber: intVar(stop, 'i') + 1, firstTombstone };
};

/** `target` is -1 until the insert remembers a tombstone. */
const rememberedTombstone = (stop: CodeStop): number | null => {
  const target = intVar(stop, 'target');
  return target === -1 ? null : target;
};

/** What the line does, or null when the page has no step for it. `slots` is the table before it runs. */
const insertStep = (
  stop: CodeStop,
  slots: readonly HashSlot[],
  next: CodeStop | undefined
): HashStep | null => {
  const key = intVar(stop, 'key');
  switch (stop.line) {
    case 2:
      return computeHash(stop, slots, next);
    case 6:
      return probeOf(stop, slots, ['occupied'], rememberedTombstone(stop));
    case 7:
      return { kind: 'alreadyPresent', key, index: intVar(stop, 'idx') };
    case 9: {
      const remembered = rememberedTombstone(stop);
      return remembered === null ? null : probeOf(stop, slots, ['tombstone'], remembered);
    }
    case 10:
      return probeOf(stop, slots, ['tombstone'], intVar(stop, 'idx'));
    case 12:
      return probeOf(stop, slots, ['empty'], rememberedTombstone(stop));
    case 18:
      return { kind: 'tableFull', key };
    case 21: {
      const index = intVar(stop, 'target');
      return { kind: 'place', key, index, replacedTombstone: slots[index].kind === 'tombstone' };
    }
    default:
      return null;
  }
};

/** `search` and `delete` look for the key with the same lines. */
const scanStep = (
  stop: CodeStop,
  slots: readonly HashSlot[],
  next: CodeStop | undefined,
  { hit, afterEveryBucket }: { hit: 'found' | 'markTombstone'; afterEveryBucket: number }
): HashStep | null => {
  const key = intVar(stop, 'key');
  switch (stop.line) {
    case 2:
      return computeHash(stop, slots, next);
    case 5:
      return probeOf(stop, slots, ['empty'], null);
    case 8:
      return probeOf(stop, slots, ['occupied', 'tombstone'], null);
    case 9:
      return { kind: hit, key, index: intVar(stop, 'idx') };
    case 6:
    case afterEveryBucket:
      return { kind: 'notFound', key };
    default:
      return null;
  }
};

const stepOf = (
  operation: HashOperation,
  stop: CodeStop,
  slots: readonly HashSlot[],
  next: CodeStop | undefined
): HashStep | null => {
  switch (operation) {
    case 'set':
      return null;
    case 'insert':
      return insertStep(stop, slots, next);
    case 'search':
      return scanStep(stop, slots, next, { hit: 'found', afterEveryBucket: 12 });
    case 'delete':
      return scanStep(stop, slots, next, { hit: 'markTombstone', afterEveryBucket: 13 });
    default:
      throw new Error(`The hash table's C has no steps for ${operation satisfies never}.`);
  }
};

/**
 * Turns a run of linear_probing.c into the steps the hash table page shows, as
 * section 27 of docs/structs-compiler.md lists them.
 */
export const hashSteps = (run: OperationRun, operation: VisualOperation): HashTableStep[] => {
  if (!('returned' in run.end)) return [];
  const stops = codeStops(run, operation);
  const after = slotsOf(run.array, run.arrayStates);
  return stops.flatMap((stop, index): HashTableStep[] => {
    const { values, states } = stop.step.array ?? {};
    const slots = slotsOf(values, states);
    const step = stepOf(operation.function as HashOperation, stop, slots, stops.at(index + 1));
    if (step === null) return [];
    // An operation changes one bucket, in the lines that `place` and `markTombstone` stand for.
    const changes = step.kind === 'place' || step.kind === 'markTombstone';
    return [{ ...step, line: stop.line, slots: changes ? after : slots }];
  });
};
