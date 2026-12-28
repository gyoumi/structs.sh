import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { hashTableAnswer } from '@/test/hashTableModel';
import {
  callText,
  CAPACITY,
  describeHashSteps,
  E,
  type HashOp,
  K,
  runOp,
  T,
  withSlots,
} from '@/test/hashTables';
import { createRng } from '@/test/sortingParity';
import type { HashSlot } from './hashTableStep';

// The steps of linear_probing.c on 700 random tables for each operation, against test/hashTableModel.ts.
// hashSteps.rustRecordings.test.ts checks that model, and fewer runs of the C, against the Rust table the page used to
// play from.

const OPERATIONS = ['insert', 'search', 'delete'] as const;
const TABLES = 700;

type Run = { op: HashOp; start: HashSlot[] };

/**
 * A table with any key in any bucket, often one no operations could make, and half the time a key that is in it.
 * Up to six in ten buckets are empty, and a third of the tables have none.
 */
const randomRun = (kind: HashOp['kind'], seed: number): Run => {
  const next = createRng(seed);
  const empty = [0, 1, 6][seed % 3];
  const tombstones = [0, 2, 5, 9][next(4)];
  const range = [12, 30, 100][next(3)];
  const start = Array.from({ length: CAPACITY }, (): HashSlot => {
    if (next(10) < empty) return E;
    return next(10) < tombstones ? T : K(next(range));
  });
  const keys = start.flatMap((slot) => (slot.kind === 'occupied' ? [slot.key] : []));
  const key = keys.length > 0 && next(2) === 0 ? keys[next(keys.length)] : next(range);
  return { op: { kind, key }, start };
};

const problemOf = ({ op, start }: Run): string[] => {
  const { steps, slots } = hashTableAnswer(start, op);
  const want = withSlots(steps, start, slots);
  const got = runOp(op, start);
  return isDeepStrictEqual(got, want)
    ? []
    : [
        `${callText(op, start)}: expected\n${describeHashSteps(want)}\nbut the C gives\n${describeHashSteps(got)}`,
      ];
};

describe.each(OPERATIONS)('linear_probing.c, %s', (kind) => {
  it('gives the right steps, lines and tables on random tables', () => {
    const runs = Array.from({ length: TABLES }, (_, i) => randomRun(kind, 20261228 + i));
    const endings = new Set(
      runs.map(({ op, start }) => {
        const [before, last] = hashTableAnswer(start, op).steps.slice(-2);
        const ending = `${last.kind} ${last.line}`;
        if (last.kind !== 'notFound' || before.kind !== 'probe') return ending;
        return `${ending} ${before.slot.kind === 'empty' ? 'at an empty bucket' : 'after every bucket'}`;
      })
    );
    expect(
      [...endings].sort(),
      `test setup: how ${kind} should end on the ${TABLES} random tables, as "step line", and where a miss stopped looking`
    ).toEqual(
      {
        insert: ['alreadyPresent 7', 'place 21', 'tableFull 18'],
        search: ['found 9', 'notFound 12 after every bucket', 'notFound 6 at an empty bucket'],
        delete: [
          'markTombstone 9',
          'notFound 13 after every bucket',
          'notFound 13 at an empty bucket',
        ],
      }[kind]
    );
    const problems = runs.flatMap(problemOf);
    expect(
      problems.slice(0, 2),
      `${kind}: ${problems.length} of ${TABLES} runs differ from test/hashTableModel.ts in a step's kind, order, places, line or table; the first:\n${problems[0]}`
    ).toEqual([]);
  });
});
