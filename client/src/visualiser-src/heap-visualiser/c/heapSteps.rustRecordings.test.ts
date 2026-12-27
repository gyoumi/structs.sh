import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type HeapOp, heapAnswer, ins, POP, REBUILD } from '@/test/heapModel';
import { callText, describeHeapSteps, expectedSteps } from '@/test/heapSteps';
import type { HeapOrder } from '../util/heapState';
import { type HeapStep, openHeap } from './heapProgram';

// What the page showed for 94 operations when it played the Rust heap's log (game-server/crumbs/src/heap.rs): the line
// marked and the array at every step. Recorded on 28 December 2026, before the page's link to that heap went, so it
// can't be made again; the file's `about` says how it was made. Replayed here through max_heap.c and min_heap.c, and
// through test/heapModel.ts, which the other heap tests take their answers from.

const FILE = 'e2e/fixtures/heap-runs/rust-heap.json';

type Recorded = {
  operation: HeapOp['kind'];
  /** The heap's order once the operation is done. */
  order: HeapOrder;
  key?: number;
  start: number[];
  comparisons: number;
  swaps: number;
  steps: HeapStep[];
};

const { runs: RUNS } = JSON.parse(
  readFileSync(new URL(`../../../../../${FILE}`, import.meta.url), 'utf8')
) as { runs: Recorded[] };

const opOf = ({ operation, key }: Recorded): HeapOp => {
  switch (operation) {
    case 'insert':
      if (key === undefined) throw new Error(`${FILE}: an insert has no key`);
      return ins(key);
    case 'pop':
      return POP;
    case 'rebuild':
      return REBUILD;
    default:
      return operation satisfies never;
  }
};

const CASES = RUNS.map((run) => {
  const op = opOf(run);
  return { ...run, op, call: callText(run.order, op, run.start) };
});

describe(FILE, () => {
  it('has every operation in both orders, on heaps of 0, 1, 2 and 15 keys, and every step on each of its lines', () => {
    const seen = new Set(
      RUNS.flatMap(({ order, operation, start, steps }) => [
        `${order} ${operation} on ${start.length}`,
        ...steps.map(({ kind, line }) => `${order} ${operation} ${kind} ${line}`),
      ])
    );
    const wanted = (['max', 'min'] as const).flatMap((order) =>
      [
        ...['insert', 'pop', 'rebuild'].flatMap((operation) =>
          [0, 1, 2, 15].map((length) => `${operation} on ${length}`)
        ),
        ...['heapFull 3', 'append 6', 'compareParent 9', 'swap 10', 'settled 13', 'settled 7'].map(
          (step) => `insert ${step}`
        ),
        ...['empty 3', 'takeRoot 5', 'poppedLast 8', 'moveLastToRoot 10'].map((s) => `pop ${s}`),
        ...['compareChildren 18', 'swap 19', 'settled 25'].map((step) => `pop ${step}`),
        ...['startRebuild 7', 'append 10', 'compareParent 13', 'swap 14'].map(
          (step) => `rebuild ${step}`
        ),
        ...['reinserted 17', 'reinserted 11', 'rebuilt 21'].map((step) => `rebuild ${step}`),
      ].map((what) => `${order} ${what}`)
    );
    expect(RUNS.length, `${FILE}: runs`).toBe(94);
    expect(
      wanted.filter((what) => !seen.has(what)),
      `${FILE}: what no run covers, as "order operation on length" or "order operation step line"`
    ).toEqual([]);
  });
});

describe('the C gives the steps the page showed for the Rust heap', () => {
  it.each(CASES)('$call', ({ order, op, start, call, steps, comparisons, swaps }) => {
    const got = openHeap(order).run(op.kind, start, ...(op.kind === 'insert' ? [op.key] : []));
    expect(
      got,
      `${call}: each step's line, kind, places and the array after it.\nRecorded:\n${describeHeapSteps(steps)}\nActual:\n${describeHeapSteps(got)}`
    ).toEqual(steps);
    const count = (...kinds: HeapStep['kind'][]) =>
      got.filter(({ kind }) => kinds.includes(kind)).length;
    expect(
      { comparisons: count('compareParent', 'compareChildren'), swaps: count('swap') },
      `${call}: its comparisons and swaps, against the page's counts at the end`
    ).toEqual({ comparisons, swaps });
  });
});

describe('test/heapModel.ts gives the steps the page showed for the Rust heap', () => {
  it.each(CASES)('$call', ({ order, op, start, call, steps, comparisons, swaps }) => {
    const model = expectedSteps(order, op, start);
    expect(
      model,
      `${call} as test/heapModel.ts and stopsFor work it out.\nRecorded:\n${describeHeapSteps(steps)}\nWorked out:\n${describeHeapSteps(model)}`
    ).toEqual(steps);
    const answer = heapAnswer(order, start, op);
    expect(
      { items: answer.items, comparisons: answer.comparisons, swaps: answer.swaps },
      `heapAnswer for ${call}: the array left and the counts, against the recording's`
    ).toEqual({ items: steps.at(-1)?.keys, comparisons, swaps });
  });
});
