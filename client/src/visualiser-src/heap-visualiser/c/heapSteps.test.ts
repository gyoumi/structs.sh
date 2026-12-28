import { describe, expect, it } from 'vitest';
import { openSession, type OperationEnd } from '@/Services/debugger/wasm/session';
import { type HeapOp, ins, POP, REBUILD } from '@/test/heapModel';
import { FIFTEEN } from '@/test/heapScene';
import { callText, describeHeapSteps } from '@/test/heapSteps';
import type { HeapOrder } from '../util/heapState';
import { type HeapStep, openHeap } from './heapProgram';
import { heapSteps } from './heapSteps';
import maxHeap from './max_heap.c?session';

// Every step of short runs of max_heap.c and min_heap.c, worked by hand from the C and the table in section 26 of
// docs/structs-compiler.md. The runs reach every row of that table. They are written for a max-heap; a min-heap's are
// the same with every key k as 99 - k, which turns each comparison round. heapSteps.rustRecordings.test.ts and
// heapSteps.random.test.ts check many more heaps.

type Case = { name: string; op: HeapOp; start: number[]; steps: HeapStep[] };

const CASES: Case[] = [
  {
    name: 'insert into a full heap returns at once',
    op: ins(1),
    start: FIFTEEN,
    steps: [{ line: 3, kind: 'heapFull', keys: FIFTEEN }],
  },
  {
    name: 'insert into an empty heap never enters the loop',
    op: ins(42),
    start: [],
    steps: [
      { line: 6, kind: 'append', key: 42, index: 0, keys: [42] },
      { line: 7, kind: 'settled', index: 0, keys: [42] },
    ],
  },
  {
    name: 'insert that settles at once',
    op: ins(40),
    start: [50, 30],
    steps: [
      { line: 6, kind: 'append', key: 40, index: 2, keys: [50, 30, 40] },
      { line: 9, kind: 'compareParent', index: 2, parent: 0, keys: [50, 30, 40] },
      { line: 13, kind: 'settled', index: 2, keys: [50, 30, 40] },
    ],
  },
  {
    name: 'insert of a key equal to its parent, which stays below it',
    op: ins(50),
    start: [50],
    steps: [
      { line: 6, kind: 'append', key: 50, index: 1, keys: [50, 50] },
      { line: 9, kind: 'compareParent', index: 1, parent: 0, keys: [50, 50] },
      { line: 13, kind: 'settled', index: 1, keys: [50, 50] },
    ],
  },
  {
    name: 'insert that sifts part way',
    op: ins(35),
    start: [50, 30, 40],
    steps: [
      { line: 6, kind: 'append', key: 35, index: 3, keys: [50, 30, 40, 35] },
      { line: 9, kind: 'compareParent', index: 3, parent: 1, keys: [50, 30, 40, 35] },
      { line: 10, kind: 'swap', parent: 1, child: 3, keys: [50, 35, 40, 30] },
      { line: 9, kind: 'compareParent', index: 1, parent: 0, keys: [50, 35, 40, 30] },
      { line: 13, kind: 'settled', index: 1, keys: [50, 35, 40, 30] },
    ],
  },
  {
    name: 'insert that sifts to the root, where the loop ends',
    op: ins(60),
    start: [50, 30, 40],
    steps: [
      { line: 6, kind: 'append', key: 60, index: 3, keys: [50, 30, 40, 60] },
      { line: 9, kind: 'compareParent', index: 3, parent: 1, keys: [50, 30, 40, 60] },
      { line: 10, kind: 'swap', parent: 1, child: 3, keys: [50, 60, 40, 30] },
      { line: 9, kind: 'compareParent', index: 1, parent: 0, keys: [50, 60, 40, 30] },
      { line: 10, kind: 'swap', parent: 0, child: 1, keys: [60, 50, 40, 30] },
      { line: 7, kind: 'settled', index: 0, keys: [60, 50, 40, 30] },
    ],
  },
  {
    name: 'pop from an empty heap',
    op: POP,
    start: [],
    steps: [{ line: 3, kind: 'empty', keys: [] }],
  },
  {
    name: 'pop of the only key',
    op: POP,
    start: [42],
    steps: [
      { line: 5, kind: 'takeRoot', keys: [42] },
      { line: 8, kind: 'poppedLast', keys: [] },
    ],
  },
  {
    name: 'pop from two keys, which leaves nothing to compare',
    op: POP,
    start: [50, 30],
    steps: [
      { line: 5, kind: 'takeRoot', keys: [50, 30] },
      { line: 10, kind: 'moveLastToRoot', keys: [30] },
      { line: 25, kind: 'settled', index: 0, keys: [30] },
    ],
  },
  {
    name: 'pop that swaps with an only child',
    op: POP,
    start: [50, 40, 30],
    steps: [
      { line: 5, kind: 'takeRoot', keys: [50, 40, 30] },
      { line: 10, kind: 'moveLastToRoot', keys: [30, 40] },
      { line: 18, kind: 'compareChild', index: 0, child: 1, keys: [30, 40] },
      { line: 19, kind: 'swap', parent: 0, child: 1, keys: [40, 30] },
      { line: 25, kind: 'settled', index: 1, keys: [40, 30] },
    ],
  },
  {
    name: 'pop that stays above an only child',
    op: POP,
    start: [50, 30, 40],
    steps: [
      { line: 5, kind: 'takeRoot', keys: [50, 30, 40] },
      { line: 10, kind: 'moveLastToRoot', keys: [40, 30] },
      { line: 18, kind: 'compareChild', index: 0, child: 1, keys: [40, 30] },
      { line: 25, kind: 'settled', index: 0, keys: [40, 30] },
    ],
  },
  {
    name: 'pop that swaps right, then with an only child',
    op: POP,
    start: [90, 70, 80, 60, 50, 75, 40],
    steps: [
      { line: 5, kind: 'takeRoot', keys: [90, 70, 80, 60, 50, 75, 40] },
      { line: 10, kind: 'moveLastToRoot', keys: [40, 70, 80, 60, 50, 75] },
      {
        line: 15,
        kind: 'compareChildren',
        index: 0,
        left: 1,
        right: 2,
        best: 2,
        keys: [40, 70, 80, 60, 50, 75],
      },
      { line: 18, kind: 'compareChild', index: 0, child: 2, keys: [40, 70, 80, 60, 50, 75] },
      { line: 19, kind: 'swap', parent: 0, child: 2, keys: [80, 70, 40, 60, 50, 75] },
      { line: 18, kind: 'compareChild', index: 2, child: 5, keys: [80, 70, 40, 60, 50, 75] },
      { line: 19, kind: 'swap', parent: 2, child: 5, keys: [80, 70, 75, 60, 50, 40] },
      { line: 25, kind: 'settled', index: 5, keys: [80, 70, 75, 60, 50, 40] },
    ],
  },
  {
    name: 'pop with equal children takes the left one, then breaks',
    op: POP,
    start: [90, 50, 50, 10, 20],
    steps: [
      { line: 5, kind: 'takeRoot', keys: [90, 50, 50, 10, 20] },
      { line: 10, kind: 'moveLastToRoot', keys: [20, 50, 50, 10] },
      {
        line: 15,
        kind: 'compareChildren',
        index: 0,
        left: 1,
        right: 2,
        best: 1,
        keys: [20, 50, 50, 10],
      },
      { line: 18, kind: 'compareChild', index: 0, child: 1, keys: [20, 50, 50, 10] },
      { line: 19, kind: 'swap', parent: 0, child: 1, keys: [50, 20, 50, 10] },
      { line: 18, kind: 'compareChild', index: 1, child: 3, keys: [50, 20, 50, 10] },
      { line: 25, kind: 'settled', index: 1, keys: [50, 20, 50, 10] },
    ],
  },
  {
    name: 'pop that swaps left, then stays above two children, the right one the better',
    op: POP,
    start: [90, 80, 50, 20, 30, 45, 40],
    steps: [
      { line: 5, kind: 'takeRoot', keys: [90, 80, 50, 20, 30, 45, 40] },
      { line: 10, kind: 'moveLastToRoot', keys: [40, 80, 50, 20, 30, 45] },
      {
        line: 15,
        kind: 'compareChildren',
        index: 0,
        left: 1,
        right: 2,
        best: 1,
        keys: [40, 80, 50, 20, 30, 45],
      },
      { line: 18, kind: 'compareChild', index: 0, child: 1, keys: [40, 80, 50, 20, 30, 45] },
      { line: 19, kind: 'swap', parent: 0, child: 1, keys: [80, 40, 50, 20, 30, 45] },
      {
        line: 15,
        kind: 'compareChildren',
        index: 1,
        left: 3,
        right: 4,
        best: 4,
        keys: [80, 40, 50, 20, 30, 45],
      },
      { line: 18, kind: 'compareChild', index: 1, child: 4, keys: [80, 40, 50, 20, 30, 45] },
      { line: 25, kind: 'settled', index: 1, keys: [80, 40, 50, 20, 30, 45] },
    ],
  },
  {
    name: 'pop of keys that are all equal swaps nothing',
    op: POP,
    start: [50, 50, 50, 50],
    steps: [
      { line: 5, kind: 'takeRoot', keys: [50, 50, 50, 50] },
      { line: 10, kind: 'moveLastToRoot', keys: [50, 50, 50] },
      {
        line: 15,
        kind: 'compareChildren',
        index: 0,
        left: 1,
        right: 2,
        best: 1,
        keys: [50, 50, 50],
      },
      { line: 18, kind: 'compareChild', index: 0, child: 1, keys: [50, 50, 50] },
      { line: 25, kind: 'settled', index: 0, keys: [50, 50, 50] },
    ],
  },
  {
    name: 'rebuild of an empty heap, which only starts',
    op: REBUILD,
    start: [],
    steps: [{ line: 7, kind: 'startRebuild', keys: [] }],
  },
  {
    name: 'rebuild of one key, which ends as that key goes back in',
    op: REBUILD,
    start: [42],
    steps: [
      { line: 7, kind: 'startRebuild', keys: [] },
      { line: 10, kind: 'append', key: 42, index: 0, keys: [42] },
      { line: 11, kind: 'reinserted', index: 0, keys: [42] },
    ],
  },
  {
    name: 'rebuild where each key ends at the root, on the loop’s line',
    op: REBUILD,
    start: [10, 20, 30],
    steps: [
      { line: 7, kind: 'startRebuild', keys: [] },
      { line: 10, kind: 'append', key: 10, index: 0, keys: [10] },
      { line: 11, kind: 'reinserted', index: 0, keys: [10] },
      { line: 10, kind: 'append', key: 20, index: 1, keys: [10, 20] },
      { line: 13, kind: 'compareParent', index: 1, parent: 0, keys: [10, 20] },
      { line: 14, kind: 'swap', parent: 0, child: 1, keys: [20, 10] },
      { line: 11, kind: 'reinserted', index: 0, keys: [20, 10] },
      { line: 10, kind: 'append', key: 30, index: 2, keys: [20, 10, 30] },
      { line: 13, kind: 'compareParent', index: 2, parent: 0, keys: [20, 10, 30] },
      { line: 14, kind: 'swap', parent: 0, child: 2, keys: [30, 10, 20] },
      { line: 11, kind: 'reinserted', index: 0, keys: [30, 10, 20] },
    ],
  },
  {
    name: 'rebuild where a key swaps, then breaks',
    op: REBUILD,
    start: [10, 30, 40, 35],
    steps: [
      { line: 7, kind: 'startRebuild', keys: [] },
      { line: 10, kind: 'append', key: 10, index: 0, keys: [10] },
      { line: 11, kind: 'reinserted', index: 0, keys: [10] },
      { line: 10, kind: 'append', key: 30, index: 1, keys: [10, 30] },
      { line: 13, kind: 'compareParent', index: 1, parent: 0, keys: [10, 30] },
      { line: 14, kind: 'swap', parent: 0, child: 1, keys: [30, 10] },
      { line: 11, kind: 'reinserted', index: 0, keys: [30, 10] },
      { line: 10, kind: 'append', key: 40, index: 2, keys: [30, 10, 40] },
      { line: 13, kind: 'compareParent', index: 2, parent: 0, keys: [30, 10, 40] },
      { line: 14, kind: 'swap', parent: 0, child: 2, keys: [40, 10, 30] },
      { line: 11, kind: 'reinserted', index: 0, keys: [40, 10, 30] },
      { line: 10, kind: 'append', key: 35, index: 3, keys: [40, 10, 30, 35] },
      { line: 13, kind: 'compareParent', index: 3, parent: 1, keys: [40, 10, 30, 35] },
      { line: 14, kind: 'swap', parent: 1, child: 3, keys: [40, 35, 30, 10] },
      { line: 13, kind: 'compareParent', index: 1, parent: 0, keys: [40, 35, 30, 10] },
      { line: 17, kind: 'reinserted', index: 1, keys: [40, 35, 30, 10] },
    ],
  },
  {
    name: 'rebuild of equal keys, which break at once',
    op: REBUILD,
    start: [20, 20],
    steps: [
      { line: 7, kind: 'startRebuild', keys: [] },
      { line: 10, kind: 'append', key: 20, index: 0, keys: [20] },
      { line: 11, kind: 'reinserted', index: 0, keys: [20] },
      { line: 10, kind: 'append', key: 20, index: 1, keys: [20, 20] },
      { line: 13, kind: 'compareParent', index: 1, parent: 0, keys: [20, 20] },
      { line: 17, kind: 'reinserted', index: 1, keys: [20, 20] },
    ],
  },
];

