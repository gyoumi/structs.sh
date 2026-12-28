import { readFileSync } from 'node:fs';
import type {
  HashSlot,
  ProbingStrategy,
} from '@/visualiser-src/hash-table-visualiser/c/hashTableStep';
import { E, type HashOp, K, type LinedStep, T } from './hashTables';

/**
 * What a hash table page showed when it played the Rust table's log: dev's for linear probing, and the hash-table-v2
 * branch's for the others. Each file's `about` says how it was made.
 */
export const HASH_TABLE_RECORDINGS: Record<ProbingStrategy, string> = {
  linear: 'e2e/fixtures/hash-table-runs/rust-hash-table.json',
  quadratic: 'e2e/fixtures/hash-table-runs/rust-quadratic-probing.json',
  double: 'e2e/fixtures/hash-table-runs/rust-double-hashing.json',
};

/** A step as recorded. The Rust log's second hash also has the 7 it divides by. */
export type RecordedStep =
  | Exclude<LinedStep, { kind: 'computeSecondHash' }>
  | (Extract<LinedStep, { kind: 'computeSecondHash' }> & { modulus: number });

/** A bucket as the file writes it: null when empty, its key, or "deleted". */
type Bucket = number | 'deleted' | null;

type RecordedRun = {
  operation: HashOp['kind'];
  key: number;
  start: Bucket[];
  end: Bucket[];
  steps: RecordedStep[];
};

const slotOf = (bucket: Bucket): HashSlot => {
  if (bucket === null) return E;
  return bucket === 'deleted' ? T : K(bucket);
};

export const readHashTableRecordings = (strategy: ProbingStrategy) => {
  const { code, runs } = JSON.parse(
    readFileSync(new URL(`../../../${HASH_TABLE_RECORDINGS[strategy]}`, import.meta.url), 'utf8')
  ) as { code: Record<HashOp['kind'], string[]>; runs: RecordedRun[] };
  return {
    code,
    runs: runs.map(({ operation, key, start, end, steps }) => {
      const op: HashOp = { kind: operation, key };
      return { op, start: start.map(slotOf), end: end.map(slotOf), steps };
    }),
  };
};
