import { readFileSync } from 'node:fs';
import type { HashSlot } from '@/visualiser-src/hash-table-visualiser/c/hashTableStep';
import { E, type HashOp, K, type LinedStep, T } from './hashTables';

/** What the hash table page showed when it played the Rust table's log. The file's `about` says how it was made. */
export const HASH_TABLE_RECORDINGS = 'e2e/fixtures/hash-table-runs/rust-hash-table.json';

/** A bucket as the file writes it: null when empty, its key, or "deleted". */
type Bucket = number | 'deleted' | null;

type RecordedRun = {
  operation: HashOp['kind'];
  key: number;
  start: Bucket[];
  end: Bucket[];
  steps: LinedStep[];
};

const slotOf = (bucket: Bucket): HashSlot => {
  if (bucket === null) return E;
  return bucket === 'deleted' ? T : K(bucket);
};

export const readHashTableRecordings = () => {
  const { code, runs } = JSON.parse(
    readFileSync(new URL(`../../../${HASH_TABLE_RECORDINGS}`, import.meta.url), 'utf8')
  ) as { code: Record<HashOp['kind'], string[]>; runs: RecordedRun[] };
  return {
    code,
    runs: runs.map(({ operation, key, start, end, steps }) => {
      const op: HashOp = { kind: operation, key };
      return { op, start: start.map(slotOf), end: end.map(slotOf), steps };
    }),
  };
};
