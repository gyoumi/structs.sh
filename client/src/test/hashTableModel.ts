import type {
  HashSlot,
  ProbingStrategy,
} from '@/visualiser-src/hash-table-visualiser/c/hashTableStep';
import { CAPACITY, type HashOp, K, type LinedStep, ins, T, table } from './hashTables';

// What each operation should do to a table, worked out from the rules in docs/hash-table.md (1a) and the lines in
// sections 27 and 28 of docs/structs-compiler.md, and not from the C the page runs. c/hashSteps.rustRecordings.test.ts
// checks these answers against what the page showed when it played the Rust table, but for the one line that 10c changed,
// so other tests can use them on any table.

/** What an operation did, in order, with the line marked at each step, and the table it left. */
export type HashAnswer = { steps: LinedStep[]; slots: HashSlot[]; probes: number };

/** Where a run stopped looking: on the key, at an empty bucket, or after its 11 probes. */
type Stop = { why: 'key' | 'empty'; index: number } | { why: 'every probe' };

/** How far double hashing goes at each probe. */
const secondHash = (key: number): number => 7 - (key % 7);

/** How far from the key's own bucket probe `i` looks, from 0. */
const offsetOf = (strategy: ProbingStrategy, key: number, i: number): number => {
  switch (strategy) {
    case 'linear':
      return i;
    case 'quadratic':
      return i * i;
    case 'double':
      return i * secondHash(key);
    default:
      return strategy satisfies never;
  }
};

/** The bucket of each of the 11 probes for `key`, in order. Only quadratic probing's can repeat. */
export const probeOrder = (key: number, strategy: ProbingStrategy = 'linear'): number[] =>
  Array.from({ length: CAPACITY }, (_, i) => (key + offsetOf(strategy, key, i)) % CAPACITY);

const probeLine = (kind: HashOp['kind'], slot: HashSlot, isFirstTombstone: boolean): number => {
  if (kind !== 'insert') return slot.kind === 'empty' ? 5 : 8;
  if (slot.kind === 'tombstone') return isFirstTombstone ? 10 : 9;
  return slot.kind === 'empty' ? 12 : 6;
};

const lastStep = ({ kind, key }: HashOp, stop: Stop, firstTombstone: number | null): LinedStep => {
  if (kind === 'insert') {
    if (stop.why === 'key') return { line: 7, kind: 'alreadyPresent', key, index: stop.index };
    if (firstTombstone !== null)
      return { line: 21, kind: 'place', key, index: firstTombstone, replacedTombstone: true };
    return stop.why === 'empty'
      ? { line: 21, kind: 'place', key, index: stop.index, replacedTombstone: false }
      : { line: 18, kind: 'tableFull', key };
  }
  if (stop.why === 'key')
    return { line: 9, kind: kind === 'search' ? 'found' : 'markTombstone', key, index: stop.index };
  // A delete gets to its printf on line 13 either way. A search returns from line 6 or line 12.
  if (kind === 'delete') return { line: 13, kind: 'notFound', key };
  return { line: stop.why === 'empty' ? 6 : 12, kind: 'notFound', key };
};

/** The right answer for `op` on a table holding `start`, wherever its keys are. */
export const hashTableAnswer = (
  start: readonly HashSlot[],
  op: HashOp,
  strategy: ProbingStrategy = 'linear'
): HashAnswer => {
  const { kind, key } = op;
  const order = probeOrder(key, strategy);
  const holdsKey = (slot: HashSlot) => slot.kind === 'occupied' && slot.key === key;
  const end = order.findIndex((i) => start[i].kind === 'empty' || holdsKey(start[i]));
  const tried = end === -1 ? order : order.slice(0, end + 1);
  const firstDeleted = tried.find((i) => start[i].kind === 'tombstone');
  // Quadratic probing can see this tombstone again later, when it is already remembered.
  const seenAt = firstDeleted === undefined ? Infinity : tried.indexOf(firstDeleted);
  const stop: Stop =
    end === -1
      ? { why: 'every probe' }
      : { why: start[order[end]].kind === 'empty' ? 'empty' : 'key', index: order[end] };

  const probes = tried.map(
    (index, i): LinedStep => ({
      line: probeLine(kind, start[index], i === seenAt),
      kind: 'probe',
      index,
      slot: start[index],
      probeNumber: i + 1,
      firstTombstone:
        kind === 'insert' && firstDeleted !== undefined && i >= seenAt ? firstDeleted : null,
    })
  );
  const last = lastStep(op, stop, firstDeleted ?? null);
  const slots = start.map((slot, i) => {
    if (last.kind === 'place' && last.index === i) return K(key);
    return last.kind === 'markTombstone' && last.index === i ? T : slot;
  });
  const hash: LinedStep = {
    line: 2,
    kind: 'computeHash',
    key,
    capacity: CAPACITY,
    index: key % CAPACITY,
  };
  // Double hashing has its second hash on line 3, so all that follows is a line lower.
  const lower = (step: LinedStep): LinedStep => ({ ...step, line: step.line + 1 });
  return {
    steps:
      strategy === 'double'
        ? [
            hash,
            { line: 3, kind: 'computeSecondHash', key, step: secondHash(key) },
            ...[...probes, last].map(lower),
          ]
        : [hash, ...probes, last],
    slots,
    probes: probes.length,
  };
};

/** The table that inserting `keys` in order into an empty one gives, without those already there or that don't fit. */
export const tableFrom = (
  keys: readonly number[],
  strategy: ProbingStrategy = 'linear'
): HashSlot[] =>
  keys.reduce<HashSlot[]>(
    (slots, key) => hashTableAnswer(slots, ins(key), strategy).slots,
    table()
  );
