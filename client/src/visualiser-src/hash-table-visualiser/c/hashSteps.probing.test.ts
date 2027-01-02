import { describe, expect, it } from 'vitest';
import { openSession } from '@/Services/debugger/wasm/session';
import {
  callText,
  describeHashSteps,
  E,
  type HashOp,
  ins,
  K,
  type LinedStep,
  runOp,
  T,
  table,
  withSlots,
} from '@/test/hashTables';
import doubleHashing from './double_hashing.c?session';
import { hashSteps } from './hashSteps';
import type { HashSlot, ProbingStrategy } from './hashTableStep';

// What quadratic probing and double hashing do that linear probing doesn't, worked by hand from section 28 of
// docs/structs-compiler.md. hashSteps.rustRecordings.test.ts and hashSteps.random.test.ts check many more runs of both.

const probe = (
  line: number,
  probeNumber: number,
  index: number,
  slot: HashSlot,
  firstTombstone: number | null = null
): LinedStep => ({ line, kind: 'probe', index, slot, probeNumber, firstTombstone });

type Case = {
  name: string;
  strategy: ProbingStrategy;
  op: HashOp;
  start: HashSlot[];
  steps: LinedStep[];
  end?: HashSlot[];
};

/** 66 starts at 0, and quadratic probing takes it to 0, 1, 4, 9, 5, 3, 3, 5, 9, 4 and 1. */
const REACHED = { 0: K(0), 1: K(11), 3: K(55), 4: K(22), 5: K(44), 9: K(33) };

const CASES: Case[] = [
  {
    name: 'a quadratic insert that sees its remembered tombstone again, which is line 9 and not line 10',
    strategy: 'quadratic',
    op: ins(66),
    start: table({ ...REACHED, 3: T }),
    steps: [
      { line: 2, kind: 'computeHash', key: 66, capacity: 11, index: 0 },
      probe(6, 1, 0, K(0)),
      probe(6, 2, 1, K(11)),
      probe(6, 3, 4, K(22)),
      probe(6, 4, 9, K(33)),
      probe(6, 5, 5, K(44)),
      probe(10, 6, 3, T, 3),
      probe(9, 7, 3, T, 3),
      probe(6, 8, 5, K(44), 3),
      probe(6, 9, 9, K(33), 3),
      probe(6, 10, 4, K(22), 3),
      probe(6, 11, 1, K(11), 3),
      { line: 21, kind: 'place', key: 66, index: 3, replacedTombstone: true },
    ],
    end: table({ ...REACHED, 3: K(66) }),
  },
  {
    name: 'a quadratic insert that finds the table full after 11 probes, with five buckets empty',
    strategy: 'quadratic',
    op: ins(66),
    start: table(REACHED),
    steps: [
      { line: 2, kind: 'computeHash', key: 66, capacity: 11, index: 0 },
      ...([0, 1, 4, 9, 5, 3, 3, 5, 9, 4, 1] as const).map((index, i) =>
        probe(6, i + 1, index, REACHED[index])
      ),
      { line: 18, kind: 'tableFull', key: 66 },
    ],
  },
  {
    name: 'a double hashing insert in steps of 5, with its second hash on line 3 and the rest a line lower',
    strategy: 'double',
    op: ins(23),
    start: table({ 1: K(12), 6: T }),
    steps: [
      { line: 2, kind: 'computeHash', key: 23, capacity: 11, index: 1 },
      { line: 3, kind: 'computeSecondHash', key: 23, step: 5 },
      probe(7, 1, 1, K(12)),
      probe(11, 2, 6, T, 6),
      probe(13, 3, 0, E, 6),
      { line: 22, kind: 'place', key: 23, index: 6, replacedTombstone: true },
    ],
    end: table({ 1: K(12), 6: K(23) }),
  },
];

it.each(CASES)('$name', ({ strategy, op, start, steps, end = start }) => {
  const want = withSlots(steps, start, end);
  const got = runOp(op, start, strategy);
  expect(
    got,
    `${callText(op, start, strategy)}: each step's line, kind, places and the table after it.\nExpected:\n${describeHashSteps(want)}\nActual:\n${describeHashSteps(got)}`
  ).toStrictEqual(want);
});

describe('hashSteps of double_hashing.c', () => {
  const session = openSession(doubleHashing, { statementLimit: 8 });
  const stepsOf = (name: string, ...args: number[]) => {
    const operation = session.visual.operations.find((o) => o.function === name);
    if (!operation) throw new Error(`double_hashing.c has no ${name}`);
    const run = session.call(name, ...args);
    return { end: run.end, steps: hashSteps(run, operation, 'double') };
  };

  it('has no steps for set, which only builds tables', () => {
    expect(
      stepsOf('set', 3, 3, 1),
      'set(3, 3, OCCUPIED): how it ended, and its steps, none though it has a line 3'
    ).toEqual({ end: { returned: true }, steps: [] });
  });

  it('has no steps for a run that didn’t return', () => {
    session.apply('set', 3, 3, 1);
    session.apply('set', 10, 10, 1);
    expect(
      stepsOf('search', 14),
      'search(14) past two full buckets, stopped at 8 statements: how it ended, and its steps'
    ).toEqual({ end: { stepLimit: 8 }, steps: [] });
  });
});