const flip = (key: number) => 99 - key;

const mirrored = ({ name, op, start, steps }: Case): Case => ({
  name,
  op: op.kind === 'insert' ? ins(flip(op.key)) : op,
  start: start.map(flip),
  steps: steps.map((step) => ({
    ...step,
    keys: step.keys.map(flip),
    ...(step.kind === 'append' ? { key: flip(step.key) } : {}),
  })),
});

const BOTH = CASES.flatMap((c) => [
  { ...c, order: 'max' as HeapOrder },
  { ...mirrored(c), order: 'min' as HeapOrder },
]);

describe('the steps of a run', () => {
  it.each(BOTH)('$order: $name', ({ order, op, start, steps }) => {
    const got = openHeap(order).run(op.kind, start, ...(op.kind === 'insert' ? [op.key] : []));
    expect(
      got,
      `${callText(order, op, start)}: each step's line in the operation's code, kind, places and the array after it.\nExpected:\n${describeHeapSteps(steps)}\nActual:\n${describeHeapSteps(got)}`
    ).toEqual(steps);
  });

  it.each(['max', 'min'] as const)('%s: append has none, as it only builds arrays', (order) => {
    const got = openHeap(order).run('append', [50, 40], 45);
    expect(
      got,
      `openHeap('${order}').run('append', [50, 40], 45): no steps.\nActual:\n${describeHeapSteps(got)}`
    ).toEqual([]);
  });

  it.each<{ why: string; end: OperationEnd }>([
    { why: 'crashed', end: { crashed: 'the test says so' } },
    { why: 'ran out of time', end: { timeLimit: 1000 } },
  ])('are none for a run that $why, whatever it recorded', ({ end }) => {
    const session = openSession(maxHeap);
    [50, 30].forEach((key) => session.apply('append', key));
    const operation = session.visual.operations.find((o) => o.function === 'insert');
    if (!operation) throw new Error('max_heap.c has no insert operation');
    const run = session.call('insert', 40);
    expect(
      heapSteps(run, operation).length,
      `heapSteps of insert(40) into [50, 30], which returned (its end is ${JSON.stringify(run.end)}): steps`
    ).toBe(3);
    const got = heapSteps({ ...run, end }, operation);
    expect(
      got,
      `heapSteps of the same run with its end as ${JSON.stringify(end)}: no steps.\nActual:\n${describeHeapSteps(got)}`
    ).toEqual([]);
  });
});
