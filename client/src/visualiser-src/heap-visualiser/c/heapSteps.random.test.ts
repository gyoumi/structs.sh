import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { type HeapOp, heapAnswer, heapFrom, ins, otherOrder, POP, REBUILD } from '@/test/heapModel';
import { FIFTEEN } from '@/test/heapScene';
import { callText, describeHeapSteps, everyHeap, expectedSteps } from '@/test/heapSteps';
import { createRng } from '@/test/sortingParity';
import { HEAP_CAPACITY, type HeapOrder } from '../util/heapState';
import { openHeap } from './heapProgram';

// The steps of max_heap.c and min_heap.c on every heap of up to 5 keys and on random ones up to a full one, against
// test/heapModel.ts. heapSteps.rustRecordings.test.ts checks that model, and fewer runs of the C, against the Rust
// heap the page used to play from.

const ORDERS = ['max', 'min'] as const;

/** With repeats, these make every pattern of ties up to 5 keys that 4 different keys can. */
const KEYS = [10, 20, 30, 40];
/** Each of the keys, one below them all, one between two and one above them all. */
const INSERTED = [5, 10, 20, 25, 30, 40, 45];

type Kind = HeapOp['kind'];
const KINDS: Kind[] = ['insert', 'pop', 'rebuild'];

const opsOf = (kind: Kind, inserted: readonly number[]): HeapOp[] => {
  switch (kind) {
    case 'insert':
      return inserted.map(ins);
    case 'pop':
      return [POP];
    case 'rebuild':
      return [REBUILD];
    default:
      return kind satisfies never;
  }
};

type Run = { order: HeapOrder; start: number[]; op: HeapOp };

/** A rebuild ends in the program's order, and the page only runs one on a heap of the other. */
const startOrder = (order: HeapOrder, kind: Kind) =>
  kind === 'rebuild' ? otherOrder(order) : order;

const everyRun = (order: HeapOrder, kind: Kind): Run[] =>
  everyHeap(startOrder(order, kind), KEYS, 5).flatMap((start) =>
    opsOf(kind, INSERTED).map((op) => ({ order, start, op }))
  );

/** Of 6 to 15 keys: 12 of each length, every third with only 6 different keys, so that many are equal. */
const randomRuns = (order: HeapOrder, kind: Kind): Run[] =>
  Array.from({ length: 120 }, (_, i): Run[] => {
    const next = createRng(20261228 + i);
    const range = i % 3 === 0 ? 6 : 100;
    const keys = Array.from({ length: 6 + (i % 10) }, () => next(range));
    const start = heapFrom(startOrder(order, kind), keys);
    return opsOf(kind, [next(range), next(range)]).map((op) => ({ order, start, op }));
  }).flat();

/** Where a run's steps or last array differ from the model's, or nothing. */
const problemOf = ({ order, start, op }: Run): string[] => {
  const want = expectedSteps(order, op, start);
  const got = openHeap(order).run(op.kind, start, ...(op.kind === 'insert' ? [op.key] : []));
  const call = callText(order, op, start);
  if (!isDeepStrictEqual(got, want)) {
    return [
      `${call}: expected\n${describeHeapSteps(want)}\nbut heapSteps gives\n${describeHeapSteps(got)}`,
    ];
  }
  const { items } = heapAnswer(order, start, op);
  const last = JSON.stringify(got.at(-1)?.keys);
  return last === JSON.stringify(items)
    ? []
    : [`${call}: ends with keys ${last}, expected ${JSON.stringify(items)}`];
};

const differ = (order: HeapOrder, kind: Kind, runs: readonly Run[], problems: string[]) =>
  `${order} ${kind}: ${problems.length} of ${runs.length} runs differ from the rules of docs/heap.md in a step's kind, order, places, line or keys; the first:\n${problems[0]}`;

describe.each(ORDERS)('%s_heap.c', (order) => {
  it.each(KINDS)('%s gives the right steps on every heap of up to 5 keys', (kind) => {
    const runs = everyRun(order, kind);
    expect(runs.length, `test setup: ${order} ${kind} runs on small heaps`).toBeGreaterThan(100);
    const problems = runs.flatMap(problemOf);
    expect(problems.slice(0, 2), differ(order, kind, runs, problems)).toEqual([]);
  });

  it.each(KINDS)('%s gives the right steps on random heaps of 6 to 15 keys', (kind) => {
    const runs = randomRuns(order, kind);
    const lengths = new Set(runs.map(({ start }) => start.length));
    expect(
      [...lengths].sort((a, b) => a - b),
      `test setup: lengths of the random heaps for ${order} ${kind}, up to a full one`
    ).toEqual(Array.from({ length: HEAP_CAPACITY - 5 }, (_, i) => i + 6));
    const problems = runs.flatMap(problemOf);
    expect(problems.slice(0, 2), differ(order, kind, runs, problems)).toEqual([]);
  });

  it('rebuild takes an array in any order, not only a heap of the other order', () => {
    const runs = [
      [20, 10, 30],
      [10, 30, 20, 40, 5],
      [40, 10, 40, 30, 20, 50],
      [...FIFTEEN.slice(8), ...FIFTEEN.slice(0, 8)],
    ].map((start) => ({ order, start, op: REBUILD }));
    const problems = runs.flatMap(problemOf);
    expect(problems, differ(order, 'rebuild', runs, problems)).toEqual([]);
  });
});
