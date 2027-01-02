import type { HeapEvent } from '@/visualiser-src/heap-visualiser/c/heapStep';
import type { HeapOrder } from '@/visualiser-src/heap-visualiser/util/heapState';

// What each operation should do to a heap, worked out from the rules in docs/heap.md (1a), with pop's
// two comparisons as section 26 of docs/structs-compiler.md has them, and not from the C the page runs. c/heapSteps.rustRecordings.test.ts checks these answers against what
// the page showed when it played the Rust heap, so other tests can use them on any heap.

export type HeapOp = { kind: 'insert'; key: number } | { kind: 'pop' } | { kind: 'rebuild' };

export const ins = (key: number): HeapOp => ({ kind: 'insert', key });
export const POP: HeapOp = { kind: 'pop' };
export const REBUILD: HeapOp = { kind: 'rebuild' };

export const otherOrder = (order: HeapOrder): HeapOrder => (order === 'max' ? 'min' : 'max');

/** What an operation did, in order, and the array it left. */
export type HeapAnswer = {
  items: number[];
  events: HeapEvent[];
  comparisons: number;
  swaps: number;
};

type Sifted = { items: number[]; events: HeapEvent[]; index: number };

/** Equal keys are not better than each other, so they never swap. */
const beats = (order: HeapOrder, a: number, b: number) =>
  Math.sign(a - b) === (order === 'max' ? 1 : -1);

const exchanged = (items: readonly number[], a: number, b: number) =>
  items.map((key, i) => (i === a ? items[b] : i === b ? items[a] : key));

const siftUp = (order: HeapOrder, items: number[], index: number): Sifted => {
  if (index === 0) return { items, events: [], index };
  const parent = Math.ceil(index / 2) - 1;
  const compared: HeapEvent = { kind: 'compareParent', index, parent };
  if (!beats(order, items[index], items[parent])) return { items, events: [compared], index };
  const above = siftUp(order, exchanged(items, index, parent), parent);
  return { ...above, events: [compared, { kind: 'swap', parent, child: index }, ...above.events] };
};

const siftDown = (order: HeapOrder, items: number[], index: number): Sifted => {
  const [left, right = null] = [2 * index + 1, 2 * index + 2].filter((i) => i < items.length);
  if (left === undefined) return { items, events: [], index };
  const best = right !== null && beats(order, items[right], items[left]) ? right : left;
  // An only child has no other to be compared with.
  const chosen: HeapEvent[] =
    right === null ? [] : [{ kind: 'compareChildren', index, left, right, best }];
  const compared: HeapEvent[] = [...chosen, { kind: 'compareChild', index, child: best }];
  if (!beats(order, items[best], items[index])) return { items, events: compared, index };
  const below = siftDown(order, exchanged(items, index, best), best);
  return {
    ...below,
    events: [...compared, { kind: 'swap', parent: index, child: best }, ...below.events],
  };
};

/** Puts `key` at the end and sifts it up. `end` is the step that says where it stopped. */
const added = (
  order: HeapOrder,
  items: readonly number[],
  key: number,
  end: 'settled' | 'reinserted'
) => {
  const sifted = siftUp(order, [...items, key], items.length);
  const events: HeapEvent[] = [
    { kind: 'append', key, index: items.length },
    ...sifted.events,
    { kind: end, index: sifted.index },
  ];
  return { items: sifted.items, events };
};

const popped = (order: HeapOrder, items: readonly number[]) => {
  if (items.length === 0) return { items: [], events: [{ kind: 'empty' }] as HeapEvent[] };
  const took: HeapEvent = { kind: 'takeRoot' };
  if (items.length === 1) return { items: [], events: [took, { kind: 'poppedLast' } as HeapEvent] };
  const moved = [items[items.length - 1], ...items.slice(1, -1)];
  const sifted = siftDown(order, moved, 0);
  const events: HeapEvent[] = [
    took,
    { kind: 'moveLastToRoot' },
    ...sifted.events,
    { kind: 'settled', index: sifted.index },
  ];
  return { items: sifted.items, events };
};

const rebuilt = (order: HeapOrder, keys: readonly number[]) =>
  keys.reduce<{ items: number[]; events: HeapEvent[] }>(
    ({ items, events }, key) => {
      const next = added(order, items, key, 'reinserted');
      return { items: next.items, events: [...events, ...next.events] };
    },
    { items: [], events: [{ kind: 'startRebuild' }] }
  );

const CAPACITY = 15;

const doneBy = (order: HeapOrder, items: readonly number[], op: HeapOp) => {
  switch (op.kind) {
    case 'insert':
      return items.length === CAPACITY
        ? { items: [...items], events: [{ kind: 'heapFull' } as HeapEvent] }
        : added(order, items, op.key, 'settled');
    case 'pop':
      return popped(order, items);
    case 'rebuild':
      return rebuilt(order, items);
    default:
      return op satisfies never;
  }
};

/** The right answer for `op` on `items` in a heap of `order` (for a rebuild, the order it ends in). */
export const heapAnswer = (order: HeapOrder, items: readonly number[], op: HeapOp): HeapAnswer => {
  const done = doneBy(order, items, op);
  const count = (...kinds: HeapEvent['kind'][]) =>
    done.events.filter(({ kind }) => kinds.includes(kind)).length;
  return {
    ...done,
    comparisons: count('compareParent', 'compareChildren', 'compareChild'),
    swaps: count('swap'),
  };
};

/** The heap that inserting `keys` in order into an empty one gives, without those past the fifteenth. */
export const heapFrom = (order: HeapOrder, keys: readonly number[]): number[] =>
  keys.reduce<number[]>((items, key) => heapAnswer(order, items, ins(key)).items, []);
