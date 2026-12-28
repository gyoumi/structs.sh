import { isDeepStrictEqual } from 'node:util';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  type HashOp,
  type HashSlot,
  loadCrumbs,
  runHashTableStepLog,
} from '@/Services/crumbs/crumbs';
import { HASH_TABLE_RECORDINGS, readHashTableRecordings } from '@/test/hashTableRecordings';
import {
  callText,
  CAPACITY,
  describeHashSteps,
  E,
  K,
  type LinedStep,
  runOp,
  T,
  withSlots,
} from '@/test/hashTables';
import { createRng } from '@/test/sortingParity';
import { lineForStep, snippetFor } from '../util/stepLines';
import { openHashTable } from './hashTableProgram';

// linear_probing.c against what the page plays today: the log of the Rust hash table and the lines of
// util/stepLines.ts. Step 10b (section 27 of docs/structs-compiler.md) removes those and this whole file.
// hashSteps.rustRecordings.test.ts stays.

const OPERATIONS = ['insert', 'search', 'delete'] as const;
const TABLES = 700;

beforeAll(() => loadCrumbs());

/** The steps the page plays today, with their lines, and the table the operation leaves. */
const rustRun = (op: HashOp, start: readonly HashSlot[]) => {
  const { steps, slots } = runHashTableStepLog({ capacity: CAPACITY, slots: [...start], op });
  const lined = steps.map((step, i): LinedStep => {
    const probed = steps.slice(0, i).findLast((before) => before.kind === 'probe');
    return { ...step, line: lineForStep(op.kind, step, probed?.slot ?? null) };
  });
  return { steps: lined, end: slots };
};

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
  const rust = rustRun(op, start);
  const want = withSlots(rust.steps, start, rust.end);
  const got = runOp(op, start);
  return isDeepStrictEqual(got, want)
    ? []
    : [
        `${callText(op, start)}: expected\n${describeHashSteps(want)}\nbut the C gives\n${describeHashSteps(got)}`,
      ];
};

describe.each(OPERATIONS)('%s, against today’s page', (kind) => {
  it('shows the same code', () => {
    expect(
      openHashTable().code(kind),
      `openHashTable().code('${kind}') against util/codeSnippets.ts`
    ).toBe(snippetFor(kind));
  });

  it('gives Rust’s steps, today’s lines and Rust’s table on random tables', () => {
    const runs = Array.from({ length: TABLES }, (_, i) => randomRun(kind, 20261228 + i));
    const endings = new Set(
      runs.map(({ op, start }) => {
        const last = rustRun(op, start).steps.at(-1);
        return `${last?.kind} ${last?.line}`;
      })
    );
    expect(
      [...endings].sort(),
      `test setup: how Rust's ${kind} ends on the ${TABLES} random tables, as "step line"`
    ).toEqual(
      {
        insert: ['alreadyPresent 7', 'place 21', 'tableFull 18'],
        search: ['found 9', 'notFound 12', 'notFound 6'],
        delete: ['markTombstone 9', 'notFound 13', 'notFound 6'],
      }[kind]
    );
    const problems = runs.flatMap(problemOf);
    expect(
      problems.slice(0, 2),
      `${kind}: ${problems.length} of ${TABLES} runs differ from the Rust log in a step's kind, order, places, line or table; the first:\n${problems[0]}`
    ).toEqual([]);
  });
});

it(`${HASH_TABLE_RECORDINGS} has what the Rust hash table and today’s page say`, () => {
  const { code, runs } = readHashTableRecordings();
  const problems = runs.flatMap(({ op, start, end, steps }) =>
    isDeepStrictEqual({ steps, end }, rustRun(op, start)) ? [] : [callText(op, start)]
  );
  expect(
    problems,
    `${HASH_TABLE_RECORDINGS}: runs whose steps, lines or table after aren't what runHashTableStepLog and lineForStep give`
  ).toEqual([]);
  expect(
    OPERATIONS.map((kind) => code[kind].join('\n')),
    `${HASH_TABLE_RECORDINGS}: its code for insert, search and delete, against util/codeSnippets.ts`
  ).toEqual(OPERATIONS.map(snippetFor));
});
