import { type FilledChains, keysOfChains } from './hash-table-chains';
import type { MotionCase } from './motion-cases';
import type { VisualiserOperation } from './visualiser-cases';

/**
 * The runs of the hash table page with separate chaining that visualiser-motion.spec.ts reads part of the way through
 * their steps. Between them every operation ends every way it can, at the first, a middle and the last node of a chain, and
 * a chain gets its first node and loses its only one. A key k is in bucket k % 11. The table is taller than the stage, so
 * the stage moves to a low bucket, and along a long chain.
 *
 * All but phone-search-found-at-the-end-of-a-chain-at-the-bottom, made again in 11d as the camera moves there at the end, were
 * recorded from the page of the hash-table-v2 branch, which this one has to match (section 28 of
 * docs/structs-compiler.md) in all but where `curr` and `prev` sit: see MARKERS_OFF_CENTRE in motion-markers.ts.
 */

type Run = Pick<MotionCase, 'name' | 'data' | 'operations'> & { chains: FilledChains };

const insert = (key: number): VisualiserOperation => ({ command: 'insert', args: [key] });
const search = (key: number): VisualiserOperation => ({ command: 'search', args: [key] });
const remove = (key: number): VisualiserOperation => ({ command: 'delete', args: [key] });

const run = (name: string, chains: FilledChains, ...operations: VisualiserOperation[]): Run => ({ name, data: keysOfChains(chains), chains, operations });

/** Bucket 1's chain has full rows above and below it, and bucket 6 has one node. */
const BUSY = { 0: [0, 11, 22], 1: [12, 23, 34], 2: [13, 24], 6: [17] };
/** Every key of bucket 0, the longest chain there is. */
const LONGEST = { 0: [0, 11, 22, 33, 44, 55, 66, 77, 88, 99] };
/** The last bucket's keys but 98, so an insert of it goes as far right and as far down as any. */
const LONG_AT_THE_BOTTOM = { 0: [0], 10: [10, 21, 32, 43, 54, 65, 76, 87] };

const SINGLE: Run[] = [
  run('insert-into-an-empty-bucket', BUSY, insert(7)),
  run('insert-at-the-end-of-a-chain', BUSY, insert(45)),
  run('insert-already-there-at-the-first-node', BUSY, insert(12)),
  run('insert-already-there-at-the-last-node', BUSY, insert(34)),
  run('search-found-in-the-middle', BUSY, search(23)),
  run('search-in-an-empty-bucket', BUSY, search(9)),
  run('search-past-the-last-node', BUSY, search(56)),
  run('delete-the-only-node', BUSY, remove(17)),
  run('delete-the-first-node', BUSY, remove(12)),
  run('delete-a-middle-node', BUSY, remove(23)),
  run('delete-the-last-node', BUSY, remove(34)),
  run('delete-past-the-last-node', BUSY, remove(67)),
  run('delete-in-an-empty-bucket', BUSY, remove(9)),
  run('insert-at-the-end-of-a-long-chain-at-the-bottom', LONG_AT_THE_BOTTOM, insert(98)),
  run('delete-near-the-end-of-the-longest-chain', LONGEST, remove(88)),
];

const PHONE: Run[] = [
  run('insert-at-the-end-of-a-chain', BUSY, insert(45)),
  run('search-found-at-the-end-of-a-chain-at-the-bottom', LONG_AT_THE_BOTTOM, search(87)),
  run('delete-a-middle-node', BUSY, remove(23)),
  run('delete-the-first-node-of-the-longest-chain', LONGEST, remove(0)),
];

const SESSION = run('every-operation-in-turn', { 0: [0, 11], 1: [12, 23, 34], 9: [9, 20] }, insert(45), search(34), remove(23), insert(7), remove(7), search(7), remove(12), insert(20), insert(31), remove(99));

const THEMES = ['light', 'dark'] as const;

export const HASH_CHAIN_MOTION_CASES: MotionCase[] = [
  ...SINGLE.map((c): MotionCase => ({ topic: 'hash-tables', ...c, name: `chaining-${c.name}`, theme: 'light', screen: 'desktop' })),
  ...PHONE.map((c): MotionCase => ({ topic: 'hash-tables', ...c, name: `chaining-phone-${c.name}`, theme: 'light', screen: 'phone' })),
  ...THEMES.map((theme): MotionCase => ({ topic: 'hash-tables', ...SESSION, name: `chaining-session-${SESSION.name}-${theme}`, theme, screen: 'desktop' })),
];
