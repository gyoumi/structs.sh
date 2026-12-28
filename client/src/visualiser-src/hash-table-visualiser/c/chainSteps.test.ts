import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { openSession } from '@/Services/debugger/wasm/session';
import {
  chainCallText,
  chains,
  type Chains,
  describeChainSteps,
  type LinedChainStep,
  runChainOp,
  withChains,
} from '@/test/chainedTables';
import { chainAnswer } from '@/test/chainModel';
import { del, find, type HashOp, ins } from '@/test/hashTables';
import { createRng } from '@/test/sortingParity';
import { chainSteps } from './chainSteps';
import separateChaining from './separate_chaining.c?session';

// The steps of separate_chaining.c, worked by hand from the table of steps in section 28 of docs/structs-compiler.md
// (11b), and on random tables against test/chainModel.ts. chainSteps.rustRecordings.test.ts checks that model, and runs of
// the C, against what v2's page showed for its Rust table.

const hash = (key: number, index: number): LinedChainStep => ({
  line: 2,
  kind: 'computeHash',
  key,
  capacity: 11,
  index,
});
const visit = (line: number, bucket: number, position: number, key: number): LinedChainStep => ({
  line,
  kind: 'visit',
  bucket,
  position,
  key,
});

const START = chains({ 0: [0, 11], 1: [12, 23, 34], 5: [16] });
const withBucket = (bucket: number, keys: number[]) =>
  START.map((chain, b) => (b === bucket ? keys : chain));

const CASES: { name: string; op: HashOp; steps: LinedChainStep[]; end?: Chains }[] = [
  {
    name: 'an insert into an empty chain points the bucket at the node, on line 14',
    op: ins(7),
    steps: [hash(7, 7), { line: 14, kind: 'append', key: 7, bucket: 7, position: 0 }],
    end: withBucket(7, [7]),
  },
  {
    name: 'an insert past the last node links it to the new one, on line 16',
    op: ins(45),
    steps: [
      hash(45, 1),
      visit(6, 1, 0, 12),
      visit(6, 1, 1, 23),
      visit(6, 1, 2, 34),
      { line: 16, kind: 'append', key: 45, bucket: 1, position: 3 },
    ],
    end: withBucket(1, [12, 23, 34, 45]),
  },
  {
    name: 'an insert stops at the node that holds the key already',
    op: ins(23),
    steps: [
      hash(23, 1),
      visit(6, 1, 0, 12),
      visit(6, 1, 1, 23),
      { line: 7, kind: 'alreadyPresent', key: 23, bucket: 1, position: 1 },
    ],
  },
  {
    name: 'a search stops at its key',
    op: find(12),
    steps: [
      hash(12, 1),
      visit(5, 1, 0, 12),
      { line: 6, kind: 'found', key: 12, bucket: 1, position: 0 },
    ],
  },
  {
    name: 'a search past the last node has no step for the while that ends it',
    op: find(27),
    steps: [hash(27, 5), visit(5, 5, 0, 16), { line: 10, kind: 'notFound', key: 27, bucket: 5 }],
  },
  {
    name: 'a delete of the first node points the bucket past it on line 13, then frees it',
    op: del(12),
    steps: [
      hash(12, 1),
      visit(5, 1, 0, 12),
      { line: 13, kind: 'unlink', key: 12, bucket: 1, position: 0 },
      { line: 17, kind: 'free', key: 12, bucket: 1, position: 0 },
    ],
    end: withBucket(1, [23, 34]),
  },
  {
    name: 'a delete of a later node points the one before past it on line 15, then frees it where it was',
    op: del(23),
    steps: [
      hash(23, 1),
      visit(5, 1, 0, 12),
      visit(5, 1, 1, 23),
      { line: 15, kind: 'unlink', key: 23, bucket: 1, position: 1 },
      { line: 17, kind: 'free', key: 23, bucket: 1, position: 1 },
    ],
    end: withBucket(1, [12, 34]),
  },
  {
    name: 'a delete from an empty chain visits nothing',
    op: del(9),
    steps: [hash(9, 9), { line: 10, kind: 'notFound', key: 9, bucket: 9 }],
  },
];

it.each(CASES)('$name', ({ op, steps, end = START }) => {
  const want = withChains(steps, START, end);
  const got = runChainOp(op, START);
  expect(
    got,
    `${chainCallText(op, START)}: each step's line, kind, places and the table after it.\nExpected:\n${describeChainSteps(want)}\nActual:\n${describeChainSteps(got)}`
  ).toStrictEqual(want);
});

/** Up to `longest` keys in each bucket: its own, in any order, or half the time any at all. */
const randomRun = (kind: HashOp['kind'], seed: number): { op: HashOp; start: Chains } => {
  const next = createRng(seed);
  const longest = [1, 3, 9][next(3)];
  const anywhere = next(2) === 0;
  const start = Array.from({ length: 11 }, (_, b) => {
    const keys = Array.from({ length: next(longest + 1) }, () =>
      anywhere ? next(100) : 11 * next(9) + b
    );
    return anywhere ? keys : [...new Set(keys)];
  });
  const held = start.flat();
  const key = held.length > 0 && next(3) > 0 ? held[next(held.length)] : next(100);
  return { op: { kind, key }, start };
};

it.each(['insert', 'search', 'delete'] as const)(
  'gives the right steps for %s on 500 random tables',
  (kind) => {
    const runs = Array.from({ length: 500 }, (_, seed) => randomRun(kind, seed));
    const problems = runs.flatMap(({ op, start }) => {
      const { steps, chains: end } = chainAnswer(start, op);
      const want = withChains(steps, start, end);
      const got = runChainOp(op, start);
      return isDeepStrictEqual(got, want)
        ? []
        : [
            `${chainCallText(op, start)}: expected\n${describeChainSteps(want)}\nbut the C gives\n${describeChainSteps(got)}`,
          ];
    });
    expect(
      problems.slice(0, 2),
      `${kind}: ${problems.length} of ${runs.length} random tables went wrong; the first two`
    ).toEqual([]);
  }
);

describe('chainSteps', () => {
  const session = openSession(separateChaining, { statementLimit: 8 });
  const stepsOf = (name: string, ...args: number[]) => {
    const operation = session.visual.operations.find((o) => o.function === name);
    const { list } = session.visual;
    if (!operation || !list) throw new Error(`separate_chaining.c has no ${name}, or no list`);
    const run = session.call(name, ...args);
    return { end: run.end, steps: chainSteps(run, operation, list) };
  };

  it('has no steps for push, which only builds tables', () => {
    expect(
      stepsOf('push', 3, 3),
      'push(3, 3): how it ended, and its steps, none though it has a line 2'
    ).toEqual({ end: { returned: true }, steps: [] });
  });

  it('has no steps for a run that didn’t return', () => {
    session.apply('push', 3, 3);
    session.apply('push', 3, 14);
    expect(
      stepsOf('search', 25),
      'search(25) past two nodes, stopped at 8 statements: how it ended, and its steps'
    ).toEqual({ end: { stepLimit: 8 }, steps: [] });
  });
});
