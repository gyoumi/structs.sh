import type { FilledBuckets, ProbingStrategy } from './hash-table-checks';
import type { MotionCase } from './motion-cases';
import type { VisualiserOperation } from './visualiser-cases';

/**
 * The runs of the hash table page that visualiser-motion.spec.ts reads part of the way through their steps. Between them
 * every operation ends every way it can, and the pointer, the wrap arc and a remembered tombstone each show and go. A key
 * k starts at bucket k % 11, and a table is written as its filled buckets, `{ 1: 12, 2: 'DEL' }`: its share link opens it
 * as it stands, tombstones included.
 *
 * The runs with a `strategy` are of quadratic probing and double hashing. They were recorded from the page of the
 * hash-table-v2 branch, which this one has to match (section 28 of docs/structs-compiler.md). None of them has a delete
 * that stops at an empty bucket: that page marks its `return;`, where this one goes on to the printf since step 10c, so
 * no recording of it could pass. The steps of such deletes are checked in c/hashSteps.rustRecordings.test.ts.
 */

type Run = Pick<MotionCase, 'name' | 'data' | 'operations'> & { table: FilledBuckets };

const insert = (key: number): VisualiserOperation => ({ command: 'insert', args: [key] });
const search = (key: number): VisualiserOperation => ({ command: 'search', args: [key] });
const remove = (key: number): VisualiserOperation => ({ command: 'delete', args: [key] });

const run = (name: string, table: FilledBuckets, ...operations: VisualiserOperation[]): Run => ({
  name,
  data: Object.values(table).filter((key) => key !== 'DEL'),
  table,
  operations,
});

/** 12, 23 and 34 all start at bucket 1. */
const CLUSTER = { 1: 12, 2: 23, 3: 34 };
/** 20, 31 and 42 all start at bucket 9, so the last two are round the end of the table. */
const ROUND_THE_END = { 0: 31, 1: 42, 9: 20, 10: 21 };
/** 23 and 45 were deleted from a run of keys from bucket 1. */
const TWO_TOMBSTONES = { 1: 12, 2: 'DEL', 3: 34, 4: 'DEL', 5: 16 } as const;
const FULL = { 0: 11, 1: 12, 2: 13, 3: 14, 4: 15, 5: 16, 6: 17, 7: 18, 8: 19, 9: 20, 10: 21 };
const FULL_BUT_A_TOMBSTONE = { ...FULL, 3: 'DEL' } as const;
const ALL_TOMBSTONES = Object.fromEntries(Object.keys(FULL).map((index) => [index, 'DEL' as const]));

const SINGLE: Run[] = [
  run('insert-into-its-own-bucket', {}, insert(27)),
  run('insert-into-bucket-0', { 1: 12 }, insert(0)),
  run('insert-past-full-buckets', CLUSTER, insert(45)),
  run('insert-round-the-end', { 10: 21 }, insert(32)),
  run('insert-on-past-the-end', ROUND_THE_END, insert(53)),
  run('insert-into-the-first-tombstone', TWO_TOMBSTONES, insert(45)),
  run('insert-into-a-tombstone-in-its-own-bucket', { 1: 'DEL' }, insert(12)),
  run('insert-into-a-tombstone-before-the-end', { ...ROUND_THE_END, 10: 'DEL' }, insert(53)),
  run('insert-into-the-only-tombstone', FULL_BUT_A_TOMBSTONE, insert(50)),
  run('insert-into-all-tombstones', ALL_TOMBSTONES, insert(50)),
  run('insert-already-there', CLUSTER, insert(12)),
  run('insert-already-there-past-a-tombstone', TWO_TOMBSTONES, insert(34)),
  run('insert-into-full', FULL, insert(50)),
  run('search-found-at-once', CLUSTER, search(12)),
  run('search-found-past-a-tombstone', TWO_TOMBSTONES, search(34)),
  run('search-found-round-the-end', ROUND_THE_END, search(42)),
  run('search-empty-table', {}, search(27)),
  run('search-stops-at-an-empty-bucket', TWO_TOMBSTONES, search(23)),
  run('search-every-bucket', FULL, search(50)),
  run('search-every-tombstone', ALL_TOMBSTONES, search(50)),
  run('delete-found-at-once', CLUSTER, remove(12)),
  run('delete-found-past-a-tombstone', TWO_TOMBSTONES, remove(34)),
  run('delete-found-round-the-end', ROUND_THE_END, remove(42)),
  run('delete-empty-table', {}, remove(27)),
  run('delete-stops-at-an-empty-bucket', TWO_TOMBSTONES, remove(23)),
  run('delete-every-bucket', FULL, remove(50)),
];

const SESSIONS: Run[] = [
  run('every-operation-in-turn', { 1: 12, 2: 23, 10: 21 }, insert(34), search(34), remove(23), search(34), insert(45), insert(32), remove(99), insert(12)),
  run('deleted-then-searched-for-and-inserted-again', CLUSTER, remove(23), search(23), insert(23), search(23), remove(23), remove(23)),
  run('filled-then-a-tombstone-reused', { 0: 11, 1: 12, 2: 13, 3: 14, 4: 15, 5: 16, 6: 17, 7: 18, 8: 19 }, insert(31), insert(42), insert(50), search(50), remove(42), insert(53)),
  run('down-to-tombstones-and-up-again', { 4: 15, 5: 26 }, remove(15), remove(26), remove(15), search(26), insert(26), insert(15), insert(4)),
];

