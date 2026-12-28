import { describe, expect, it } from 'vitest';
import type { HashOp, HashSlot } from '@/Services/crumbs/crumbs';
import { openSession, type Session } from '@/Services/debugger/wasm/session';
import {
  callText,
  CAPACITY,
  describeHashSteps,
  E,
  K,
  type LinedStep,
  runOp,
  T,
  table,
  withSlots,
} from '@/test/hashTables';
import { type HashOperation, hashSteps } from './hashSteps';
import linearProbing from './linear_probing.c?session';

// Every step of short runs of linear_probing.c, worked by hand from the C and the table in section 27 of
// docs/structs-compiler.md. The runs reach every row of that table. A key's own bucket is key % 11.
// hashSteps.rustRecordings.test.ts checks many more tables.

const hash = (key: number, index: number): LinedStep => ({
  line: 2,
  kind: 'computeHash',
  key,
  capacity: 11,
  index,
});

/** A probe on `line`, the `probeNumber`th, of `slot` in bucket `index`. */
const probe = (
  line: number,
  probeNumber: number,
  index: number,
  slot: HashSlot,
  firstTombstone: number | null = null
): LinedStep => ({ line, kind: 'probe', index, slot, probeNumber, firstTombstone });

const place = (key: number, index: number, replacedTombstone: boolean): LinedStep => ({
  line: 21,
  kind: 'place',
  key,
  index,
  replacedTombstone,
});

const insert = (key: number): HashOp => ({ kind: 'insert', key });
const search = (key: number): HashOp => ({ kind: 'search', key });
const remove = (key: number): HashOp => ({ kind: 'delete', key });

/** Bucket i holds i, and `other` is what the buckets it names hold instead. */
const full = (other: Record<number, HashSlot> = {}) =>
  Array.from({ length: CAPACITY }, (_, i) => other[i] ?? K(i));

const DELETED_ALL = Array.from({ length: CAPACITY }, () => T);

/** The buckets from 3 round to 2, the order in which 14 tries them. */
const FROM_3 = [3, 4, 5, 6, 7, 8, 9, 10, 0, 1, 2];

type Case = {
  name: string;
  op: HashOp;
  start: HashSlot[];
  steps: LinedStep[];
  /** The table after, if the operation changes it. */
  end?: HashSlot[];
};

const INSERTS: Case[] = [
  {
    name: 'into its own bucket',
    op: insert(14),
    start: table(),
    steps: [hash(14, 3), probe(12, 1, 3, E), place(14, 3, false)],
    end: table({ 3: K(14) }),
  },
  {
    name: 'of 0, which an empty bucket’s memory also holds',
    op: insert(0),
    start: table(),
    steps: [hash(0, 0), probe(12, 1, 0, E), place(0, 0, false)],
    end: table({ 0: K(0) }),
  },
  {
    name: 'past two full buckets',
    op: insert(25),
    start: table({ 3: K(3), 4: K(15) }),
    steps: [
      hash(25, 3),
      probe(6, 1, 3, K(3)),
      probe(6, 2, 4, K(15)),
      probe(12, 3, 5, E),
      place(25, 5, false),
    ],
    end: table({ 3: K(3), 4: K(15), 5: K(25) }),
  },
  {
    name: 'round the end of the table',
    op: insert(21),
    start: table({ 10: K(10), 0: K(32) }),
    steps: [
      hash(21, 10),
      probe(6, 1, 10, K(10)),
      probe(6, 2, 0, K(32)),
      probe(12, 3, 1, E),
      place(21, 1, false),
    ],
    end: table({ 10: K(10), 0: K(32), 1: K(21) }),
  },
  {
    name: 'over the first tombstone, with another after it',
    op: insert(3),
    start: table({ 3: K(14), 4: T, 5: K(16), 6: T }),
    steps: [
      hash(3, 3),
      probe(6, 1, 3, K(14)),
      probe(10, 2, 4, T, 4),
      probe(6, 3, 5, K(16), 4),
      probe(9, 4, 6, T, 4),
      probe(12, 5, 7, E, 4),
      place(3, 4, true),
    ],
    end: table({ 3: K(14), 4: K(3), 5: K(16), 6: T }),
  },
  {
    name: 'over a tombstone in bucket 0, reached round the end',
    op: insert(98),
    start: table({ 10: K(10), 0: T }),
    steps: [
      hash(98, 10),
      probe(6, 1, 10, K(10)),
      probe(10, 2, 0, T, 0),
      probe(12, 3, 1, E, 0),
      place(98, 0, true),
    ],
    end: table({ 10: K(10), 0: K(98) }),
  },
  {
    name: 'of a key that is in its own bucket',
    op: insert(14),
    start: table({ 3: K(14) }),
    steps: [
      hash(14, 3),
      probe(6, 1, 3, K(14)),
      { line: 7, kind: 'alreadyPresent', key: 14, index: 3 },
    ],
  },
  {
    name: 'of a key that is past a tombstone, which stays',
    op: insert(14),
    start: table({ 3: T, 4: K(14) }),
    steps: [
      hash(14, 3),
      probe(10, 1, 3, T, 3),
      probe(6, 2, 4, K(14), 3),
      { line: 7, kind: 'alreadyPresent', key: 14, index: 4 },
    ],
  },
  {
    name: 'into a full table',
    op: insert(14),
    start: full(),
    steps: [
      hash(14, 3),
      ...FROM_3.map((index, i) => probe(6, i + 1, index, K(index))),
      { line: 18, kind: 'tableFull', key: 14 },
    ],
  },
  {
    name: 'into the last bucket tried, a tombstone with no empty bucket after it',
    op: insert(14),
    start: full({ 2: T }),
    steps: [
      hash(14, 3),
      ...FROM_3.slice(0, 10).map((index, i) => probe(6, i + 1, index, K(index))),
      probe(10, 11, 2, T, 2),
      place(14, 2, true),
    ],
    end: full({ 2: K(14) }),
  },
  {
    name: 'into a table of only tombstones',
    op: insert(14),
    start: DELETED_ALL,
    steps: [
      hash(14, 3),
      probe(10, 1, 3, T, 3),
      ...FROM_3.slice(1).map((index, i) => probe(9, i + 2, index, T, 3)),
      place(14, 3, true),
    ],
    end: DELETED_ALL.map((slot, i) => (i === 3 ? K(14) : slot)),
  },
];

