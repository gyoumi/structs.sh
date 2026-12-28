import { describe, expect, it } from 'vitest';
import { hashTableAnswer } from '@/test/hashTableModel';
import {
  HASH_TABLE_RECORDINGS,
  readHashTableRecordings,
  type RecordedStep,
} from '@/test/hashTableRecordings';
import {
  C_FILE,
  callText,
  describeHashSteps,
  type HashOp,
  type LinedStep,
  pictureOf,
  runOp,
  STRATEGIES,
  withSlots,
} from '@/test/hashTables';
import { openHashTable } from './hashTableProgram';

// What the page showed when it played the Rust hash table's log (game-server/crumbs/src/hash_table.rs): each step and
// the line marked at it. Linear probing's was recorded on 28 December 2026, before the page's link to that table went in
// step 10b (section 27 of docs/structs-compiler.md). Quadratic probing's and double hashing's are the hash-table-v2
// branch's, for step 11a (section 28). They are replayed through each strategy's C, and check test/hashTableModel.ts, the
// reference of the other hash table tests. The page differs from them on purpose in two ways, which SINCE_THEN,
// lineToday and stepToday below hold.

const OPERATIONS = ['insert', 'search', 'delete'] as const;

/**
 * What step 10c changed on purpose: a delete that stops at an empty bucket now leaves the loop there and prints "Not
 * found" on line 13, where it used to return on line 6 without printing. So line 6 of delete's code is not the recorded
 * one, and the `notFound` of such a delete is on line 13. Double hashing's lines are one lower. Everything else is still
 * as recorded.
 */
const SINCE_THEN = {
  code: { line: 6, recorded: '            return;', today: '            break;' },
  notFound: { recorded: 6, today: 13 },
};

/** How much lower double hashing's lines are, after its second hash on line 3. `deletes` stop at an empty bucket. */
const ABOUT = {
  linear: { runs: 111, lower: 0, deletes: 14 },
  quadratic: { runs: 123, lower: 0, deletes: 18 },
  double: { runs: 125, lower: 1, deletes: 17 },
} as const;

const lineToday = (
  { kind }: HashOp,
  step: RecordedStep,
  before: RecordedStep | undefined,
  lower: number
): number =>
  kind === 'delete' &&
  step.kind === 'notFound' &&
  step.line === SINCE_THEN.notFound.recorded + lower &&
  before?.kind === 'probe' &&
  before.slot.kind === 'empty'
    ? SINCE_THEN.notFound.today + lower
    : step.line;

/** The other difference on purpose: the C's second hash has no `modulus`, which was always 7 and never shown. */
const stepToday = (step: RecordedStep): LinedStep => {
  if (step.kind !== 'computeSecondHash') return step;
  const { line, kind, key, step: distance } = step;
  return { line, kind, key, step: distance };
};

