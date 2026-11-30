import { beforeAll, describe, expect, expectTypeOf, it, vi } from 'vitest';
import {
  loadChallenges,
  runHashChainingStepLog,
  type ChainRunResult,
  type ChainStep,
  type HashChainingRequest,
  type HashOp,
} from './challenges';

/**
 * Needs the challenges wasm built first: `pnpm run challenges` from the repo root. Expected step logs
 * are worked by hand from the chaining contract in docs/hash-table-v2.md (1a): h(key) =
 * key.rem_euclid(capacity); the log is computeHash, one visit per node `curr` reaches from position 0,
 * then one of append, alreadyPresent, found, notFound or unlink. A walk stops at the node holding the
 * key, a new key is appended at the chain's old length, and delete unlinks the node. Tables have
 * capacity 11 unless a test says otherwise.
 */

const CAPACITY = 11;

/** Capacity-11 chains, empty apart from `filled` (bucket → keys). */
const chains = (filled: Record<number, number[]> = {}): number[][] =>
  Array.from({ length: CAPACITY }, (_, bucket) => filled[bucket] ?? []);

const insert = (key: number): HashOp => ({ kind: 'insert', key });
const search = (key: number): HashOp => ({ kind: 'search', key });
const remove = (key: number): HashOp => ({ kind: 'delete', key });

const hash = (key: number, index: number, capacity = CAPACITY): ChainStep => ({
  kind: 'computeHash',
  key,
  capacity,
  index,
});
const visit = (bucket: number, position: number, key: number): ChainStep => ({
  kind: 'visit',
  bucket,
  position,
  key,
});

const result = (after: number[][], steps: ChainStep[]): ChainRunResult => ({
  chains: after,
  steps,
  visits: steps.filter((step) => step.kind === 'visit').length,
});

/** `runHashChainingStepLog({capacity 11, chains [[],[12,23],...], insert(34)})`: the request in one line. */
const describeRequest = (request: HashChainingRequest) =>
  `runHashChainingStepLog({capacity ${request.capacity}, chains ${JSON.stringify(request.chains)}, ${request.op.kind}(${request.op.key})})`;

const outcome = (run: () => unknown) => {
  try {
    const value = run();
    if (value instanceof Promise) value.catch(() => undefined);
    return { threw: false as const, value };
  } catch (error) {
    return { threw: true as const, error };
  }
};

const shown = (run: ReturnType<typeof outcome>) =>
  run.threw
    ? `a thrown ${run.error instanceof Error ? `Error(${JSON.stringify(run.error.message)})` : String(run.error)}`
    : `a returned ${run.value instanceof Promise ? 'Promise' : JSON.stringify(run.value)}`;

const thrownMessage = (run: ReturnType<typeof outcome>) =>
  run.threw && run.error instanceof Error ? run.error.message : '';

const BASELINE: HashChainingRequest = {
  capacity: CAPACITY,
  chains: chains({ 1: [12, 23] }),
  op: insert(34),
};
const BASELINE_RESULT = result(chains({ 1: [12, 23, 34] }), [
  hash(34, 1),
  visit(1, 0, 12),
  visit(1, 1, 23),
  { kind: 'append', key: 34, bucket: 1, position: 2 },
]);

describe('chaining exports from ./challenges', () => {
  it('export runHashChainingStepLog, and types matching the wire shapes in docs/hash-table-v2.md (1a)', () => {
    expect(
      typeof runHashChainingStepLog,
      './challenges should export runHashChainingStepLog as a function'
    ).toBe('function');
    // The type checks below are enforced by `pnpm run tsc`, not at run time.
    expectTypeOf<HashChainingRequest>().toEqualTypeOf<{
      capacity: number;
      chains: number[][];
      op: HashOp;
    }>();
    expectTypeOf<ChainRunResult>().toEqualTypeOf<{
      chains: number[][];
      steps: ChainStep[];
      visits: number;
    }>();
    expectTypeOf<ChainStep>().toEqualTypeOf<
      | { kind: 'computeHash'; key: number; capacity: number; index: number }
      | { kind: 'visit'; bucket: number; position: number; key: number }
      | { kind: 'append'; key: number; bucket: number; position: number }
      | { kind: 'alreadyPresent'; key: number; bucket: number; position: number }
      | { kind: 'found'; key: number; bucket: number; position: number }
      | { kind: 'notFound'; key: number; bucket: number }
      | { kind: 'unlink'; key: number; bucket: number; position: number }
    >();
  });
});