/** A search and a delete try the same buckets on the same lines, and differ in how they end. */
const scans = (kind: 'search' | 'delete'): Case[] => {
  const op = kind === 'search' ? search : remove;
  const hit = (key: number, index: number): LinedStep => ({
    line: 9,
    kind: kind === 'search' ? 'found' : 'markTombstone',
    key,
    index,
  });
  const atEmpty = (key: number): LinedStep => ({ line: 6, kind: 'notFound', key });
  const afterAll = (key: number): LinedStep => ({
    line: kind === 'search' ? 12 : 13,
    kind: 'notFound',
    key,
  });
  const without = (start: HashSlot[], index: number) =>
    kind === 'search' ? undefined : start.map((slot, i) => (i === index ? T : slot));
  const own = table({ 3: K(14), 4: K(4) });
  const past = table({ 9: K(9), 10: T, 0: K(20), 1: K(1) });
  return [
    {
      name: 'of a key in its own bucket',
      op: op(14),
      start: own,
      steps: [hash(14, 3), probe(8, 1, 3, K(14)), hit(14, 3)],
      end: without(own, 3),
    },
    {
      name: 'past another key and a tombstone, round the end of the table',
      op: op(20),
      start: past,
      steps: [
        hash(20, 9),
        probe(8, 1, 9, K(9)),
        probe(8, 2, 10, T),
        probe(8, 3, 0, K(20)),
        hit(20, 0),
      ],
      end: without(past, 0),
    },
    {
      name: 'of a key whose own bucket is empty',
      op: op(14),
      start: table(),
      steps: [hash(14, 3), probe(5, 1, 3, E), atEmpty(14)],
    },
    {
      name: 'of a key that isn’t there, up to an empty bucket',
      op: op(25),
      start: table({ 3: K(3), 4: T, 5: K(14) }),
      steps: [
        hash(25, 3),
        probe(8, 1, 3, K(3)),
        probe(8, 2, 4, T),
        probe(8, 3, 5, K(14)),
        probe(5, 4, 6, E),
        atEmpty(25),
      ],
    },
    {
      name: 'of a key that is after an empty bucket, which it never reaches',
      op: op(14),
      start: table({ 3: K(3), 5: K(14) }),
      steps: [hash(14, 3), probe(8, 1, 3, K(3)), probe(5, 2, 4, E), atEmpty(14)],
    },
    {
      name: 'of 0 where its bucket is a tombstone, whose memory may hold 0',
      op: op(0),
      start: table({ 0: T }),
      steps: [hash(0, 0), probe(8, 1, 0, T), probe(5, 2, 1, E), atEmpty(0)],
    },
    {
      name: 'of a key that isn’t in a full table',
      op: op(14),
      start: full({ 6: T }),
      steps: [
        hash(14, 3),
        ...FROM_3.map((index, i) => probe(8, i + 1, index, index === 6 ? T : K(index))),
        afterAll(14),
      ],
    },
    {
      name: 'of the first of two equal keys',
      op: op(14),
      start: table({ 4: K(14), 3: K(3), 5: K(14) }),
      steps: [hash(14, 3), probe(8, 1, 3, K(3)), probe(8, 2, 4, K(14)), hit(14, 4)],
      end: without(table({ 4: K(14), 3: K(3), 5: K(14) }), 4),
    },
  ];
};

