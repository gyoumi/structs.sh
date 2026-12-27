// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import type { HeapOp, HeapOrder } from '@/Services/crumbs/crumbs';
import {
  ins,
  POP,
  REBUILD,
  setUpHeapWasmEnvironment,
  wasmHeapLoad,
  wasmHeapRun,
} from '@/test/heapRun';
import { FIFTEEN } from '@/test/heapScene';
import { callText, describeHeapSteps, everyHeap, stepsFromRust } from '@/test/heapSteps';
import { createRng } from '@/test/sortingParity';
import { HEAP_CAPACITY } from '../util/heapState';
import { type HeapProgram, type HeapStep, openHeap } from './heapProgram';

// The steps of max_heap.c and min_heap.c against the log of the Rust heap the page still plays from, on every heap of
// up to 5 keys and on random ones up to a full one. Needs the crumbs wasm built first: `pnpm run crumbs`.

setUpHeapWasmEnvironment();

const ORDERS = ['max', 'min'] as const;
const other = (order: HeapOrder): HeapOrder => (order === 'max' ? 'min' : 'max');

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

/** A rebuild ends in the program's order, and the Rust heap only takes one that starts in the other. */
const startOrder = (order: HeapOrder, kind: Kind) => (kind === 'rebuild' ? other(order) : order);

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
    const start = wasmHeapLoad(startOrder(order, kind), keys);
    return opsOf(kind, [next(range), next(range)]).map((op) => ({ order, start, op }));
  }).flat();

/** `rebuild` has the lines of `insert` from `h->a[i] = key;` on, this many lines further down. */
const INSERT_TO_REBUILD = 4;

let programs: Record<HeapOrder, HeapProgram>;
beforeAll(() => {
  programs = { max: openHeap('max'), min: openHeap('min') };
});

/** Where a run's steps or last array differ from the Rust heap's, or nothing. */
const problemOf = ({ order, start, op }: Run): string[] => {
  const rust = wasmHeapRun(order, start, op);
  const want = stepsFromRust(op.kind, start, rust);
  const args = op.kind === 'insert' ? [op.key] : [];
  const got = programs[order].run(op.kind, start, ...args);
  const call = callText(order, op, start);
  const last = JSON.stringify(got.at(-1)?.keys);
  const steps = [describeHeapSteps(want), describeHeapSteps(got)];
  // The text holds every field that is there, so a field the page doesn't use shows too.
  if (steps[0] !== steps[1]) {
    return [`${call}: the Rust heap's steps\n${steps[0]}\nbut heapSteps gives\n${steps[1]}`];
  }
  return last === JSON.stringify(rust.items)
    ? []
    : [`${call}: ends with keys ${last}, the Rust heap with ${JSON.stringify(rust.items)}`];
};

describe.each(ORDERS)('%s_heap.c', (order) => {
  it.each(KINDS)('%s gives the Rust heap’s steps on every heap of up to 5 keys', (kind) => {
    const runs = everyRun(order, kind);
    expect(runs.length, `test setup: ${order} ${kind} runs on small heaps`).toBeGreaterThan(100);
    const problems = runs.flatMap(problemOf);
    expect(
      problems.slice(0, 2),
      `${order} ${kind}: ${problems.length} of ${runs.length} runs differ from the Rust heap in a step's kind, order, places, line or keys; the first:\n${problems[0]}`
    ).toEqual([]);
  });

  it.each(KINDS)('%s gives the Rust heap’s steps on random heaps of 6 to 15 keys', (kind) => {
    const runs = randomRuns(order, kind);
    const lengths = new Set(runs.map(({ start }) => start.length));
    expect(
      [...lengths].sort((a, b) => a - b),
      `test setup: lengths of the random heaps for ${order} ${kind}, up to a full one`
    ).toEqual(Array.from({ length: HEAP_CAPACITY - 5 }, (_, i) => i + 6));
    const problems = runs.flatMap(problemOf);
    expect(
      problems.slice(0, 2),
      `${order} ${kind}: ${problems.length} of ${runs.length} runs differ from the Rust heap in a step's kind, order, places, line or keys; the first:\n${problems[0]}`
    ).toEqual([]);
  });

  it('rebuild takes an array in any order: each key in turn takes the steps of an insert', () => {
    // The Rust heap refuses these, so the steps are put together from its inserts.
    const arrays = [
      [20, 10, 30],
      [10, 30, 20, 40, 5],
      [40, 10, 40, 30, 20, 50],
      [...FIFTEEN.slice(8), ...FIFTEEN.slice(0, 8)],
    ];
    const problems = arrays.flatMap((start) => {
      let items: number[] = [];
      const inserts = start.flatMap((key) => {
        const rust = wasmHeapRun(order, items, ins(key));
        const steps = stepsFromRust('insert', items, rust);
        ({ items } = rust);
        return steps.map((step): HeapStep => {
          const line = step.line + INSERT_TO_REBUILD;
          return step.kind === 'settled'
            ? { line, kind: 'reinserted', index: step.index, keys: step.keys }
            : { ...step, line };
        });
      });
      const want = describeHeapSteps([
        { line: 7, kind: 'startRebuild', keys: [] },
        ...inserts,
        { line: 21, kind: 'rebuilt', keys: items },
      ]);
      const got = describeHeapSteps(programs[order].run('rebuild', start));
      return got === want
        ? []
        : [`${callText(order, REBUILD, start)}: expected\n${want}\nbut got\n${got}`];
    });
    expect(problems, `${order}: rebuilds of arrays that are not heaps:\n${problems[0]}`).toEqual(
      []
    );
  });
});