describe('runHashChainingStepLog before loadChallenges', () => {
  it('throws synchronously, naming loadChallenges', async () => {
    vi.resetModules();
    const fresh = await import('./challenges');
    expect(
      fresh.isChallengesLoaded(),
      'a freshly imported challenges module: isChallengesLoaded() should be false before loadChallenges() is called'
    ).toBe(false);
    expect(
      typeof fresh.runHashChainingStepLog,
      './challenges should export runHashChainingStepLog as a function'
    ).toBe('function');
    const run = outcome(() => fresh.runHashChainingStepLog(BASELINE));
    expect(
      {
        threwError: run.threw && run.error instanceof Error,
        names: /loadChallenges|not loaded/i.test(thrownMessage(run)),
      },
      `${describeRequest(BASELINE)} before loadChallenges(): should throw an Error synchronously whose message mentions loadChallenges (or that the challenges wasm is not loaded); got ${shown(run)}`
    ).toEqual({ threwError: true, names: true });
  });

  it('runs once loadChallenges resolves', async () => {
    vi.resetModules();
    const fresh = await import('./challenges');
    await fresh.loadChallenges();
    const run = outcome(() => fresh.runHashChainingStepLog(BASELINE));
    expect(
      run,
      `${describeRequest(BASELINE)} after await loadChallenges() on a fresh module should return ${JSON.stringify(BASELINE_RESULT)}; got ${shown(run)}`
    ).toEqual({ threw: false, value: BASELINE_RESULT });
  });
});

