import { beforeAll, describe, expect, expectTypeOf, it, vi } from 'vitest';
import {
  loadChallenges,
  runHashTableStepLog,
  type HashOp,
  type HashRunResult,
  type HashSlot,
  type HashStep,
  type HashTableRequest,
  type ProbingStrategy,
} from './challenges';

/**
 * Needs the challenges wasm built first: `pnpm run challenges` from the repo root. Expected step logs
 * are worked by hand from docs/hash-table-v2.md ("2a. Rust quadratic probing and double hashing"):
 * h(key) = key.rem_euclid(capacity); probe i (i = 0 … capacity - 1, probeNumber i + 1) visits
 * (h + i²) % capacity for 'quadratic' and (h + i·h2) % capacity for 'double', where
 * h2 = 7 - key.rem_euclid(7). 'double' logs computeSecondHash { key, modulus: 7, step: h2 } right
 * after computeHash, and `probes` counts only probe steps. Insert reuses the first tombstone; search
 * and delete stop on an empty slot. Tables have capacity 11.
 */

const CAPACITY = 11;

const empty: HashSlot = { kind: 'empty' };
const tomb: HashSlot = { kind: 'tombstone' };
const occ = (key: number): HashSlot => ({ kind: 'occupied', key });

/** A capacity-11 table, empty apart from `filled` (index → slot). */
const table = (filled: Record<number, HashSlot> = {}): HashSlot[] =>
  Array.from({ length: CAPACITY }, (_, index) => filled[index] ?? empty);

const refill = (slots: HashSlot[], filled: Record<number, HashSlot>): HashSlot[] =>
  slots.map((slot, index) => filled[index] ?? slot);

const insert = (key: number): HashOp => ({ kind: 'insert', key });
const search = (key: number): HashOp => ({ kind: 'search', key });
const remove = (key: number): HashOp => ({ kind: 'delete', key });

const hash = (key: number, index: number): HashStep => ({
  kind: 'computeHash',
  key,
  capacity: CAPACITY,
  index,
});
const second = (key: number, step: number): HashStep => ({
  kind: 'computeSecondHash',
  key,
  modulus: 7,
  step,
});

/**
 * Probe steps numbered from 1 visiting `indices` of `slots` (the table before the operation). Probes
 * numbered `from` onwards carry firstTombstone `first`; earlier ones carry null.
 */
const probes = (slots: HashSlot[], indices: number[], first: number | null = null, from = 1) =>
  indices.map(
    (index, i): HashStep => ({
      kind: 'probe',
      index,
      slot: slots[index],
      probeNumber: i + 1,
      firstTombstone: i + 1 >= from ? first : null,
    })
  );

const result = (slots: HashSlot[], steps: HashStep[]): HashRunResult => ({
  slots,
  steps,
  probes: steps.filter((step) => step.kind === 'probe').length,
});

const place = (key: number, index: number, replacedTombstone = false): HashStep => ({
  kind: 'place',
  key,
  index,
  replacedTombstone,
});

const slotText = (slot: HashSlot) =>
  slot.kind === 'occupied' ? String(slot.key) : slot.kind === 'tombstone' ? 'tomb' : '_';

const describeRequest = (request: HashTableRequest, strategy?: string) =>
  `runHashTableStepLog({capacity ${request.capacity}, slots [${request.slots.map(slotText).join(', ')}], ${request.op.kind}(${request.op.key})}${strategy === undefined ? '' : `, '${strategy}'`})`;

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

const at = (slots: HashSlot[], op: HashOp): HashTableRequest => ({ capacity: CAPACITY, slots, op });

/** insert(23) with slots 1 and 2 full: linear lands on 3, quadratic on 1 + 4 = 5, double (h2 = 5) on 6. */
const SPLIT = at(table({ 1: occ(12), 2: occ(34) }), insert(23));
const SPLIT_RESULTS = {
  linear: result(refill(SPLIT.slots, { 3: occ(23) }), [
    hash(23, 1),
    ...probes(SPLIT.slots, [1, 2, 3]),
    place(23, 3),
  ]),
  quadratic: result(refill(SPLIT.slots, { 5: occ(23) }), [
    hash(23, 1),
    ...probes(SPLIT.slots, [1, 2, 5]),
    place(23, 5),
  ]),
  double: result(refill(SPLIT.slots, { 6: occ(23) }), [
    hash(23, 1),
    second(23, 5),
    ...probes(SPLIT.slots, [1, 6]),
    place(23, 6),
  ]),
} satisfies Record<ProbingStrategy, HashRunResult>;

