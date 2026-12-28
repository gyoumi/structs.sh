import { type CodeStop, codeStops, intVar } from '../../../Services/compiler/codeStops';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation } from '../../../Services/debugger/wasm/visualSection';
import type { HeapEvent, HeapStep } from './heapStep';

/** `append` only builds the array an operation starts from. */
export type HeapOperation = 'append' | 'insert' | 'pop' | 'rebuild';

const parentOf = (index: number): number => Math.floor((index - 1) / 2);

/** The key at `i` moving up: a comparison with its parent, and a swap with it. */
const comparedWithParent = (stop: CodeStop): HeapEvent => {
  const index = intVar(stop, 'i');
  return { kind: 'compareParent', index, parent: parentOf(index) };
};

const swappedWithParent = (stop: CodeStop): HeapEvent => {
  const child = intVar(stop, 'i');
  return { kind: 'swap', parent: parentOf(child), child };
};

/** What the line does, or null when the page has no step for it. `keys` is the array once it has run. */
const insertEvent = (stop: CodeStop, keys: readonly number[]): HeapEvent | null => {
  switch (stop.line) {
    case 3:
      return { kind: 'heapFull' };
    case 6: {
      const index = intVar(stop, 'i');
      return { kind: 'append', key: keys[index], index };
    }
    case 7:
      return intVar(stop, 'i') === 0 ? { kind: 'settled', index: 0 } : null;
    case 9:
      return comparedWithParent(stop);
    case 10:
      return swappedWithParent(stop);
    case 13:
      return { kind: 'settled', index: intVar(stop, 'i') };
    default:
      return null;
  }
};

/** Line 15 compares keys only when there is a right child. It takes line 16 next when that one is better. */
const comparedChildren = (
  stop: CodeStop,
  keys: readonly number[],
  next: CodeStop | undefined
): HeapEvent | null => {
  const left = intVar(stop, 'best');
  const right = intVar(stop, 'right');
  if (right >= keys.length) return null;
  const best = next?.line === 16 ? right : left;
  return { kind: 'compareChildren', index: intVar(stop, 'i'), left, right, best };
};

const popEvent = (
  stop: CodeStop,
  keys: readonly number[],
  next: CodeStop | undefined
): HeapEvent | null => {
  switch (stop.line) {
    case 3:
      return { kind: 'empty' };
    case 5:
      return { kind: 'takeRoot' };
    case 8:
      return { kind: 'poppedLast' };
    case 10:
      return { kind: 'moveLastToRoot' };
    case 15:
      return comparedChildren(stop, keys, next);
    case 18:
      return { kind: 'compareChild', index: intVar(stop, 'i'), child: intVar(stop, 'best') };
    case 19:
      return { kind: 'swap', parent: intVar(stop, 'i'), child: intVar(stop, 'best') };
    case 25:
      return { kind: 'settled', index: intVar(stop, 'i') };
    default:
      return null;
  }
};

const rebuildEvent = (stop: CodeStop, keys: readonly number[]): HeapEvent | null => {
  switch (stop.line) {
    case 7:
      return { kind: 'startRebuild' };
    case 10: {
      const index = intVar(stop, 'i');
      return { kind: 'append', key: keys[index], index };
    }
    case 11:
      return intVar(stop, 'i') === 0 ? { kind: 'reinserted', index: 0 } : null;
    case 13:
      return comparedWithParent(stop);
    case 14:
      return swappedWithParent(stop);
    case 17:
      return { kind: 'reinserted', index: intVar(stop, 'i') };
    default:
      return null;
  }
};

const eventOf = (
  operation: HeapOperation,
  stop: CodeStop,
  keys: readonly number[],
  next: CodeStop | undefined
): HeapEvent | null => {
  switch (operation) {
    case 'append':
      return null;
    case 'insert':
      return insertEvent(stop, keys);
    case 'pop':
      return popEvent(stop, keys, next);
    case 'rebuild':
      return rebuildEvent(stop, keys);
    default:
      throw new Error(`The heap's C has no steps for ${operation satisfies never}.`);
  }
};

/**
 * Turns a run of max_heap.c or min_heap.c into the steps the heap page shows, as
 * section 26 of docs/structs-compiler.md lists them.
 */
export const heapSteps = (run: OperationRun, operation: VisualOperation): HeapStep[] => {
  if (!('returned' in run.end)) return [];
  const stops = codeStops(run, operation);
  return stops.flatMap((stop, index): HeapStep[] => {
    const next = stops.at(index + 1);
    const keys = next?.step.array?.values ?? run.array ?? [];
    const event = eventOf(operation.function as HeapOperation, stop, keys, next);
    return event === null ? [] : [{ ...event, line: stop.line, keys }];
  });
};
