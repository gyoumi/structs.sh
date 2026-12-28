import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { hashTableAnswer } from '@/test/hashTableModel';
import {
  C_FILE,
  callText,
  CAPACITY,
  describeHashSteps,
  E,
  type HashOp,
  K,
  runOp,
  STRATEGIES,
  T,
  withSlots,
} from '@/test/hashTables';
import { createRng } from '@/test/sortingParity';
import type { HashSlot, ProbingStrategy } from './hashTableStep';

// The steps of each strategy's C on 700 random tables for each operation, against test/hashTableModel.ts.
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

const problemOf = ({ op, start }: Run, strategy: ProbingStrategy): string[] => {
  const { steps, slots } = hashTableAnswer(start, op, strategy);
  const want = withSlots(steps, start, slots);
  const got = runOp(op, start, strategy);
  return isDeepStrictEqual(got, want)
    ? []
    : [
        `${callText(op, start, strategy)}: expected\n${describeHashSteps(want)}\nbut the C gives\n${describeHashSteps(got)}`,
      ];
};

const CASES = STRATEGIES.flatMap((strategy) => OPERATIONS.map((kind) => ({ strategy, kind })));

describe.each(CASES)('the C of $strategy probing, $kind', ({ strategy, kind }) => {
  it('gives the right steps, lines and tables on random tables', () => {
    const runs = Array.from({ length: TABLES }, (_, i) => randomRun(kind, 20261228 + i));
    const endings = new Set(
      runs.map(({ op, start }) => {
        const [before, last] = hashTableAnswer(start, op, strategy).steps.slice(-2);
        const ending = `${last.kind} ${last.line}`;
        if (last.kind !== 'notFound' || before.kind !== 'probe') return ending;
        return `${ending} ${before.slot.kind === 'empty' ? 'at an empty bucket' : 'after every probe'}`;
      })
    );
    // Double hashing's second hash is on line 3, so what follows is a line lower.
    const lower = strategy === 'double' ? 1 : 0;
    expect(
      [...endings].sort(),
      `test setup: how ${strategy} ${kind} should end on the ${TABLES} random tables, as "step line", and where a miss stopped looking`
    ).toEqual(
      {
        insert: [`alreadyPresent ${7 + lower}`, `place ${21 + lower}`, `tableFull ${18 + lower}`],
        search: [
          `found ${9 + lower}`,
          `notFound ${12 + lower} after every probe`,
          `notFound ${6 + lower} at an empty bucket`,
        ],
        delete: [
          `markTombstone ${9 + lower}`,
          `notFound ${13 + lower} after every probe`,
          `notFound ${13 + lower} at an empty bucket`,
        ],
      }[kind].sort()
    );
    const problems = runs.flatMap((run) => problemOf(run, strategy));
    expect(
      problems.slice(0, 2),
      `${C_FILE[strategy]}, ${kind}: ${problems.length} of ${TABLES} runs differ from test/hashTableModel.ts in a step's kind, order, places, line or table; the first:\n${problems[0]}`
    ).toEqual([]);
  });
});
