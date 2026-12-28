import { describe, expect, it } from 'vitest';
import { hashTableAnswer } from '@/test/hashTableModel';
import { HASH_TABLE_RECORDINGS, readHashTableRecordings } from '@/test/hashTableRecordings';
import {
  callText,
  describeHashSteps,
  type HashOp,
  type LinedStep,
  pictureOf,
  runOp,
  withSlots,
} from '@/test/hashTables';
import { openHashTable } from './hashTableProgram';

// What the page showed for 111 operations when it played the Rust hash table's log
// (game-server/crumbs/src/hash_table.rs): each step and the line marked at it. Recorded on 28 December 2026, before the
// page's link to that table went in step 10b (section 27 of docs/structs-compiler.md). They are replayed through
// linear_probing.c, and check test/hashTableModel.ts, the reference of the other hash table tests. The page has changed
// on purpose in one way since, which SINCE_THEN and lineToday below hold.

const { code, runs: RUNS } = readHashTableRecordings();
const OPERATIONS = ['insert', 'search', 'delete'] as const;

/**
 * What step 10c changed on purpose: a delete that stops at an empty bucket now leaves the loop there and prints "Not
 * found" on line 13, where it used to return on line 6 without printing. So line 6 of delete's code is not the recorded
 * one, and the `notFound` of such a delete is on line 13. Everything else is still as recorded.
 */
const SINCE_THEN = {
  code: { line: 6, recorded: '            return;', today: '            break;' },
  notFound: { recorded: 6, today: 13 },
};

const lineToday = ({ kind }: HashOp, step: LinedStep, before: LinedStep | undefined): number =>
  kind === 'delete' &&
  step.kind === 'notFound' &&
  step.line === SINCE_THEN.notFound.recorded &&
  before?.kind === 'probe' &&
  before.slot.kind === 'empty'
    ? SINCE_THEN.notFound.today
    : step.line;

const CASES = RUNS.map(({ op, start, end, steps }, i) => ({
  op,
  start,
  end,
  steps: steps.map((step, at) => ({ ...step, line: lineToday(op, step, steps[at - 1]) })),
  call: `${i + 1}: ${callText(op, start)}`,
}));

describe(HASH_TABLE_RECORDINGS, () => {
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
    const scan = [
      'computeHash 2',
      'probe empty 5',
      'probe occupied 8',
      'probe tombstone 8',
      'notFound 6',
    ];
    const wanted = [
      ...['computeHash 2', 'probe occupied 6', 'alreadyPresent 7', 'probe tombstone 9'],
      ...['probe tombstone 10', 'probe empty 12', 'tableFull 18', 'place 21'],
    ].map((step) => `insert ${step}`);
    expect(RUNS.length, `${HASH_TABLE_RECORDINGS}: runs`).toBe(111);
    expect(
      [...seen].sort(),
      `${HASH_TABLE_RECORDINGS}: each "operation step line" its runs have, with the bucket a probe looks at`
    ).toEqual(
      [
        ...wanted,
        ...[...scan, 'found 9', 'notFound 12'].map((step) => `search ${step}`),
        ...[...scan, 'markTombstone 9', 'notFound 13'].map((step) => `delete ${step}`),
      ].sort()
    );
  });

  it('has runs round the end of the table, past every bucket, and of an insert into each kind of bucket', () => {
    const indexes = RUNS.map(({ steps }) =>
      steps.flatMap((step) => (step.kind === 'probe' ? [step.index] : []))
    );
    const count = (of: (run: (typeof RUNS)[number], probed: number[]) => boolean) =>
      RUNS.filter((run, i) => of(run, indexes[i])).length;
    const byOperation = OPERATIONS.map((kind) => ({
      kind,
      wraps: count(({ op }, probed) => op.kind === kind && probed.at(-1)! < probed[0]) > 2,
      all: count(({ op }, probed) => op.kind === kind && probed.length === 11) > 2,
    }));
    expect(
      byOperation,
      `${HASH_TABLE_RECORDINGS}: whether more than two runs of each operation go round the end, and past all 11 buckets`
    ).toEqual(OPERATIONS.map((kind) => ({ kind, wraps: true, all: true })));
    const placed = (over: boolean) =>
      count(({ steps }) =>
        steps.some((step) => step.kind === 'place' && step.replacedTombstone === over)
      );
    expect(
      { overTombstone: placed(true) > 2, intoEmpty: placed(false) > 2 },
      `${HASH_TABLE_RECORDINGS}: whether more than two inserts end over a tombstone, and in an empty bucket`
    ).toEqual({ overTombstone: true, intoEmpty: true });
  });
});

describe('the C does what the page showed for the Rust hash table, but for the end of a delete at an empty bucket', () => {
  it.each(OPERATIONS)('shows the same code for %s, but for line 6 of delete', (operation) => {
    const today = openHashTable().code(operation).split('\n');
    const recorded = code[operation];
    expect(
      today.length,
      `openHashTable().code('${operation}'): how many lines, against the C the page showed`
    ).toBe(recorded.length);
    expect(
      recorded.flatMap((line, i) =>
        line === today[i] ? [] : [{ line: i + 1, recorded: line, today: today[i] }]
      ),
      `openHashTable().code('${operation}'): the lines that aren't those the page showed`
    ).toEqual(operation === 'delete' ? [SINCE_THEN.code] : []);
  });

  it('expects another line than the recorded one only at the last step of the 14 deletes that stop at an empty bucket', () => {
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
      `${HASH_TABLE_RECORDINGS}: each step this test expects on another line than the recorded one, and how many steps follow it`
    ).toEqual(Array.from({ length: 14 }, () => 'delete notFound 6 to 13, 0 left'));
  });

  it.each(CASES)('$call', ({ op, start, end, steps, call }) => {
    const want = withSlots(steps, start, end);
    const got = runOp(op, start);
    expect(
      got,
      `Run ${call}, which leaves ${pictureOf(end)}: each step's line, kind, places and the table after it.\nRecorded:\n${describeHashSteps(want)}\nActual:\n${describeHashSteps(got)}`
    ).toStrictEqual(want);
  });
});

describe('test/hashTableModel.ts gives what the page showed for the Rust hash table, but for the same line', () => {
  it.each(CASES)('$call', ({ op, start, end, steps, call }) => {
    const { steps: got, slots, probes } = hashTableAnswer(start, op);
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
