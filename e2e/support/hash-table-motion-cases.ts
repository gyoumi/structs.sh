import type { FilledBuckets } from './hash-table-checks';
import type { MotionCase } from './motion-cases';
import type { VisualiserOperation } from './visualiser-cases';

/**
 * The runs of the hash table page that visualiser-motion.spec.ts reads part of the way through their steps. Between them
 * every operation ends every way it can, and the pointer, the wrap arc and a remembered tombstone each show and go. A key
 * k starts at bucket k % 11, and a table is written as its filled buckets, `{ 1: 12, 2: 'DEL' }`: its share link opens it
 * as it stands, tombstones included.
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

/** The row of 11 buckets is wider than a phone, so the stage zooms out to fit it. */
const PHONE: Run[] = [
  run('insert-on-past-the-end', ROUND_THE_END, insert(53)),
  run('insert-into-the-first-tombstone', TWO_TOMBSTONES, insert(45)),
  run('insert-into-full', FULL, insert(50)),
  run('search-stops-at-an-empty-bucket', TWO_TOMBSTONES, search(23)),
  run('delete-found-round-the-end', ROUND_THE_END, remove(42)),
];

const THEMES = ['light', 'dark'] as const;

export const HASH_TABLE_MOTION_CASES: MotionCase[] = [
  ...SINGLE.map((c): MotionCase => ({ topic: 'hash-tables', ...c, theme: 'light', screen: 'desktop' })),
  ...PHONE.map((c): MotionCase => ({ topic: 'hash-tables', ...c, name: `phone-${c.name}`, theme: 'light', screen: 'phone' })),
  ...SESSIONS.flatMap((c) => THEMES.map((theme): MotionCase => ({ topic: 'hash-tables', ...c, name: `session-${c.name}-${theme}`, theme, screen: 'desktop' }))),
];
