import { openChainedTable } from '@/visualiser-src/hash-table-visualiser/c/chainingProgram';
import type {
  ChainedTableStep,
  ChainStep,
} from '@/visualiser-src/hash-table-visualiser/c/chainStep';
import type { ChainedTableState } from '@/visualiser-src/hash-table-visualiser/util/chainedState';
import { CAPACITY, type HashOp } from './hashTables';

// Hash tables that use separate chaining, as tests write them: `chains({ 1: [12, 23] })` is 12 → 23 in bucket 1, and
// nothing in the other ten (11b in section 28 of docs/structs-compiler.md).

export type Chains = number[][];

/** 11 chains, empty except for `filled` (bucket → keys, first node first). */
export const chains = (filled: Record<number, readonly number[]> = {}): Chains =>
  Array.from({ length: CAPACITY }, (_, b) => [...(filled[b] ?? [])]);

/** The saved state of a table with these chains. */
export const chained = (c: Chains): ChainedTableState => ({ strategy: 'chaining', chains: c });

/** Each bucket as a line: `1: 12 → 23`, or `0: (empty)`. */
export const describeChains = (c: readonly (readonly number[])[]): string[] =>
  c.map((keys, b) => `${b}: ${keys.length === 0 ? '(empty)' : keys.join(' → ')}`);

/** Only the buckets with keys, for short labels: `{1: [12, 23]}`. */
export const pictureOfChains = (c: readonly (readonly number[])[]) =>
  `{${c.flatMap((keys, b) => (keys.length ? [`${b}: [${keys.join(', ')}]`] : [])).join(', ')}}`;

export const chainCallText = ({ kind, key }: HashOp, start: readonly (readonly number[])[]) =>
  `${kind}(${key}) on chains ${pictureOfChains(start)}`;

/** The steps separate_chaining.c gives for `op` on `start`. */
export const runChainOp = ({ kind, key }: HashOp, start: readonly (readonly number[])[]) =>
  openChainedTable().run(kind, start, key);

/** What a step does and its line, before the table after it is added. */
export type LinedChainStep = { line: number } & ChainStep;

/** Each step with the table after it: `end` from the step that links a node in or unlinks one, and `start` before it. */
export const withChains = (
  steps: readonly LinedChainStep[],
  start: Chains,
  end: Chains
): ChainedTableStep[] => {
  const changed = steps.findIndex(({ kind }) => kind === 'append' || kind === 'unlink');
  return steps.map((step, i) => ({ ...step, chains: changed >= 0 && i >= changed ? end : start }));
};

/** One step a line, for messages: `line 6: visit bucket 1 position 0 key 12 | {1: [12, 23]}`. */
export const describeChainSteps = (steps: readonly ChainedTableStep[]) =>
  steps.length === 0
    ? '  (no steps)'
    : steps
        .map(({ line, chains: after, kind, ...fields }) => {
          const parts = Object.entries(fields).map(([name, value]) => `${name} ${value}`);
          return `  line ${line}: ${[kind, ...parts].join(' ')} | ${pictureOfChains(after)}`;
        })
        .join('\n');
