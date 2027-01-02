import { readFileSync } from 'node:fs';
import type { Chains, LinedChainStep } from './chainedTables';
import type { HashOp } from './hashTables';

/** What v2's page showed when it played its Rust table's log of separate chaining. Its `about` says how it was made. */
export const CHAIN_RECORDINGS = 'e2e/fixtures/hash-table-runs/rust-separate-chaining.json';

type Unlink = Extract<LinedChainStep, { kind: 'unlink' }>;

/** A step as recorded. The Rust log's one `unlink` stood for two steps of the page: `freeLine` is the second's line. */
export type RecordedChainStep =
  | Exclude<LinedChainStep, { kind: 'unlink' | 'free' }>
  | RecordedUnlink;
type RecordedUnlink = Unlink & { freeLine: number };

type RecordedRun = {
  operation: HashOp['kind'];
  key: number;
  start: Chains;
  end: Chains;
  steps: RecordedChainStep[];
};

export const readChainRecordings = () => {
  const { code, runs } = JSON.parse(
    readFileSync(new URL(`../../../${CHAIN_RECORDINGS}`, import.meta.url), 'utf8')
  ) as { code: Record<HashOp['kind'], string[]>; runs: RecordedRun[] };
  return {
    code,
    runs: runs.map(({ operation, key, ...run }) => {
      const op: HashOp = { kind: operation, key };
      return { op, ...run };
    }),
  };
};

/**
 * The one difference 11b allows: the C has a step for the line that links past the node and one for the line that frees
 * it, where the Rust log had one `unlink` for both. Everything else is as recorded.
 */
export const asTheCHasThem = (steps: readonly RecordedChainStep[]): LinedChainStep[] =>
  steps.flatMap((step): LinedChainStep[] => {
    if (step.kind !== 'unlink') return [step];
    const { freeLine, ...unlink } = step;
    return [unlink, { ...unlink, line: freeLine, kind: 'free' }];
  });