describe.each([
  { operation: 'insert', cases: INSERTS },
  { operation: 'search', cases: scans('search') },
  { operation: 'delete', cases: scans('delete') },
])('the steps of $operation', ({ operation, cases }) => {
  it.each(cases)(`${operation} $name`, ({ op, start, steps, end = start }) => {
    const want = withSlots(steps, start, end);
    const got = runOp(op, start);
    expect(
      got,
      `${callText(op, start)}: each step's line, kind, places and the table after it.\nExpected:\n${describeHashSteps(want)}\nActual:\n${describeHashSteps(got)}`
    ).toStrictEqual(want);
  });
});

describe('several operations on one table', () => {
  const stepsOf = (session: Session, name: HashOperation, ...args: number[]) => {
    const operation = session.visual.operations.find((o) => o.function === name);
    if (!operation) throw new Error(`linear_probing.c has no ${name}`);
    return hashSteps(session.call(name, ...args), operation);
  };

  it('no longer finds a deleted key, though its bucket’s memory still holds it, and inserts it there again', () => {
    const session = openSession(linearProbing);
    const has14 = table({ 3: K(14) });
    const deleted = table({ 3: T });
    const both = [probe(8, 1, 3, T), probe(5, 2, 4, E)];
    const notFound: LinedStep = { line: 6, kind: 'notFound', key: 14 };
    const wanted: [HashOperation, ReturnType<typeof withSlots>][] = [
      ['insert', withSlots([hash(14, 3), probe(12, 1, 3, E), place(14, 3, false)], table(), has14)],
      [
        'delete',
        withSlots(
          [
            hash(14, 3),
            probe(8, 1, 3, K(14)),
            { line: 9, kind: 'markTombstone', key: 14, index: 3 },
          ],
          has14,
          deleted
        ),
      ],
      ['search', withSlots([hash(14, 3), ...both, notFound], deleted, deleted)],
      ['delete', withSlots([hash(14, 3), ...both, notFound], deleted, deleted)],
      [
        'insert',
        withSlots(
          [hash(14, 3), probe(10, 1, 3, T, 3), probe(12, 2, 4, E, 3), place(14, 3, true)],
          deleted,
          has14
        ),
      ],
    ];
    wanted.forEach(([name, want], i) => {
      const got = stepsOf(session, name, 14);
      expect(
        got,
        `${name}(14), operation ${i + 1} of insert, delete, search, delete and insert of 14 in one session.\nExpected:\n${describeHashSteps(want)}\nActual:\n${describeHashSteps(got)}`
      ).toStrictEqual(want);
    });
  });

  it('has no steps for set, which only builds tables', () => {
    expect(
      stepsOf(openSession(linearProbing), 'set', 3, 14, 1),
      'hashSteps of set(3, 14, OCCUPIED)'
    ).toEqual([]);
  });

  it('has no steps for a run that didn’t return', () => {
    const session = openSession(linearProbing, { statementLimit: 8 });
    const operation = session.visual.operations.find((o) => o.function === 'search');
    if (!operation) throw new Error('linear_probing.c has no search');
    session.apply('set', 3, 3, 1);
    session.apply('set', 4, 4, 1);
    const run = session.call('search', 14);
    expect(
      run.end,
      'search(14) past two full buckets, stopped at 8 statements: how it ended'
    ).toEqual({ stepLimit: 8 });
    expect(run.steps.length, 'test setup: steps recorded before the limit').toBeGreaterThan(3);
    expect(
      hashSteps(run, operation),
      'hashSteps of search(14), stopped at 8 statements after its first probe'
    ).toEqual([]);
  });
});