describe.each(STRATEGIES)('%s probing', (strategy) => {
  const FILE = HASH_TABLE_RECORDINGS[strategy];
  const { code, runs: RUNS } = readHashTableRecordings(strategy);
  const { lower, deletes, runs: howMany } = ABOUT[strategy];
  const CASES = RUNS.map(({ op, start, end, steps }, i) => ({
    op,
    start,
    end,
    steps: steps.map((step, at) => ({
      ...stepToday(step),
      line: lineToday(op, step, steps[at - 1], lower),
    })),
    call: `${i + 1}: ${callText(op, start, strategy)}`,
  }));
  const PROBED = RUNS.map(({ steps }) =>
    steps.flatMap((step) => (step.kind === 'probe' ? [step.index] : []))
  );
  const count = (of: (run: (typeof RUNS)[number], probed: number[]) => boolean) =>
    RUNS.filter((run, i) => of(run, PROBED[i])).length;

  describe(FILE, () => {
    it('has every step of every operation on each of its lines', () => {
      const seen = new Set(
        RUNS.flatMap(({ op, steps }) =>
          steps.map((step) =>
            [op.kind, step.kind, step.kind === 'probe' ? step.slot.kind : '', step.line]
              .filter((part) => part !== '')
              .join(' ')
          )
        )
      );
      const hashes =
        strategy === 'double' ? ['computeHash 2', 'computeSecondHash 3'] : ['computeHash 2'];
      const scan = [
        ...hashes,
        `probe empty ${5 + lower}`,
        `probe occupied ${8 + lower}`,
        `probe tombstone ${8 + lower}`,
        `notFound ${6 + lower}`,
      ];
      const insert = [
        ...hashes,
        `probe occupied ${6 + lower}`,
        `alreadyPresent ${7 + lower}`,
        `probe tombstone ${9 + lower}`,
        `probe tombstone ${10 + lower}`,
        `probe empty ${12 + lower}`,
        `tableFull ${18 + lower}`,
        `place ${21 + lower}`,
      ];
      const search = [...scan, `found ${9 + lower}`, `notFound ${12 + lower}`];
      const remove = [...scan, `markTombstone ${9 + lower}`, `notFound ${13 + lower}`];
      expect(RUNS.length, `${FILE}: runs`).toBe(howMany);
      expect(
        [...seen].sort(),
        `${FILE}: each "operation step line" its runs have, with the bucket a probe looks at`
      ).toEqual(
        [
          ...insert.map((step) => `insert ${step}`),
          ...search.map((step) => `search ${step}`),
          ...remove.map((step) => `delete ${step}`),
        ].sort()
      );
    });

    it('has runs that go left, make all 11 probes, and insert into each kind of bucket', () => {
      const byOperation = OPERATIONS.map((kind) => ({
        kind,
        left: count(({ op }, p) => op.kind === kind && p.some((at, i) => at < p[i - 1])) > 2,
        all: count(({ op }, probed) => op.kind === kind && probed.length === 11) > 2,
      }));
      expect(
        byOperation,
        `${FILE}: whether more than two runs of each operation go left between two probes, and make all 11`
      ).toEqual(OPERATIONS.map((kind) => ({ kind, left: true, all: true })));
      const placed = (over: boolean) =>
        count(({ steps }) =>
          steps.some((step) => step.kind === 'place' && step.replacedTombstone === over)
        );
      expect(
        { overTombstone: placed(true) > 2, intoEmpty: placed(false) > 2 },
        `${FILE}: whether more than two inserts end over a tombstone, and in an empty bucket`
      ).toEqual({ overTombstone: true, intoEmpty: true });
    });
  });

  describe(`${C_FILE[strategy]} does what the page showed for the Rust hash table, but for the end of a delete at an empty bucket`, () => {
    it.each(OPERATIONS)('shows the same code for %s, but for that line of delete', (operation) => {
      const call = `openHashTable('${strategy}').code('${operation}')`;
      const today = openHashTable(strategy).code(operation).split('\n');
      const recorded = code[operation];
      expect(today.length, `${call}: how many lines, against the C the page showed`).toBe(
        recorded.length
      );
      expect(
        recorded.flatMap((line, i) =>
          line === today[i] ? [] : [{ line: i + 1, recorded: line, today: today[i] }]
        ),
        `${call}: the lines that aren't those the page showed`
      ).toEqual(
        operation === 'delete' ? [{ ...SINCE_THEN.code, line: SINCE_THEN.code.line + lower }] : []
      );
    });

    it(`expects another line than the recorded one only at the last step of the ${deletes} deletes that stop at an empty bucket`, () => {
      const moved = RUNS.flatMap(({ op, steps }, i) =>
        steps.flatMap(({ kind, line }, at) =>
          CASES[i].steps[at].line === line
            ? []
            : [
                `${op.kind} ${kind} ${line} to ${CASES[i].steps[at].line}, ${steps.length - 1 - at} left`,
              ]
        )
      );
      expect(
        moved,
        `${FILE}: each step this test expects on another line than the recorded one, and how many steps follow it`
      ).toEqual(
        Array.from(
          { length: deletes },
          () => `delete notFound ${6 + lower} to ${13 + lower}, 0 left`
        )
      );
    });

    it.each(CASES)('$call', ({ op, start, end, steps, call }) => {
      const want = withSlots(steps, start, end);
      const got = runOp(op, start, strategy);
      expect(
        got,
        `Run ${call}, which leaves ${pictureOf(end)}: each step's line, kind, places and the table after it.\nRecorded:\n${describeHashSteps(want)}\nActual:\n${describeHashSteps(got)}`
      ).toStrictEqual(want);
    });
  });

  describe('test/hashTableModel.ts gives what the page showed for the Rust hash table, but for the same line', () => {
    it.each(CASES)('$call', ({ op, start, end, steps, call }) => {
      const { steps: got, slots, probes } = hashTableAnswer(start, op, strategy);
      expect(
        describeHashSteps(withSlots(got, start, slots)),
        `The model's answer for run ${call}, with the table after it on the last step`
      ).toBe(describeHashSteps(withSlots(steps, start, end)));
      expect(got, `The model's steps for run ${call}`).toStrictEqual(steps);
      expect(probes, `The model's probe count for run ${call}`).toBe(
        steps.filter(({ kind }) => kind === 'probe').length
      );
    });
  });
});

it('the recorded second hash always divides by 7, the modulus this test leaves out', () => {
  const modulus = readHashTableRecordings('double').runs.flatMap(({ steps }) =>
    steps.flatMap((step) => (step.kind === 'computeSecondHash' ? [step.modulus] : []))
  );
  expect(
    { of: modulus.length, values: [...new Set(modulus)] },
    `${HASH_TABLE_RECORDINGS.double}: how many second hashes there are, and every modulus they have`
  ).toEqual({ of: ABOUT.double.runs, values: [7] });
});

it('quadratic runs see a remembered tombstone and a full bucket again, and fill up with empty buckets left', () => {
  const { runs } = readHashTableRecordings('quadratic');
  const again = (kind: 'tombstone' | 'occupied') =>
    runs.filter(({ op, steps }) => {
      const seen = steps.flatMap((step) =>
        step.kind === 'probe' && step.slot.kind === kind ? [step.index] : []
      );
      return op.kind === 'insert' && new Set(seen).size < seen.length;
    }).length;
  const fullWithRoom = runs.filter(
    ({ start, steps }) =>
      steps.at(-1)?.kind === 'tableFull' && start.some(({ kind }) => kind === 'empty')
  ).length;
  expect(
    { tombstone: again('tombstone') > 2, full: again('occupied') > 2, fullWithRoom },
    `${HASH_TABLE_RECORDINGS.quadratic}: whether more than two inserts probe a tombstone twice, and a full bucket twice, and how many end in "Table is full" with an empty bucket left`
  ).toEqual({ tombstone: true, full: true, fullWithRoom: 2 });
});

it('double hashing runs have every step from 1 to 7', () => {
  const steps = readHashTableRecordings('double').runs.flatMap((run) =>
    run.steps.flatMap((step) => (step.kind === 'computeSecondHash' ? [step.step] : []))
  );
  expect(
    [...new Set(steps)].sort(),
    `${HASH_TABLE_RECORDINGS.double}: every second hash its runs have`
  ).toEqual([1, 2, 3, 4, 5, 6, 7]);
});