describe('runHashChainingStepLog — hash-table-chaining through the wasm build', () => {
  beforeAll(async () => {
    await loadChallenges();
  });

  it('returns the result synchronously, not a Promise', () => {
    const run = outcome(() => runHashChainingStepLog(BASELINE));
    const value = run.threw ? undefined : run.value;
    expect(
      {
        threw: run.threw,
        isPromise: value instanceof Promise,
        thenType: typeof (value as { then?: unknown } | undefined)?.then,
      },
      `${describeRequest(BASELINE)} is synchronous, so it should return a plain ChainRunResult (no .then); got ${shown(run)}`
    ).toEqual({ threw: false, isPromise: false, thenType: 'undefined' });
  });

  type Case = { label: string; request: HashChainingRequest; expected: ChainRunResult };

  const three = chains({ 1: [12, 23, 34], 2: [13] });
  // The longest chain keys 0 to 99 can make: 0, 11, ..., 99 all hash to 0.
  const tenKeys = [0, 11, 22, 33, 44, 55, 66, 77, 88, 99];
  const ten = chains({ 0: tenKeys, 9: [9] });
  const walkTen = tenKeys.map((key, position) => visit(0, position, key));

  const CASES: Case[] = [
    {
      label: 'insert(34) visits 12 and 23 in bucket 1, then appends 34 at position 2',
      request: BASELINE,
      expected: BASELINE_RESULT,
    },
    {
      label: 'insert(16) into empty bucket 5: no visit, append at position 0',
      request: { capacity: CAPACITY, chains: chains({ 1: [12] }), op: insert(16) },
      expected: result(chains({ 1: [12], 5: [16] }), [
        hash(16, 5),
        { kind: 'append', key: 16, bucket: 5, position: 0 },
      ]),
    },
    {
      label: 'insert(34) finds 34 at the last node of bucket 1: alreadyPresent, chains unchanged',
      request: { capacity: CAPACITY, chains: three, op: insert(34) },
      expected: result(three, [
        hash(34, 1),
        visit(1, 0, 12),
        visit(1, 1, 23),
        visit(1, 2, 34),
        { kind: 'alreadyPresent', key: 34, bucket: 1, position: 2 },
      ]),
    },
    {
      label: 'search(23) finds 23 at position 1 of bucket 1',
      request: { capacity: CAPACITY, chains: three, op: search(23) },
      expected: result(three, [
        hash(23, 1),
        visit(1, 0, 12),
        visit(1, 1, 23),
        { kind: 'found', key: 23, bucket: 1, position: 1 },
      ]),
    },
    {
      label: 'search(45) walks all of bucket 1 and reports notFound with bucket 1',
      request: { capacity: CAPACITY, chains: three, op: search(45) },
      expected: result(three, [
        hash(45, 1),
        visit(1, 0, 12),
        visit(1, 1, 23),
        visit(1, 2, 34),
        { kind: 'notFound', key: 45, bucket: 1 },
      ]),
    },
    {
      label: 'delete(12) unlinks the first node of bucket 1, which closes up to [23, 34]',
      request: { capacity: CAPACITY, chains: three, op: remove(12) },
      expected: result(chains({ 1: [23, 34], 2: [13] }), [
        hash(12, 1),
        visit(1, 0, 12),
        { kind: 'unlink', key: 12, bucket: 1, position: 0 },
      ]),
    },
    {
      label: 'delete(9) looks in empty bucket 9: notFound, chains unchanged',
      request: { capacity: CAPACITY, chains: three, op: remove(9) },
      expected: result(three, [hash(9, 9), { kind: 'notFound', key: 9, bucket: 9 }]),
    },
    {
      label: 'search(16) looks in empty bucket 5: no visit, notFound with bucket 5',
      request: { capacity: CAPACITY, chains: three, op: search(16) },
      expected: result(three, [hash(16, 5), { kind: 'notFound', key: 16, bucket: 5 }]),
    },
    {
      label:
        'search(99) walks all 10 nodes of bucket 0 = [0, 11, ..., 99] and finds 99 at position 9',
      request: { capacity: CAPACITY, chains: ten, op: search(99) },
      expected: result(ten, [
        hash(99, 0),
        ...walkTen,
        { kind: 'found', key: 99, bucket: 0, position: 9 },
      ]),
    },
    {
      label:
        'delete(99) walks all 10 nodes of bucket 0 and unlinks the last, leaving [0, 11, ..., 88]',
      request: { capacity: CAPACITY, chains: ten, op: remove(99) },
      expected: result(chains({ 0: tenKeys.slice(0, 9), 9: [9] }), [
        hash(99, 0),
        ...walkTen,
        { kind: 'unlink', key: 99, bucket: 0, position: 9 },
      ]),
    },
    {
      label: 'insert(-12): -12 rem_euclid 11 is 10, so it is appended after -1 in bucket 10',
      request: { capacity: CAPACITY, chains: chains({ 10: [-1] }), op: insert(-12) },
      expected: result(chains({ 10: [-1, -12] }), [
        hash(-12, 10),
        visit(10, 0, -1),
        { kind: 'append', key: -12, bucket: 10, position: 1 },
      ]),
    },
    {
      label: 'search(4) with capacity 3 hashes to 1 and finds it at position 0',
      request: { capacity: 3, chains: [[], [4], [2]], op: search(4) },
      expected: result(
        [[], [4], [2]],
        [hash(4, 1, 3), visit(1, 0, 4), { kind: 'found', key: 4, bucket: 1, position: 0 }]
      ),
    },
  ];

  it.each(CASES)('$label', ({ label, request, expected }) => {
    const run = outcome(() => runHashChainingStepLog(request));
    expect(
      run,
      `${label}: ${describeRequest(request)} should return ${JSON.stringify(expected)}; got ${shown(run)}`
    ).toEqual({ threw: false, value: expected });
  });

  it('feeds result.chains across insert, insert, delete, search, insert', () => {
    const ops = [insert(12), insert(23), remove(12), search(23), insert(34)];
    const expectedLast: ChainStep[] = [
      { kind: 'append', key: 12, bucket: 1, position: 0 },
      { kind: 'append', key: 23, bucket: 1, position: 1 },
      { kind: 'unlink', key: 12, bucket: 1, position: 0 },
      { kind: 'found', key: 23, bucket: 1, position: 0 },
      { kind: 'append', key: 34, bucket: 1, position: 1 },
    ];
    const expectedVisits = [0, 1, 1, 1, 1];
    let current = chains();
    ops.forEach((op, i) => {
      const request = { capacity: CAPACITY, chains: current, op };
      const run = outcome(() => runHashChainingStepLog(request));
      const value = run.threw ? undefined : (run.value as ChainRunResult);
      expect(
        { last: value?.steps.at(-1), visits: value?.visits },
        `step ${i + 1} of [insert(12), insert(23), delete(12), search(23), insert(34)]: ${describeRequest(request)} should end with ${JSON.stringify(expectedLast[i])} after ${expectedVisits[i]} visits; got ${shown(run)}`
      ).toEqual({ last: expectedLast[i], visits: expectedVisits[i] });
      current = value?.chains ?? current;
    });
    expect(
      current,
      `after the run, bucket 1 should be [23, 34] and every other bucket empty; got ${JSON.stringify(current)}`
    ).toEqual(chains({ 1: [23, 34] }));
  });

  it('sends only capacity, chains and op, dropping extra properties and its own algorithm', () => {
    const extras = {
      ...BASELINE,
      id: 7,
      slots: [],
      algorithm: 'hash-table-linear',
    } as HashChainingRequest;
    const run = outcome(() => runHashChainingStepLog(extras));
    expect(
      run,
      `${describeRequest(BASELINE)} with extra properties id, slots and algorithm: 'hash-table-linear': the wasm rejects unknown fields and the bridge picks the algorithm itself, so it should still return ${JSON.stringify(BASELINE_RESULT)}; got ${shown(run)}`
    ).toEqual({ threw: false, value: BASELINE_RESULT });
  });

  it('throws an Error with the spec message when capacity is 0', () => {
    const request: HashChainingRequest = { capacity: 0, chains: [], op: insert(1) };
    const run = outcome(() => runHashChainingStepLog(request));
    expect(
      {
        threwError: run.threw && run.error instanceof Error,
        message: thrownMessage(run).includes('capacity must be at least 1'),
      },
      `${describeRequest(request)}: should throw an Error whose message contains "capacity must be at least 1"; got ${shown(run)}`
    ).toEqual({ threwError: true, message: true });
  });

  it('throws an Error with the spec message when chains.length differs from capacity', () => {
    const request: HashChainingRequest = {
      capacity: 11,
      chains: [[], [12, 23], []],
      op: insert(1),
    };
    const run = outcome(() => runHashChainingStepLog(request));
    expect(
      {
        threwError: run.threw && run.error instanceof Error,
        message: thrownMessage(run).includes('capacity is 11 but 3 chains were given'),
      },
      `${describeRequest(request)}: should throw an Error whose message contains "capacity is 11 but 3 chains were given"; got ${shown(run)}`
    ).toEqual({ threwError: true, message: true });
  });
});