describe('probing types from ./challenges', () => {
  it('export ProbingStrategy and a HashStep with computeSecondHash (docs/hash-table-v2.md 2a)', () => {
    expect(
      typeof runHashTableStepLog,
      './challenges should export runHashTableStepLog as a function'
    ).toBe('function');
    // These checks are enforced by `pnpm run tsc`, not at run time.
    expectTypeOf<ProbingStrategy>().toEqualTypeOf<'linear' | 'quadratic' | 'double'>();
    expectTypeOf<HashStep>().toEqualTypeOf<
      | { kind: 'computeHash'; key: number; capacity: number; index: number }
      | { kind: 'computeSecondHash'; key: number; modulus: number; step: number }
      | {
          kind: 'probe';
          index: number;
          slot: HashSlot;
          probeNumber: number;
          firstTombstone: number | null;
        }
      | { kind: 'place'; key: number; index: number; replacedTombstone: boolean }
      | { kind: 'alreadyPresent'; key: number; index: number }
      | { kind: 'found'; key: number; index: number }
      | { kind: 'notFound'; key: number }
      | { kind: 'markTombstone'; key: number; index: number }
      | { kind: 'tableFull'; key: number }
    >();
    expectTypeOf(runHashTableStepLog).toEqualTypeOf<
      (request: HashTableRequest, strategy?: ProbingStrategy) => HashRunResult
    >();
  });
});

describe('runHashTableStepLog with a strategy, before loadChallenges', () => {
  it.each(['quadratic', 'double'] as const)('%s throws synchronously', async (strategy) => {
    vi.resetModules();
    const fresh = await import('./challenges');
    const run = outcome(() => fresh.runHashTableStepLog(SPLIT, strategy));
    expect(
      {
        threwError: run.threw && run.error instanceof Error,
        names: /loadChallenges|not loaded/i.test(thrownMessage(run)),
      },
      `${describeRequest(SPLIT, strategy)} on a fresh module before loadChallenges(): should throw an Error synchronously mentioning loadChallenges; got ${shown(run)}`
    ).toEqual({ threwError: true, names: true });
  });
});

