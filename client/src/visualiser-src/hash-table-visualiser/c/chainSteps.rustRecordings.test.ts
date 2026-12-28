import { describe, expect, it } from 'vitest';
import {
  chainCallText,
  describeChains,
  describeChainSteps,
  pictureOfChains,
  runChainOp,
  withChains,
} from '@/test/chainedTables';
import { chainAnswer } from '@/test/chainModel';
import { asTheCHasThem, CHAIN_RECORDINGS, readChainRecordings } from '@/test/chainRecordings';
import { openChainedTable } from './chainingProgram';

// What v2's page showed when it played its Rust table's log of separate chaining (game-server/crumbs/src/hash_chaining.rs
// on the hash-table-v2 branch): each step and the line marked at it. Replayed through separate_chaining.c, for step 11b
// (section 28 of docs/structs-compiler.md), and through test/chainModel.ts, the reference of the other chaining tests.

const OPERATIONS = ['insert', 'search', 'delete'] as const;

const { code, runs: RUNS } = readChainRecordings();
const CASES = RUNS.map(({ op, start, end, steps }, i) => ({
  op,
  start,
  end,
  steps: asTheCHasThem(steps),
  call: `${i + 1}: ${chainCallText(op, start)}`,
}));

const wrongBucket = (start: number[][]) =>
  start.some((keys, b) => keys.some((key) => key % 11 !== b));
const keyTwice = (start: number[][]) => new Set(start.flat()).size < start.flat().length;

describe(CHAIN_RECORDINGS, () => {
  it('has every step of every operation on each of its lines', () => {
    const seen = new Set(
      CASES.flatMap(({ op, steps }) => steps.map(({ kind, line }) => `${op.kind} ${kind} ${line}`))
    );
    expect(RUNS.length, `${CHAIN_RECORDINGS}: runs`).toBe(136);
    expect(
      [...seen].sort(),
      `${CHAIN_RECORDINGS}: each "operation step line" its runs have, an unlink as two`
    ).toEqual(
      [
        ...['computeHash 2', 'visit 6', 'alreadyPresent 7', 'append 14', 'append 16'].map(
          (step) => `insert ${step}`
        ),
        ...['computeHash 2', 'visit 5', 'found 6', 'notFound 10'].map((step) => `search ${step}`),
        ...['computeHash 2', 'visit 5', 'notFound 10', 'unlink 13', 'unlink 15', 'free 17'].map(
          (step) => `delete ${step}`
        ),
      ].sort()
    );
  });

  it('has deletes at every node of a chain of 10, and keys out of their bucket and there twice', () => {
    const deleted = CASES.flatMap(({ op, start, steps }) =>
      steps.flatMap((step) =>
        step.kind === 'unlink' && start[op.key % 11].length === 10 ? [step.position] : []
      )
    );
    const tables = { wrong: wrongBucket, twice: keyTwice };
    const many = Object.fromEntries(
      Object.entries(tables).map(([name, has]) => [
        name,
        RUNS.filter((r) => has(r.start)).length > 9,
      ])
    );
    expect(
      { deleted: [...new Set(deleted)].sort((a, b) => a - b), ...many },
      `${CHAIN_RECORDINGS}: which nodes of a 10-node chain are deleted, and whether ten runs or more start with a key out of its bucket, and with one twice`
    ).toEqual({ deleted: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], wrong: true, twice: true });
  });
});

describe('separate_chaining.c does what v2’s page showed for its Rust table', () => {
  it.each(OPERATIONS)('shows the same code for %s, word for word', (operation) => {
    expect(
      openChainedTable().code(operation).split('\n'),
      `openChainedTable().code('${operation}'), a line at a time, against the C v2's page showed`
    ).toEqual(code[operation]);
  });

  it.each(CASES)('$call', ({ op, start, end, steps, call }) => {
    const want = withChains(steps, start, end);
    const got = runChainOp(op, start);
    expect(
      got,
      `Run ${call}, which leaves ${pictureOfChains(end)}: each step's line, kind, places and the table after it.\nRecorded:\n${describeChainSteps(want)}\nActual:\n${describeChainSteps(got)}`
    ).toStrictEqual(want);
  });
});

describe('test/chainModel.ts gives what v2’s page showed for its Rust table', () => {
  it.each(CASES)('$call', ({ op, start, end, steps, call }) => {
    const answer = chainAnswer(start, op);
    expect(answer.steps, `The model's steps for run ${call}`).toStrictEqual(steps);
    expect(describeChains(answer.chains), `The model's table after run ${call}`).toEqual(
      describeChains(end)
    );
  });
});