/** The row of 11 buckets only fits a phone at the smallest size and under the zoom buttons, where the stage keeps it still. */
const PHONE: Run[] = [
  run('insert-on-past-the-end', ROUND_THE_END, insert(53)),
  run('insert-into-the-first-tombstone', TWO_TOMBSTONES, insert(45)),
  run('insert-into-full', FULL, insert(50)),
  run('search-stops-at-an-empty-bucket', TWO_TOMBSTONES, search(23)),
  run('delete-found-round-the-end', ROUND_THE_END, remove(42)),
];

/**
 * 0, 11, 22 up to 99 all start at bucket 0, and quadratic probing takes them to 0, 1, 4, 9, 5, 3, 3, 5, 9, 4 and 1. So
 * it goes left at 9 to 5, 5 to 3, 9 to 4 and 4 to 1, looks at 3 twice in a row, and never gets to 2, 6, 7, 8 or 10.
 */
const Q_FIVE = { 0: 0, 1: 11, 4: 22, 5: 44, 9: 33 };
const Q_ALL_REACHED = { ...Q_FIVE, 3: 55 };
const Q_TOMBSTONE = { 0: 0, 1: 'DEL', 4: 22 } as const;

const QUADRATIC: Run[] = [
  run('insert-into-its-own-bucket', {}, insert(27)),
  run('insert-past-full-buckets', { 0: 0, 1: 11 }, insert(22)),
  run('insert-to-the-left', Q_FIVE, insert(55)),
  run('insert-with-only-unreached-buckets-empty', Q_ALL_REACHED, insert(66)),
  run('insert-into-the-first-tombstone', { 0: 0, 1: 'DEL', 4: 'DEL' }, insert(44)),
  run('insert-into-a-tombstone-seen-twice-in-a-row', { ...Q_ALL_REACHED, 3: 'DEL' }, insert(66)),
  run('insert-into-a-tombstone-seen-again-at-the-end', { ...Q_ALL_REACHED, 1: 'DEL' }, insert(66)),
  run('insert-already-there-past-a-tombstone', Q_TOMBSTONE, insert(22)),
  run('search-found-to-the-left', Q_ALL_REACHED, search(55)),
  run('search-stops-at-an-empty-bucket', Q_TOMBSTONE, search(44)),
  run('search-every-reached-bucket', Q_ALL_REACHED, search(66)),
  run('delete-found-past-a-tombstone', Q_TOMBSTONE, remove(22)),
  run('delete-every-reached-bucket', Q_ALL_REACHED, remove(66)),
];

/** 23 starts at bucket 1 in steps of 5: 1, 6, 0, 5, 10, 4, 9, 3, 8, 2 and 7. 11 and 88 start at 0 in steps of 3. */
const D_TO_4 = { 0: 0, 1: 12, 5: 5, 6: 6, 10: 10 };
const D_TOMBSTONE = { 0: 0, 3: 'DEL', 6: 11 } as const;
const D_FULL = Object.fromEntries(Array.from({ length: 11 }, (_, key) => [key, key]));

const DOUBLE: Run[] = [
  run('insert-into-its-own-bucket', {}, insert(27)),
  run('insert-in-steps-of-1', { 9: 9, 10: 10 }, insert(20)),
  run('insert-in-steps-of-7', { 3: 3, 10: 10 }, insert(14)),
  run('insert-to-the-left-twice', D_TO_4, insert(23)),
  run('insert-into-full', D_FULL, insert(23)),
  run('insert-into-the-first-tombstone', { 0: 0, 3: 'DEL', 6: 'DEL' }, insert(88)),
  run('insert-into-a-tombstone-to-the-left', { ...D_TO_4, 0: 'DEL' }, insert(23)),
  run('insert-already-there-past-a-tombstone', D_TOMBSTONE, insert(11)),
  run('search-found-past-a-tombstone', D_TOMBSTONE, search(11)),
  run('search-stops-at-an-empty-bucket', D_TOMBSTONE, search(88)),
  run('search-every-bucket', D_FULL, search(23)),
  run('delete-found-to-the-left', { 0: 23, 1: 12, 6: 6 }, remove(23)),
  run('delete-every-bucket', D_FULL, remove(23)),
];

const PROBING = [
  {
    strategy: 'quadratic',
    single: QUADRATIC,
    session: run('every-operation-in-turn', { 0: 0, 1: 11, 4: 22 }, insert(33), insert(44), remove(11), search(44), insert(55), insert(66), insert(77), insert(44), search(1), remove(77)),
  },
  {
    strategy: 'double',
    single: DOUBLE,
    session: run('every-operation-in-turn', { 1: 12, 6: 6 }, insert(23), insert(34), remove(6), search(23), insert(45), insert(17), insert(23), search(99), remove(23), insert(56)),
  },
] as const satisfies readonly { strategy: ProbingStrategy; single: Run[]; session: Run }[];

const THEMES = ['light', 'dark'] as const;

export const HASH_TABLE_MOTION_CASES: MotionCase[] = [
  ...SINGLE.map((c): MotionCase => ({ topic: 'hash-tables', ...c, theme: 'light', screen: 'desktop' })),
  ...PHONE.map((c): MotionCase => ({ topic: 'hash-tables', ...c, name: `phone-${c.name}`, theme: 'light', screen: 'phone' })),
  ...SESSIONS.flatMap((c) => THEMES.map((theme): MotionCase => ({ topic: 'hash-tables', ...c, name: `session-${c.name}-${theme}`, theme, screen: 'desktop' }))),
  ...PROBING.flatMap(({ strategy, single, session }) => [
    ...single.map((c): MotionCase => ({ topic: 'hash-tables', ...c, name: `${strategy}-${c.name}`, strategy, theme: 'light', screen: 'desktop' })),
    ...THEMES.map((theme): MotionCase => ({ topic: 'hash-tables', ...session, name: `${strategy}-session-${session.name}-${theme}`, strategy, theme, screen: 'desktop' })),
  ]),
];