describe('runHashTableStepLog — quadratic and double through the wasm build', () => {
  beforeAll(async () => {
    await loadChallenges();
  });

  it.each(['linear', 'quadratic', 'double', undefined] as const)(
    'strategy %s returns a plain HashRunResult synchronously',
    (strategy) => {
      const expected = SPLIT_RESULTS[strategy ?? 'linear'];
      const run = outcome(() => runHashTableStepLog(SPLIT, strategy));
      expect(
        run,
        `${describeRequest(SPLIT, strategy)} should synchronously return ${JSON.stringify(expected)} (not a Promise; no strategy means 'linear'); got ${shown(run)}`
      ).toEqual({ threw: false, value: expected });
    }
  );

  type Case = { label: string; request: HashTableRequest; expected: HashRunResult };

  // 0, 11, 22, 33, 44, 55 inserted from h = 0 fill 0 1 4 9 5 3; 2 6 7 8 10 stay empty but unreachable.
  const reachableFull = table({
    0: occ(0),
    1: occ(11),
    4: occ(22),
    9: occ(33),
    5: occ(44),
    3: occ(55),
  });
  const lap = [0, 1, 4, 9, 5, 3, 3, 5, 9, 4, 1];
  const pastTomb = refill(reachableFull, { 1: tomb });
  const wrap = table({ 3: occ(3), 5: occ(5), 6: occ(6), 9: occ(9) });

  const QUADRATIC: Case[] = [
    {
      label: 'insert(16): h = 5, probes 5, 6, 9, then 5 + 9 wraps to 3, then 5 + 16 wraps to 10',
      request: at(wrap, insert(16)),
      expected: result(refill(wrap, { 10: occ(16) }), [
        hash(16, 5),
        ...probes(wrap, [5, 6, 9, 3, 10]),
        place(16, 10),
      ]),
    },
    {
      label:
        'insert(66): tombstone 1 is seen on probe 2 and again on probe 11; firstTombstone stays 1, 66 goes there',
      request: at(pastTomb, insert(66)),
      expected: result(refill(pastTomb, { 1: occ(66) }), [
        hash(66, 0),
        ...probes(pastTomb, lap, 1, 2),
        place(66, 1, true),
      ]),
    },
    {
      label:
        'insert(66): the 11 probes 0 1 4 9 5 3 3 5 9 4 1 are all full, so tableFull though 5 slots are empty',
      request: at(reachableFull, insert(66)),
      expected: result(reachableFull, [
        hash(66, 0),
        ...probes(reachableFull, lap),
        { kind: 'tableFull', key: 66 },
      ]),
    },
    {
      label: 'search(55): probes 0, 1 (tombstone), 4, 9, 5, 3 and finds 55 at 3',
      request: at(pastTomb, search(55)),
      expected: result(pastTomb, [
        hash(55, 0),
        ...probes(pastTomb, lap.slice(0, 6)),
        { kind: 'found', key: 55, index: 3 },
      ]),
    },
    {
      label: 'delete(22): probes 0, 1, 4 and turns slot 4 into a tombstone',
      request: at(reachableFull, remove(22)),
      expected: result(refill(reachableFull, { 4: tomb }), [
        hash(22, 0),
        ...probes(reachableFull, lap.slice(0, 3)),
        { kind: 'markTombstone', key: 22, index: 4 },
      ]),
    },
    {
      label:
        'insert(-12): -12 rem_euclid 11 = 10 (full), then 10 + 1 wraps to 0 (full), then 10 + 4 wraps to 3',
      request: at(table({ 0: occ(21), 10: occ(-1) }), insert(-12)),
      expected: result(table({ 0: occ(21), 3: occ(-12), 10: occ(-1) }), [
        hash(-12, 10),
        ...probes(table({ 0: occ(21), 10: occ(-1) }), [10, 0, 3]),
        place(-12, 3),
      ]),
    },
  ];

  const FULL = [22, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21].map(occ);
  const head23 = [hash(23, 1), second(23, 5)];
  const collide = table({ 1: occ(12), 6: occ(17) });
  const reuse = table({ 1: tomb, 6: occ(12) });
  const hit = table({ 0: occ(23), 1: tomb, 6: occ(12) });
  const doomed = table({ 1: occ(12), 6: occ(23) });

  const DOUBLE: Case[] = [
    {
      label: 'insert(23): h = 1, h2 = 5, probes 1, 6, then 11 wraps to 0',
      request: at(collide, insert(23)),
      expected: result(refill(collide, { 0: occ(23) }), [
        ...head23,
        ...probes(collide, [1, 6, 0]),
        place(23, 0),
      ]),
    },
    {
      label: 'insert(23): probes 1 (tombstone), 6, 0 (empty), then places 23 in tombstone 1',
      request: at(reuse, insert(23)),
      expected: result(refill(reuse, { 1: occ(23) }), [
        ...head23,
        ...probes(reuse, [1, 6, 0], 1),
        place(23, 1, true),
      ]),
    },
    {
      label: 'insert(23) into a full table: 11 probes 1 6 0 5 10 4 9 3 8 2 7, then tableFull',
      request: at(FULL, insert(23)),
      expected: result(FULL, [
        ...head23,
        ...probes(FULL, [1, 6, 0, 5, 10, 4, 9, 3, 8, 2, 7]),
        { kind: 'tableFull', key: 23 },
      ]),
    },
    {
      label: 'search(23): probes 1 (tombstone), 6, 0 and finds 23 at 0',
      request: at(hit, search(23)),
      expected: result(hit, [
        ...head23,
        ...probes(hit, [1, 6, 0]),
        { kind: 'found', key: 23, index: 0 },
      ]),
    },
    {
      label: 'delete(23): probes 1, 6 and turns slot 6 into a tombstone',
      request: at(doomed, remove(23)),
      expected: result(refill(doomed, { 6: tomb }), [
        ...head23,
        ...probes(doomed, [1, 6]),
        { kind: 'markTombstone', key: 23, index: 6 },
      ]),
    },
    {
      label: 'insert(-1): h = 10, h2 = 7 - (-1 rem_euclid 7 = 6) = 1, so probes 10, 0',
      request: at(table({ 10: occ(21) }), insert(-1)),
      expected: result(table({ 0: occ(-1), 10: occ(21) }), [
        hash(-1, 10),
        second(-1, 1),
        ...probes(table({ 10: occ(21) }), [10, 0]),
        place(-1, 0),
      ]),
    },
    {
      label: 'search(-2147483648): h = 9, h2 = 7 - 5 = 2, so probes 9 (holds 20), then empty 0',
      request: at(table({ 9: occ(20) }), search(-2147483648)),
      expected: result(table({ 9: occ(20) }), [
        hash(-2147483648, 9),
        second(-2147483648, 2),
        ...probes(table({ 9: occ(20) }), [9, 0]),
        { kind: 'notFound', key: -2147483648 },
      ]),
    },
  ];

  const cases = [
    ...QUADRATIC.map((c) => ({ ...c, strategy: 'quadratic' as const })),
    ...DOUBLE.map((c) => ({ ...c, strategy: 'double' as const })),
  ];

  it.each(cases)('$strategy: $label', ({ label, request, expected, strategy }) => {
    const run = outcome(() => runHashTableStepLog(request, strategy));
    expect(
      run,
      `${label}: ${describeRequest(request, strategy)} should return ${JSON.stringify(expected)}; got ${shown(run)}`
    ).toEqual({ threw: false, value: expected });
  });

  const chain = (strategy: ProbingStrategy, ops: HashOp[], ends: HashStep[], counts: number[]) => {
    let slots = table();
    ops.forEach((op, i) => {
      const request = at(slots, op);
      const run = outcome(() => runHashTableStepLog(request, strategy));
      const value = run.threw ? undefined : (run.value as HashRunResult);
      expect(
        { terminal: value?.steps.at(-1), probes: value?.probes },
        `${strategy} chain step ${i + 1}: ${describeRequest(request, strategy)} should end with ${JSON.stringify(ends[i])} after ${counts[i]} probes; got ${shown(run)}`
      ).toEqual({ terminal: ends[i], probes: counts[i] });
      slots = value?.slots ?? slots;
    });
    return slots;
  };

  it('quadratic chains result.slots across insert 0, 11, 22, delete 11, search 22, insert 33', () => {
    const slots = chain(
      'quadratic',
      [insert(0), insert(11), insert(22), remove(11), search(22), insert(33)],
      [
        place(0, 0),
        place(11, 1),
        place(22, 4),
        { kind: 'markTombstone', key: 11, index: 1 },
        { kind: 'found', key: 22, index: 4 },
        place(33, 1, true),
      ],
      [1, 2, 3, 2, 3, 4]
    );
    expect(
      slots,
      `after the quadratic chain, slots 0, 1, 4 should hold 0, 33, 22; got [${slots.map(slotText).join(', ')}]`
    ).toEqual(table({ 0: occ(0), 1: occ(33), 4: occ(22) }));
  });

  it('double chains result.slots across insert 23, 12, 34, delete 23, search 34, insert 45', () => {
    const slots = chain(
      'double',
      [insert(23), insert(12), insert(34), remove(23), search(34), insert(45)],
      [
        place(23, 1),
        place(12, 3),
        place(34, 2),
        { kind: 'markTombstone', key: 23, index: 1 },
        { kind: 'found', key: 34, index: 2 },
        place(45, 1, true),
      ],
      [1, 2, 2, 1, 2, 2]
    );
    expect(
      slots,
      `after the double chain (h2: 23→5, 12→2, 34→1, 45→4), slots 1, 2, 3 should hold 45, 34, 12; got [${slots.map(slotText).join(', ')}]`
    ).toEqual(table({ 1: occ(45), 2: occ(34), 3: occ(12) }));
  });

  it.each([
    ['double', 'hash-table-linear'],
    ['quadratic', 'hash-table-double'],
  ] as const)(
    "sends only capacity, slots and op, asking for '%s' even with algorithm: '%s' on the request",
    (strategy, algorithm) => {
      const extras = { ...SPLIT, id: 7, history: [], algorithm } as HashTableRequest;
      const run = outcome(() => runHashTableStepLog(extras, strategy));
      expect(
        run,
        `${describeRequest(SPLIT, strategy)} with extra properties id, history and algorithm '${algorithm}': the bridge must drop them and use '${strategy}', returning ${JSON.stringify(SPLIT_RESULTS[strategy])}; got ${shown(run)}`
      ).toEqual({ threw: false, value: SPLIT_RESULTS[strategy] });
    }
  );

  it.each(['quadratic', 'double'] as const)(
    '%s throws Errors naming capacity 0 and a slot count mismatch',
    (strategy) => {
      const zero: HashTableRequest = { capacity: 0, slots: [], op: insert(1) };
      const run = outcome(() => runHashTableStepLog(zero, strategy));
      expect(
        {
          threwError: run.threw && run.error instanceof Error,
          namesCapacity: /capacity/i.test(thrownMessage(run)),
        },
        `${describeRequest(zero, strategy)}: capacity 0 is invalid, so this should throw an Error mentioning capacity; got ${shown(run)}`
      ).toEqual({ threwError: true, namesCapacity: true });
      const short: HashTableRequest = { capacity: 7, slots: Array(4).fill(empty), op: insert(1) };
      const mismatch = outcome(() => runHashTableStepLog(short, strategy));
      const message = thrownMessage(mismatch);
      expect(
        {
          threwError: mismatch.threw && mismatch.error instanceof Error,
          names7: message.includes('7'),
          names4: message.includes('4'),
        },
        `${describeRequest(short, strategy)}: capacity 7 with 4 slots is invalid, so this should throw an Error naming 7 and 4; got ${shown(mismatch)}`
      ).toEqual({ threwError: true, names7: true, names4: true });
    }
  );
});
